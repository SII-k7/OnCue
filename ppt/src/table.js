// Compact-table layout from the registered 24-shot geometry, plus its meshes.
// Table coordinates are metres: x along the length, y across, z up; the
// playing surface spans [0, L] x [0, W] between the cushion noses.
import * as THREE from '../vendor/three.module.min.js';

const CUSHION_DEPTH = .026;      // nose to rail
const CUSHION_HEIGHT = .040;     // cushion top above the cloth
const RAIL_HEIGHT = .0435;       // black rail top above the cloth
const SIDE_FACING_CONVERGE = .004;

export function tableLayout(data) {
  const L = data.table.playing_length_m, W = data.table.playing_width_m;
  const rail = Math.min((data.table.outer_length_m - L) / 2, (data.table.outer_width_m - W) / 2);
  const R = data.ball_radius_m, mouth = data.pocket_diameter_m, cd = CUSHION_DEPTH;
  const cj = mouth / Math.SQRT2;   // corner jaws sit this far from the corner along each cushion
  const sj = mouth / 2;            // side jaws sit this far from the side-pocket centre
  const pockets = [];
  for (const [name, [x, y]] of Object.entries(data.pockets_m)) {
    if (name.startsWith('corner')) {
      const sx = x < L / 2 ? 1 : -1, sy = y < W / 2 ? 1 : -1; // inward signs
      const inward = [sx / Math.SQRT2, sy / Math.SQRT2];
      pockets.push({name, kind: 'corner', x, y, inward,
        jaws: [[x + sx * cj, y], [x, y + sy * cj]],
        hole: {x, y, r: mouth / 2},
        mouthDistance: cj / Math.SQRT2});
    } else {
      const sy = y < W / 2 ? 1 : -1;
      pockets.push({name, kind: 'side', x, y, inward: [0, sy],
        jaws: [[x - sj, y], [x + sj, y]],
        hole: {x, y: y - sy * .006, r: .033},
        mouthDistance: 0});
    }
  }
  // Six cushions: nose between two jaws, facings back to the rail line.
  const cushions = [];
  const along = (axis, a, b, fixed, back, endA, endB) => cushions.push({axis, a, b, fixed, back, endA, endB});
  for (const [y, back] of [[0, -cd], [W, W + cd]]) {
    along('x', cj, L / 2 - sj, y, back, 'corner', 'side');
    along('x', L / 2 + sj, L - cj, y, back, 'side', 'corner');
  }
  for (const [x, back] of [[0, -cd], [L, L + cd]]) along('y', cj, W - cj, x, back, 'corner', 'corner');
  for (const c of cushions) {
    const outward = Math.sign(c.back - c.fixed);
    const shift = (end, sign) => end === 'corner' ? -sign * cd : sign * SIDE_FACING_CONVERGE;
    const backA = c.a + shift(c.endA, 1), backB = c.b - shift(c.endB, 1);
    c.backA = backA; c.backB = backB; c.outward = outward;
    const p = (t, s) => c.axis === 'x' ? [t, s] : [s, t];
    c.nose = [p(c.a, c.fixed), p(c.b, c.fixed)];
    c.polygon = [p(c.a, c.fixed), p(c.b, c.fixed), p(backB, c.back), p(backA, c.back)];
    c.facings = [[p(c.a, c.fixed), p(backA, c.back)], [p(c.b, c.fixed), p(backB, c.back)]];
    c.normal = c.axis === 'x' ? [0, -outward] : [-outward, 0];
  }
  const segments = [];
  for (const c of cushions) { segments.push(c.nose); segments.push(...c.facings); }
  return {L, W, R, rail, cd, cj, sj, mouth, pockets, cushions, segments,
    clearance: mouth / 2 - R, cushionHeight: CUSHION_HEIGHT, railHeight: RAIL_HEIGHT};
}

// Boundary of a rectangle minus (or united with) circles that each cut its
// perimeter in one connected run. Points are [x, y], counter-clockwise.
export function rectWithCircles(x0, y0, x1, y1, circles, mode) {
  const edges = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  const lengths = edges.map(([ax, ay, bx, by]) => Math.hypot(bx - ax, by - ay));
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  const P = lengths.reduce((a, b) => a + b, 0);
  const at = s => {
    s = ((s % P) + P) % P;
    let i = 0; while (i < 3 && s >= starts[i + 1]) i++;
    const [ax, ay, bx, by] = edges[i], t = (s - starts[i]) / lengths[i];
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  };
  const insideRect = ([x, y]) => x > x0 && x < x1 && y > y0 && y < y1;
  const runs = [];
  for (const c of circles) {
    const hits = [];
    edges.forEach(([ax, ay, bx, by], i) => {
      const dx = (bx - ax) / lengths[i], dy = (by - ay) / lengths[i];
      const fx = ax - c.x, fy = ay - c.y, b = dx * fx + dy * fy, q = fx * fx + fy * fy - c.r * c.r;
      const disc = b * b - q;
      if (disc <= 0) return;
      for (const t of [-b - Math.sqrt(disc), -b + Math.sqrt(disc)]) if (t >= 0 && t < lengths[i]) hits.push(starts[i] + t);
    });
    if (hits.length !== 2) throw new Error('A pocket circle must cross the table outline once.');
    hits.sort((a, b) => a - b);
    const mid = at((hits[0] + hits[1]) / 2), within = Math.hypot(mid[0] - c.x, mid[1] - c.y) < c.r;
    runs.push(within ? {c, entry: hits[0], exit: hits[1]} : {c, entry: hits[1], exit: hits[0] + P});
  }
  const begin = runs[0].exit;
  const rel = s => ((s - begin) % P + P) % P;
  runs.sort((a, b) => rel(a.entry) - rel(b.entry));
  const out = [];
  let position = begin;
  for (const run of runs) {
    for (const corner of starts) {
      if (rel(corner) > rel(position) && rel(corner) < rel(run.entry)) out.push(at(corner));
    }
    const e = at(run.entry), x = at(run.exit), c = run.c;
    out.push(e);
    const a0 = Math.atan2(e[1] - c.y, e[0] - c.x);
    let a1 = Math.atan2(x[1] - c.y, x[0] - c.x);
    let ccw = a1 - a0; while (ccw <= 0) ccw += 2 * Math.PI;
    const midCCW = a0 + ccw / 2, probe = [c.x + c.r * Math.cos(midCCW), c.y + c.r * Math.sin(midCCW)];
    const wantInside = mode === 'minus';
    const span = insideRect(probe) === wantInside ? ccw : ccw - 2 * Math.PI;
    const steps = Math.max(4, Math.ceil(Math.abs(span) / (Math.PI / 30)));
    for (let k = 1; k < steps; k++) {
      const a = a0 + span * k / steps;
      out.push([c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)]);
    }
    out.push(x);
    position = run.exit;
  }
  if (Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-9) out.pop();
  return out;
}

// Cushion cross-section: (distance behind the nose line, height). The nose
// sits at ball-contact height with an undercut below it, like a K-profile.
const PROFILE = [[.010, 0], [.0002, .0335], [.0006, .0362], [.0022, .0386], [.0055, .0399], [.012, .0404], [CUSHION_DEPTH, .0405]];

function cushionGeometry(c) {
  const cd = CUSHION_DEPTH, rows = PROFILE.length;
  const endAt = (start, back, d) => start + (back - start) * d / cd;
  const point = (t, d, h) => c.axis === 'x' ? [t, c.fixed + c.outward * d, h] : [c.fixed + c.outward * d, t, h];
  const columns = Math.max(2, Math.ceil(Math.abs(c.b - c.a) / .05));
  const positions = [], uvs = [], index = [];
  const arc = [0];
  for (let i = 1; i < rows; i++) arc.push(arc[i - 1] + Math.hypot(PROFILE[i][0] - PROFILE[i - 1][0], PROFILE[i][1] - PROFILE[i - 1][1]));
  for (let j = 0; j <= columns; j++) {
    const k = j / columns;
    for (let i = 0; i < rows; i++) {
      const [d, h] = PROFILE[i];
      const t = endAt(c.a, c.backA, d) * (1 - k) + endAt(c.b, c.backB, d) * k;
      const [x, y, z] = point(t, d, h);
      positions.push(x, y, z); uvs.push(t, arc[i]);
    }
  }
  for (let j = 0; j < columns; j++) for (let i = 0; i < rows - 1; i++) {
    const a = j * rows + i, b = a + 1, c2 = a + rows, d2 = c2 + 1;
    index.push(a, c2, b, b, c2, d2);
  }
  // Jaw caps: the full section including the hidden back and base corners.
  const section = [...PROFILE, [CUSHION_DEPTH, 0]];
  for (const [start, back] of [[c.a, c.backA], [c.b, c.backB]]) {
    const base = positions.length / 3;
    for (const [d, h] of section) {
      const [x, y, z] = point(endAt(start, back, d), d, h);
      positions.push(x, y, z); uvs.push(d, h);
    }
    for (let i = 1; i < section.length - 1; i++) index.push(base, base + i, base + i + 1);
  }
  // Orient every triangle outward from the cushion's core.
  const mid = point((c.a + c.b + c.backA + c.backB) / 4, cd * .6, .018);
  for (let n = 0; n < index.length; n += 3) {
    const [p, q, r] = [index[n], index[n + 1], index[n + 2]].map(v => positions.slice(v * 3, v * 3 + 3));
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const centre = [(p[0] + q[0] + r[0]) / 3 - mid[0], (p[1] + q[1] + r[1]) / 3 - mid[1], (p[2] + q[2] + r[2]) / 3 - mid[2]];
    if (normal[0] * centre[0] + normal[1] * centre[1] + normal[2] * centre[2] < 0) [index[n + 1], index[n + 2]] = [index[n + 2], index[n + 1]];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// Split long straight runs so faces stay short; the 2D painter sorts per face.
function densify(points, step = .05) {
  const out = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++) out.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
  });
  return out;
}

const shapeFrom = points => {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  return shape;
};

function roundedRect(x0, y0, x1, y1, r) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

// Extrude a table-plane shape upward; local z becomes the world up axis.
function extrudeUp(shape, height, bevel, material, curveSegments = 10) {
  const geometry = new THREE.ExtrudeGeometry(shape, {depth: height - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments});
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = bevel;
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export function buildTable(layout, materials) {
  const {L, W, rail, cd, pockets, cushions} = layout;
  const group = new THREE.Group();
  const holes = pockets.map(p => p.hole);

  // Cloth bed with the six pocket holes cut out.
  const bedOutline = rectWithCircles(-cd, -cd, L + cd, W + cd, holes, 'minus');
  const bed = new THREE.Mesh(new THREE.ShapeGeometry(shapeFrom(bedOutline), 24), materials.felt);
  bed.rotation.x = -Math.PI / 2;
  bed.receiveShadow = true;
  bed.userData.canvasOutline = bedOutline;
  group.add(bed);

  // Cloth-covered rubber cushions with rounded noses and angled jaws.
  for (const c of cushions) {
    // Table (x, y, z-up) to Three.js (x, z, -y).
    const mesh = new THREE.Mesh(cushionGeometry(c), materials.cushion);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.canvasCull = true;
    group.add(mesh);
  }

  // Black rail frame with rounded pocket caps; the holes cut through its inner
  // edge. Top faces are glossy, the pocket walls and outer edge matte.
  const caps = pockets.map(p => ({x: p.x, y: p.y, r: p.kind === 'corner' ? .066 : .052}));
  const frameShape = shapeFrom(densify(rectWithCircles(-rail, -rail, L + rail, W + rail, caps, 'union')));
  frameShape.holes.push(shapeFrom(densify(rectWithCircles(-cd, -cd, L + cd, W + cd, holes, 'union'))));
  const frame = extrudeUp(frameShape, layout.railHeight, .005, [materials.rail, materials.railSide], 14);
  frame.userData.canvasCull = true;
  group.add(frame);

  // Apron, legs and floor sit below the table top and are skipped in 2D.
  const box = (x, y, z, sx, sy, sz, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    mesh.position.set(x, y, -z); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.canvasSkip = true; group.add(mesh); return mesh;
  };
  const apronH = .105, apronT = .018, outerL = L + 2 * rail, outerW = W + 2 * rail;
  box(L / 2, -apronH / 2 - .001, -rail + apronT / 2, outerL, apronH, apronT, materials.rail);
  box(L / 2, -apronH / 2 - .001, W + rail - apronT / 2, outerL, apronH, apronT, materials.rail);
  box(-rail + apronT / 2, -apronH / 2 - .001, W / 2, apronT, apronH, outerW, materials.rail);
  box(L + rail - apronT / 2, -apronH / 2 - .001, W / 2, apronT, apronH, outerW, materials.rail);
  for (const [x, z] of [[.06, .06], [L - .06, .06], [.06, W - .06], [L - .06, W - .06]]) box(x, -.43, z, .055, .64, .055, materials.rail);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), materials.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.set(L / 2, -.75, -W / 2); floor.receiveShadow = true;
  floor.userData.canvasSkip = true; group.add(floor);

  // Pocket wells: dark liners shaded toward the bottom, a rubber lip at the
  // cloth edge, and a drop the ball disappears into.
  for (const p of pockets) {
    const {x, y, r} = p.hole;
    const depth = .095, wall = new THREE.CylinderGeometry(r, r * .93, depth, 40, 4, true);
    const colors = [], pos = wall.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) + depth / 2) / depth; // 1 at the top
      const v = .015 + .085 * t * t;
      colors.push(v, v * .98, v * .95);
    }
    wall.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const well = new THREE.Mesh(wall, materials.pocketWall);
    well.position.set(x, -depth / 2 + .0005, -y);
    well.userData.canvasSkip = true;
    group.add(well);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(r * .93, 32), materials.pocketBottom);
    bottom.rotation.x = -Math.PI / 2; bottom.position.set(x, -depth + .001, -y);
    bottom.userData.canvasSkip = true;
    group.add(bottom);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r, .0022, 8, 48), materials.lip);
    lip.rotation.x = -Math.PI / 2; lip.position.set(x, .0004, -y);
    lip.userData.canvasSkip = true;
    group.add(lip);
  }
  return {group, bed};
}
