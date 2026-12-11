import * as THREE from '../vendor/three.module.min.js';
import {makeClothTextures, makeMapleTexture, makeCueBallTexture, makeEightBallTexture, makeShadowDiscTexture, makePoolHallEnv} from './materials.js';
import {Canvas2DRenderer} from './canvas2d.js';
import {tableLayout, buildTable} from './table.js';
import {simulateShot, sampleFrames, firstContact, mouthOffset, mouthCentre, squirtAngle} from './physics.js';

const rad = degrees => degrees * Math.PI / 180;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const v2 = pair => new THREE.Vector2(pair[0], pair[1]);
// Table x/y/z is right-handed with z up; Three.js has y up.
const world = (point, height) => new THREE.Vector3(point.x, height, -point.y);

// Cue-ball speed off a firm 1 m/s stroke like the hardware session's; fast
// enough that even full draw still reaches the object ball.
const SHOT_SPEED = 1.45;
// Tip offsets stay within half the ball radius; beyond that a real tip miscues.
export const SPIN_LIMIT = .5;
const BACKSWING = .36, PAUSE = .1, STROKE = .12, HIT = BACKSWING + PAUSE + STROKE;
const REST_GAP = .012, BACK_GAP = .115, FOLLOW = .04;

export class ShotStage {
  constructor(canvas, geometry, finished) {
    this.canvas = canvas;
    this.data = geometry;
    this.finished = finished;
    this.ok = false;
    this.state = 'aim';
    // Preserve the 3.8 context probe: Three.js must acquire its own context.
    const options = {antialias: true, alpha: true, powerPreference: 'high-performance'};
    try {
      if (canvas.getContext('webgl2', options)) {
        this.renderer = new THREE.WebGLRenderer({canvas, ...options});
        this.rendererMode = 'webgl';
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = .98;
      }
    } catch (error) {
      console.error('WebGL renderer initialization failed:', error);
      this.renderer = null;
    }
    if (!this.renderer) this.useCanvas2D();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.ok = true;
    this.spin = {x: 0, y: 0};

    this.white = v2(geometry.white_m);
    this.black = v2(geometry.black_m);
    this.pocket = v2(geometry.pockets_m[geometry.target_pocket]);
    this.ghost = v2(geometry.ghost_m);
    this.radius = geometry.ball_radius_m;
    this.ideal = rad(geometry.ghost_direction_deg);
    this.layout = tableLayout(geometry);
    this.targetPocket = this.layout.pockets.find(p => p.name === geometry.target_pocket);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07130e);
    if (this.rendererMode === 'webgl') {
      try { this.scene.environment = makePoolHallEnv(this.renderer); }
      catch (error) { console.error('WebGL environment initialization failed:', error); this.useCanvas2D(); }
    }
    this.camera = new THREE.PerspectiveCamera(58, 1, .01, 25);
    this.desiredCamera = new THREE.PerspectiveCamera(58, 1, .01, 25);
    this.makeScene();
    this.reset();
    this.clock = new THREE.Clock();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    if (this.rendererMode === 'webgl') this.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.useCanvas2D(); }, {once:true});
    this.resize();
    this.loop();
  }

  useCanvas2D() {
    // A canvas that acquired a WebGL context cannot subsequently acquire 2D.
    const oldCanvas = this.canvas;
    this.canvas = oldCanvas.cloneNode(false);
    oldCanvas.replaceWith(this.canvas);
    this.rendererMode = '2d';
    this.renderer = new Canvas2DRenderer(this.canvas, this);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver.observe(this.canvas);
      this.resize();
    }
  }

  makeScene() {
    const {L, W} = this.layout;
    const cloth = makeClothTextures();
    const felt = new THREE.MeshPhysicalMaterial({map: cloth.map, bumpMap: cloth.bumpMap, bumpScale: 1.4, roughness: .94, metalness: 0, sheen: 1, sheenRoughness: .62, sheenColor: new THREE.Color(0x3aa565), envMapIntensity: .35});
    const cushion = felt.clone();
    const rail = new THREE.MeshPhysicalMaterial({color: 0x0b0d0e, roughness: .42, metalness: 0, clearcoat: .6, clearcoatRoughness: .28, envMapIntensity: .8});
    const railSide = new THREE.MeshStandardMaterial({color: 0x030303, roughness: 1, metalness: 0, envMapIntensity: .04});
    const floor = new THREE.MeshStandardMaterial({color: 0x161a18, roughness: .96});
    const pocketWall = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1, side: THREE.BackSide});
    const pocketBottom = new THREE.MeshStandardMaterial({color: 0x010101, roughness: 1});
    const lip = new THREE.MeshStandardMaterial({color: 0x070707, roughness: .55});
    felt.userData.canvasStyle = 'felt';
    cushion.userData.canvasStyle = 'cushion'; cushion.userData.canvasColor = 0x1d8a46;
    rail.userData.canvasStyle = 'rail'; rail.userData.canvasColor = 0x1a1d1e;
    // Rail walls sit behind the cushions or inside the pockets; the 2D painter skips them.
    railSide.userData.canvasStyle = 'rail'; railSide.userData.canvasSkip = true;
    const {group, bed} = buildTable(this.layout, {felt, cushion, rail, railSide, floor, pocketWall, pocketBottom, lip});
    this.cloth = bed;
    this.scene.add(group);

    // A pool-hall lamp over the table, a soft sky fill and a weak key for shape.
    this.scene.add(new THREE.HemisphereLight(0xeef6f1, 0x0c1410, .34));
    const lamp = new THREE.SpotLight(0xfff4e6, 2.6, 0, .74, 1, 0);
    lamp.position.set(L / 2, 1.3, -W / 2);
    lamp.target.position.set(L / 2, 0, -W / 2);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.camera.near = .5; lamp.shadow.camera.far = 2.4;
    lamp.shadow.bias = -.00012; lamp.shadow.normalBias = .002; lamp.shadow.radius = 4;
    this.scene.add(lamp, lamp.target);
    const key = new THREE.DirectionalLight(0xfff5e4, .45);
    key.position.set(-.6, 2.4, 1.6);
    this.scene.add(key);

    const ballGeo = new THREE.SphereGeometry(this.radius, 48, 32);
    const ballMat = map => new THREE.MeshPhysicalMaterial({map, roughness: .06, metalness: 0, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.2});
    this.whiteBall = new THREE.Mesh(ballGeo, ballMat(makeCueBallTexture()));
    this.blackBall = new THREE.Mesh(ballGeo, ballMat(makeEightBallTexture()));
    this.blackBall.rotation.set(.35, -1.15, .2);
    this.whiteBall.castShadow = this.blackBall.castShadow = true;
    this.scene.add(this.whiteBall, this.blackBall);
    const shadowMap = makeShadowDiscTexture();
    const shadow = () => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(this.radius * 2.6, this.radius * 2.6), new THREE.MeshBasicMaterial({map: shadowMap, transparent: true, opacity: .55, depthWrite: false}));
      m.rotation.x = -Math.PI / 2; m.position.y = .0008; this.scene.add(m); return m;
    };
    this.whiteShadow = shadow(); this.blackShadow = shadow();

    // A maple cue with ferrule, chalked tip, joint and dark butt; local +z points back.
    this.cue = new THREE.Group();
    const part = (rTip, rBack, length, z, material, style, colour) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTip, rBack, length, 28, 1), material);
      mesh.rotation.x = Math.PI / 2; mesh.position.z = z + length / 2;
      material.userData.canvasStyle = style; material.userData.canvasColor = colour;
      mesh.castShadow = true; this.cue.add(mesh); return mesh;
    };
    part(.0062, .0063, .004, 0, new THREE.MeshStandardMaterial({color: 0x3f79ad, roughness: .95}), 'tip', 0x3f79ad);
    part(.0063, .0064, .013, .004, new THREE.MeshPhysicalMaterial({color: 0xf3efe5, roughness: .25, clearcoat: .6}), 'ferrule', 0xf1ede2);
    const maple = makeMapleTexture(); maple.repeat.set(1, 3);
    part(.0064, .0108, .70, .017, new THREE.MeshPhysicalMaterial({map: maple, roughness: .3, clearcoat: .55, clearcoatRoughness: .22}), 'cue', 0xe2c69a);
    part(.0109, .0111, .012, .717, new THREE.MeshPhysicalMaterial({color: 0xbfc2c4, roughness: .25, metalness: .8}), 'ring', 0xc4c6c6);
    part(.0111, .0146, .70, .729, new THREE.MeshPhysicalMaterial({color: 0x24140e, roughness: .35, clearcoat: .7, clearcoatRoughness: .2}), 'butt', 0x2a1911);
    this.scene.add(this.cue);
    this.guides = new THREE.Group();
    this.guides.visible = false;
    this.scene.add(this.guides);
  }

  resize() {
    if (!this.ok) return;
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.state = 'aim';
    this.offsetDeg = (1.5 + Math.random() * 2.5) * (Math.random() < .5 ? -1 : 1);
    this.whitePosition = this.white.clone(); this.blackPosition = this.black.clone();
    this.whiteHeight = this.blackHeight = this.radius;
    this.guides.visible = false; this.cue.visible = true;
    this.whiteBall.visible = this.blackBall.visible = true;
    this.whiteShadow.visible = this.blackShadow.visible = true;
    this.sim = null; this.elapsed = 0;
    this.updateCue(); this.syncBalls(); this.poseCamera(true);
  }

  aimBy(degrees) {
    if (this.state !== 'aim') return;
    this.offsetDeg = clamp(this.offsetDeg + degrees, -15, 15);
    this.updateCue();
  }

  direction() { const a = this.ideal + rad(this.offsetDeg); return new THREE.Vector2(Math.cos(a), Math.sin(a)); }

  // Tip position on the cue ball as fractions of its radius (x right, y up).
  setSpin(x, y) {
    const r = Math.hypot(x, y), k = r > SPIN_LIMIT ? SPIN_LIMIT / r : 1;
    this.spin = {x: x * k, y: y * k};
    if (this.state === 'aim') this.updateCue();
    return this.spin;
  }

  squirtDeg() { return squirtAngle(this.spin.x) * 180 / Math.PI; }

  updateCue(gap = REST_GAP) {
    // The tip meets the ball at the chosen offset, with the cue held level.
    const d = this.direction(), R = this.radius;
    const a = this.spin.x * R, b = this.spin.y * R, depth = Math.sqrt(Math.max(0, R * R - a * a - b * b));
    const right = new THREE.Vector2(d.y, -d.x);
    this.cue.position.copy(world(this.white.clone().addScaledVector(d, -(depth + gap)).addScaledVector(right, a), R + b));
    this.cue.rotation.y = Math.atan2(-d.x, d.y);
  }

  syncBalls() {
    this.whiteBall.position.copy(world(this.whitePosition, this.whiteHeight));
    this.blackBall.position.copy(world(this.blackPosition, this.blackHeight));
    this.whiteShadow.position.copy(world(this.whitePosition, .0008));
    this.blackShadow.position.copy(world(this.blackPosition, .0008));
  }

  poseCamera(snap = false) {
    const camera = this.desiredCamera;
    camera.aspect = this.camera.aspect;
    if (this.state === 'aim' || this.state === 'shot') {
      const d = this.direction();
      // During the shot the eye leans forward and up, following the ball to the contact.
      const lean = this.state === 'shot' ? smooth((this.elapsed - HIT) / 1.1) : 0;
      camera.up.set(0, 1, 0);
      camera.position.copy(world(this.white.clone().addScaledVector(d, -.5 + .32 * lean), .30 + .12 * lean));
      camera.lookAt(world(this.white.clone().addScaledVector(d, .5 + .38 * lean), -.03));
    } else {
      const {L: length, W: width} = this.layout;
      const vertical = width + .20;
      const horizontal = length + .20;
      const required = Math.max(vertical, horizontal / Math.max(.1, camera.aspect));
      const height = Math.max(1.25, required / (2 * Math.tan(rad(58 / 2))) * 1.12);
      camera.position.set(length / 2, height, -width / 2);
      camera.up.set(0, 0, -1);
      camera.lookAt(length / 2, 0, -width / 2);
    }
    if (snap) { this.camera.position.copy(camera.position); this.camera.quaternion.copy(camera.quaternion); }
  }

  makeGuides(direction) {
    while (this.guides.children.length) {
      const child = this.guides.children[0]; this.guides.remove(child); child.geometry.dispose(); child.material.dispose();
    }
    const length = this.data.white_to_ghost_m;
    const at = a => this.white.clone().add(new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(length));
    const left = at(this.ideal + rad(this.data.pocket_band_half_deg)), right = at(this.ideal - rad(this.data.pocket_band_half_deg));
    const polygon = new THREE.BufferGeometry();
    polygon.setAttribute('position', new THREE.Float32BufferAttribute([this.white.x,.003,-this.white.y,left.x,.003,-left.y,right.x,.003,-right.y], 3));
    this.guides.add(new THREE.Mesh(polygon, new THREE.MeshBasicMaterial({color: 0x8ee9ad, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false})));
    const line = (points, color, opacity) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.guides.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({color, transparent: true, opacity, depthTest: false})));
    };
    // Where the two balls actually went, then the ideal and the reader's lines.
    if (this.sim) {
      const trail = (points, color, opacity) => {
        for (let i = 1; i < points.length; i++) line([world(v2(points[i - 1]), .0045), world(v2(points[i]), .0045)], color, opacity);
      };
      trail(this.sim.trails.black, 0x0b0f0d, .75);
      trail(this.sim.trails.white, 0xf3efe2, .45);
    }
    line([world(this.white, .005), world(at(this.ideal), .005)], 0x80dfaa, .95);
    line([world(this.white, .006), world(this.white.clone().addScaledVector(direction, length), .006)], 0xfafaf3, .95);
    for (const [position, color] of [[this.white, 0xfafaf3], [this.black, 0x96a99b]]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(this.radius * .92, this.radius, 32), new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide, transparent: true, opacity: .8, depthTest: false}));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(world(position, .007));
      this.guides.add(ring);
    }
  }

  // The object ball's outgoing direction after contact. Inside the paper's
  // ±0.56° band it passes between the jaws; outside it clips a jaw, and far
  // outside it follows the plain ghost-ball geometry.
  objectAngle(contact, e) {
    const pocket = this.targetPocket, from = [this.black.x, this.black.y];
    const m = mouthCentre(pocket), theta0 = Math.atan2(m[1] - from[1], m[0] - from[0]);
    const band = this.data.pocket_band_half_deg, clearance = this.layout.clearance;
    if (this.orientation === undefined) {
      const geoAt = offset => firstContact([this.white.x, this.white.y], from, this.ideal + rad(offset), this.radius).normalAngle;
      this.orientation = Math.sign(geoAt(band) - geoAt(-band)) || -1;
    }
    const side = (Math.sign(e) || 1) * this.orientation;
    const solve = target => {
      let lo = 0, hi = side * rad(35);
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (Math.abs(mouthOffset(pocket, from, theta0 + mid)) < target) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    };
    const inside = solve(clearance * .97);
    if (Math.abs(e) <= band) return theta0 + inside * Math.abs(e) / band;
    const beyond = Math.abs(e) - band, edge = solve(clearance + .005);
    const linear = edge + inside / band * beyond;
    const geometric = contact.normalAngle - theta0;
    const blend = clamp(beyond / (1.5 * band), 0, 1);
    let delta = linear * (1 - blend) + geometric * blend;
    if (Math.sign(delta) !== Math.sign(edge) || Math.abs(delta) < Math.abs(edge)) delta = linear;
    return theta0 + delta;
  }

  strike() {
    if (!this.ok || this.state !== 'aim') return null;
    // Side spin squirts the cue ball off the aim line; the paper's band applies
    // to the direction the cue ball actually leaves in.
    const aim = this.direction(), aimAngle = Math.atan2(aim.y, aim.x);
    const squirtDeg = this.squirtDeg(), errorDeg = this.offsetDeg + squirtDeg;
    const angle = aimAngle + rad(squirtDeg), direction = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    const white = [this.white.x, this.white.y], black = [this.black.x, this.black.y];
    const contact = firstContact(white, black, angle, this.radius);
    const pocketed = !!contact && Math.abs(errorDeg) <= this.data.pocket_band_half_deg + 1e-10;
    const outcome = pocketed ? 'pocketed' : contact ? 'missed' : 'clean-miss';
    this.sim = simulateShot(this.layout, {white, black, angle, aimAngle, speed: SHOT_SPEED, outcome, spin: this.spin,
      objectAngle: contact ? this.objectAngle(contact, errorDeg) : null});
    this.shot = {outcome, pocketed, contact: !!contact, errorDeg, aimDeg: this.offsetDeg, squirtDeg, spin: {...this.spin}};
    this.makeGuides(direction);
    this.state = 'shot'; this.elapsed = 0;
    return this.shot;
  }

  roll(mesh, from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, distance = Math.hypot(dx, dy);
    if (distance < 1e-7) return;
    const axis = new THREE.Vector3(-dy, 0, -dx).normalize();
    mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, distance / this.radius));
  }

  playShot(dt) {
    this.elapsed += dt;
    const t = this.elapsed;
    // Back swing, a short pause, then the stroke drives the tip through the cue ball.
    let gap;
    if (t < BACKSWING) gap = REST_GAP + (BACK_GAP - REST_GAP) * smooth(t / BACKSWING);
    else if (t < BACKSWING + PAUSE) gap = BACK_GAP;
    else if (t < HIT) { const k = (t - BACKSWING - PAUSE) / STROKE; gap = BACK_GAP * (1 - k * k); }
    else gap = -FOLLOW * smooth((t - HIT) / .12);
    this.updateCue(gap);
    this.cue.visible = t < HIT + .55;
    if (t < HIT) return;
    const frame = sampleFrames(this.sim.frames, t - HIT);
    const whiteNext = v2(frame.w), blackNext = v2(frame.b);
    this.roll(this.whiteBall, this.whitePosition, whiteNext);
    this.roll(this.blackBall, this.blackPosition, blackNext);
    this.whitePosition.copy(whiteNext); this.blackPosition.copy(blackNext);
    this.whiteHeight = frame.w[2]; this.blackHeight = frame.b[2];
    this.whiteBall.visible = frame.w[3]; this.blackBall.visible = frame.b[3];
    this.whiteShadow.visible = frame.w[3] && frame.w[2] > this.radius - .004;
    this.blackShadow.visible = frame.b[3] && frame.b[2] > this.radius - .004;
    if (t - HIT >= this.sim.end) {
      // The overhead diagram returns to the measured setup after the shot plays out.
      this.whitePosition.copy(this.white); this.blackPosition.copy(this.black);
      this.whiteHeight = this.blackHeight = this.radius;
      this.whiteBall.visible = this.blackBall.visible = true;
      this.whiteShadow.visible = this.blackShadow.visible = true;
      this.cue.visible = false;
      this.state = 'reveal'; this.guides.visible = true;
      this.finished(this.shot);
    }
  }

  loop() {
    if (!this.ok) return;
    const dt = Math.min(.1, this.clock.getDelta());
    if (this.state === 'shot') { this.playShot(dt); this.syncBalls(); }
    this.poseCamera();
    const lerp = 1 - Math.exp(-dt * (this.state === 'reveal' ? 5 : 12));
    this.camera.position.lerp(this.desiredCamera.position, lerp);
    this.camera.quaternion.slerp(this.desiredCamera.quaternion, lerp);
    try { this.renderer.render(this.scene, this.camera); }
    catch (error) {
      if (this.rendererMode !== 'webgl') throw error;
      console.error('WebGL rendering failed:', error);
      this.useCanvas2D();
      this.renderer.render(this.scene, this.camera);
    }
    requestAnimationFrame(() => this.loop());
  }
}
