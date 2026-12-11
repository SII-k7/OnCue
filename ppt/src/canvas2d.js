import * as THREE from '../vendor/three.module.min.js';

// Draw the same scene graph using camera-space perspective and painter's order.
export class Canvas2DRenderer {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.stage = stage;
    this.context = canvas.getContext('2d');
    if (!this.context) throw new Error('Canvas 2D is unavailable.');
    this.pixelRatio = 1;
    this.width = this.height = 1;
    this.viewMatrix = new THREE.Matrix4();
  }

  setPixelRatio(value) { this.pixelRatio = value; }

  // A small tile of mottled grain, reused as a repeating pattern over the cloth.
  grain(ctx) {
    if (this.grainPattern) return this.grainPattern;
    const tile = document.createElement('canvas');
    tile.width = tile.height = 192;
    const g = tile.getContext('2d'), image = g.createImageData(192, 192);
    let state = 99;
    const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 192 * 192; i++) {
      const v = 128 + (random() - .5) * 90;
      image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = v;
      image.data[i * 4 + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    g.globalAlpha = .5; g.filter = 'blur(1.2px)'; g.drawImage(tile, 0, 0);
    this.grainPattern = ctx.createPattern(tile, 'repeat');
    return this.grainPattern;
  }
  setSize(width, height) {
    this.width = width; this.height = height;
    this.canvas.width = Math.round(width * this.pixelRatio);
    this.canvas.height = Math.round(height * this.pixelRatio);
  }

  // Camera coordinates look along -z. Clip before dividing by depth.
  clipNear(vertices, near) {
    const output = [];
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i], b = vertices[(i + 1) % vertices.length];
      const aIn = a.z <= -near, bIn = b.z <= -near;
      if (aIn) output.push(a);
      if (aIn !== bIn) {
        const t = (-near - a.z) / (b.z - a.z);
        output.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: -near});
      }
    }
    return output;
  }

  cameraPoint(point, camera) {
    const v = point.clone().applyMatrix4(camera.matrixWorldInverse);
    return {x: v.x, y: v.y, z: v.z};
  }

  projectCamera(point, camera) {
    const depth = -point.z;
    const focal = this.height * camera.zoom / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    return {x: this.width / 2 + point.x * focal / depth, y: this.height / 2 - point.y * focal / depth, depth};
  }

  projectPoint(point, camera) {
    camera.updateMatrixWorld(true);
    return this.projectCamera(this.cameraPoint(point, camera), camera);
  }

  gradients(ctx) {
    const w = this.width, h = this.height;
    const make = (colors, x0, y0, x1, y1) => {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      colors.forEach(([stop, color]) => gradient.addColorStop(stop, color));
      return gradient;
    };
    return {
      felt: make([[0,'#17733a'],[.5,'#21904a'],[1,'#125f30']], 0, h * .2, w * .85, h),
      pocket: '#030504'
    };
  }

  render(scene, camera) {
    const ctx = this.context, stage = this.stage;
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = '#07130e'; ctx.fillRect(0, 0, this.width, this.height);
    const styles = this.gradients(ctx), ground = [], items = [], overlay = [];
    const near = camera.near, matrix = this.viewMatrix;
    const toScreen = vertices => vertices.map(p => this.projectCamera(p, camera));
    const light = new THREE.Vector3(.25, 1, .3).normalize().transformDirection(camera.matrixWorldInverse);
    const add = (vertices, kind, material, layer = items, cull = false) => {
      let fill;
      const colour = material?.userData?.canvasColor;
      if (kind === 'polygon' && colour !== undefined && vertices.length >= 3) {
        // Flat Lambert shading from the face normal, with back faces culled on closed meshes.
        const [a, b, c] = vertices;
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz) || 1;
        nx /= length; ny /= length; nz /= length;
        const facing = -(nx * a.x + ny * a.y + nz * a.z);
        if (cull && facing <= 0) return;
        if (facing < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const shade = .34 + .66 * Math.max(0, nx * light.x + ny * light.y + nz * light.z);
        const r = (colour >> 16 & 255) * shade, g = (colour >> 8 & 255) * shade, bl = (colour & 255) * shade;
        fill = `rgb(${r | 0},${g | 0},${bl | 0})`;
      }
      const clipped = this.clipNear(vertices, near);
      if (clipped.length < 3) return;
      const depth = clipped.reduce((sum, p) => sum - p.z, 0) / clipped.length;
      layer.push({kind, points: toScreen(clipped), depth, material, fill});
    };
    const transformed = (geometry, object) => {
      matrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      const e = matrix.elements, positions = geometry.attributes.position, output = [];
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        output.push({x: e[0]*x + e[4]*y + e[8]*z + e[12], y: e[1]*x + e[5]*y + e[9]*z + e[13], z: e[2]*x + e[6]*y + e[10]*z + e[14]});
      }
      return output;
    };
    scene.traverseVisible(object => {
      if (object.userData.canvasSkip) return;
      if (object === stage.cloth) {
        const vertices = object.userData.canvasOutline.map(([x, y]) => this.cameraPoint(new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld), camera));
        add(vertices, 'polygon', object.material, ground);
        return;
      }
      if (object === stage.whiteBall || object === stage.blackBall) {
        if (object.position.y < stage.radius - .012) return;
        const center = this.cameraPoint(object.getWorldPosition(new THREE.Vector3()), camera);
        if (center.z < -near) items.push({kind:'ball', point:this.projectCamera(center, camera), depth:-center.z, white:object === stage.whiteBall, radius:stage.radius});
        return;
      }
      if (object === stage.whiteShadow || object === stage.blackShadow) {
        const center = object.getWorldPosition(new THREE.Vector3()), points = [];
        for (let i = 0; i < 28; i++) {
          const angle = 2 * Math.PI * i / 28;
          points.push(this.cameraPoint(new THREE.Vector3(center.x + Math.cos(angle) * stage.radius * 1.45, center.y, center.z + Math.sin(angle) * stage.radius * 1.45), camera));
        }
        add(points, 'shadow', object.material);
        return;
      }
      if (object.isLine) {
        const vertices = transformed(object.geometry, object);
        if (vertices.length < 2) return;
        const a = vertices[0], b = vertices[1], aIn = a.z <= -near, bIn = b.z <= -near;
        if (!aIn && !bIn) return;
        const points = [a, b];
        if (aIn !== bIn) {
          const t = (-near - a.z) / (b.z - a.z);
          points[aIn ? 1 : 0] = {x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:-near};
        }
        overlay.push({kind:'line', points:toScreen(points), depth:0, material:object.material});
        return;
      }
      if (!object.isMesh || !object.geometry?.attributes.position) return;
      const geometry = object.geometry, vertices = transformed(geometry, object), index = geometry.index;
      const count = index ? index.count : vertices.length;
      const materials = Array.isArray(object.material) ? object.material : null;
      const materialAt = i => {
        if (!materials) return object.material;
        const group = geometry.groups.find(g => i >= g.start && i < g.start + g.count);
        return materials[group ? group.materialIndex : 0];
      };
      for (let i = 0; i + 2 < count; i += 3) {
        const a = index ? index.getX(i) : i, b = index ? index.getX(i+1) : i+1, c = index ? index.getX(i+2) : i+2;
        const material = materialAt(i);
        if (material.userData.canvasSkip) continue;
        add([vertices[a], vertices[b], vertices[c]], 'polygon', material, material.depthTest === false ? overlay : items, object.userData.canvasCull === true);
      }
    });
    items.sort((a, b) => b.depth - a.depth);
    const draw = item => {
      if (item.kind === 'ball') {
        const {x, y, depth} = item.point;
        const focal = this.height * camera.zoom / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
        const r = focal * item.radius / Math.sqrt(Math.max(near * near, depth * depth - item.radius * item.radius));
        if (x + r < 0 || y + r < 0 || x - r > this.width || y - r > this.height) return;
        const gradient = ctx.createRadialGradient(x-r*.32, y-r*.38, r*.02, x, y, r);
        if (item.white) { gradient.addColorStop(0,'#fffcf3'); gradient.addColorStop(.55,'#ece3cf'); gradient.addColorStop(1,'#8e8a7b'); }
        else { gradient.addColorStop(0,'#89908e'); gradient.addColorStop(.3,'#30373a'); gradient.addColorStop(.72,'#101618'); gradient.addColorStop(1,'#020505'); }
        ctx.globalAlpha = 1; ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill();
        if (!item.white && r > 8) {
          ctx.fillStyle = '#e7e7de'; ctx.beginPath(); ctx.arc(x+r*.28, y-r*.13, r*.25, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#171b19'; ctx.font = `bold ${Math.max(5,r*.34)}px sans-serif`; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('8', x+r*.28, y-r*.12);
        }
        return;
      }
      const p = item.points;
      ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y);
      for (let i=1;i<p.length;i++) ctx.lineTo(p[i].x, p[i].y);
      const mat = item.material;
      if (item.kind === 'line') {
        ctx.globalAlpha = mat.opacity; ctx.strokeStyle = `#${mat.color.getHexString()}`; ctx.lineWidth = 1.5; ctx.stroke();
      } else {
        ctx.closePath();
        ctx.globalAlpha = item.kind === 'shadow' ? .45 : mat.opacity;
        if (item.kind === 'shadow') {
          const xs = p.map(v => v.x), ys = p.map(v => v.y);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
          const radius = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2);
          const shadow = ctx.createRadialGradient(x, y, 0, x, y, radius);
          shadow.addColorStop(0, 'rgba(2,11,7,.65)'); shadow.addColorStop(1, 'rgba(2,11,7,0)');
          ctx.fillStyle = shadow;
        } else ctx.fillStyle = item.fill || styles[mat.userData.canvasStyle] || `#${mat.color.getHexString()}`;
        ctx.fill();
        if (item.fill || mat.userData.canvasStyle === 'felt') {
          // Hairline seams between adjacent faces would otherwise show through.
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .6; ctx.stroke();
        }
      }
    };
    ground.forEach(item => {
      draw(item);
      // Felt grain and the lamp's falloff over the cloth, which flat fills lack.
      const p = item.points;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
      ctx.closePath(); ctx.clip();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = this.grain(ctx); ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalCompositeOperation = 'source-over';
      const centre = this.projectPoint(new THREE.Vector3(stage.layout.L / 2, 0, -stage.layout.W / 2), camera);
      const radius = Math.max(this.width, this.height) * .85;
      const lamp = ctx.createRadialGradient(centre.x, centre.y, radius * .08, centre.x, centre.y, radius);
      lamp.addColorStop(0, 'rgba(255,248,230,.10)'); lamp.addColorStop(.55, 'rgba(0,0,0,0)'); lamp.addColorStop(1, 'rgba(0,10,4,.42)');
      ctx.fillStyle = lamp; ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    });
    items.forEach(draw);
    overlay.forEach(draw);
    ctx.globalAlpha = 1;
  }
}
