// Procedural felt, wood, ball and lighting materials, using local Three.js.

import * as THREE from '../vendor/three.module.min.js';

export function makeFeltTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Championship emerald-slate baize with subtle overhead softbox illumination falloff
  const g = ctx.createRadialGradient(512, 480, 60, 512, 512, 640);
  g.addColorStop(0, '#1d6c53');
  g.addColorStop(0.52, '#165843');
  g.addColorStop(0.85, '#114736');
  g.addColorStop(1, '#0c372a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);

  // Fine worsted wool directional micro-grain
  const img = ctx.getImageData(0, 0, 1024, 1024);
  const d = img.data;
  for (let y = 0; y < 1024; y++) {
    const rowBias = ((y % 3) - 1) * 1.4;
    for (let x = 0; x < 1024; x++) {
      const idx = (y * 1024 + x) * 4;
      const n = (Math.random() - 0.5) * 10 + rowBias;
      d[idx] = Math.max(0, Math.min(255, d[idx] + n));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + n * 1.05));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + n));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle cushion edge ambient occlusion shadow around the bed perimeter
  const edgeTop = ctx.createLinearGradient(0, 0, 0, 70);
  edgeTop.addColorStop(0, 'rgba(3, 14, 10, 0.42)');
  edgeTop.addColorStop(1, 'rgba(3, 14, 10, 0)');
  ctx.fillStyle = edgeTop;
  ctx.fillRect(0, 0, 1024, 70);

  const edgeBot = ctx.createLinearGradient(0, 954, 0, 1024);
  edgeBot.addColorStop(0, 'rgba(3, 14, 10, 0)');
  edgeBot.addColorStop(1, 'rgba(3, 14, 10, 0.42)');
  ctx.fillStyle = edgeBot;
  ctx.fillRect(0, 954, 1024, 70);

  const edgeL = ctx.createLinearGradient(0, 0, 74, 0);
  edgeL.addColorStop(0, 'rgba(3, 14, 10, 0.40)');
  edgeL.addColorStop(1, 'rgba(3, 14, 10, 0)');
  ctx.fillStyle = edgeL;
  ctx.fillRect(0, 0, 74, 1024);

  const edgeR = ctx.createLinearGradient(950, 0, 1024, 0);
  edgeR.addColorStop(0, 'rgba(3, 14, 10, 0)');
  edgeR.addColorStop(1, 'rgba(3, 14, 10, 0.40)');
  ctx.fillStyle = edgeR;
  ctx.fillRect(950, 0, 74, 1024);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeWalnutTexture(vertical = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#291a12';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 512; i++) {
    const wave = Math.sin(i * 0.04) * 6 + Math.sin(i * 0.13) * 2.5;
    const tone = 31 + Math.sin((i + wave) * 0.085) * 9 + (Math.random() - 0.5) * 3.5;
    const r = Math.max(16, Math.min(68, Math.round(tone * 1.38)));
    const g = Math.max(10, Math.min(44, Math.round(tone * 0.86)));
    const b = Math.max(7, Math.min(31, Math.round(tone * 0.58)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    if (vertical) ctx.fillRect(i, 0, 1, 512);
    else ctx.fillRect(0, i, 512, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function makeCueBallTexture() {
  // The hardware session used a plain cream cue ball.
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#f7f1e3');
  g.addColorStop(1, '#efe6d2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeEightBallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111417';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle phenolic sheen gradient
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.5, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Crisp painted ivory medallions with bold "8" on opposite sides (matching real OnCue black #8 ball!)
  [128, 384].forEach((cx) => {
    ctx.fillStyle = '#f8f5ee';
    ctx.beginPath();
    ctx.arc(cx, 128, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(18, 22, 26, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0e1114';
    ctx.font = '800 50px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('8', cx, 130);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeShadowDiscTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(2, 10, 7, 0.68)');
  g.addColorStop(0.5, 'rgba(2, 10, 7, 0.32)');
  g.addColorStop(1, 'rgba(2, 10, 7, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function makePoolHallEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1713);

  // Overhead rectangular billiard-hall luminaire softbox bar for crisp clearcoat ball reflections
  const softbox = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 6.2),
    new THREE.MeshBasicMaterial({ color: 0xfff8eb, side: THREE.DoubleSide })
  );
  softbox.rotation.x = Math.PI / 2;
  softbox.position.set(0, 4.2, 0);
  envScene.add(softbox);

  // Warm side fill cards + cool emerald bounce card
  const warmFill = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x62503c, side: THREE.DoubleSide })
  );
  warmFill.position.set(5, 1.8, 0);
  warmFill.rotation.y = -Math.PI / 2;
  envScene.add(warmFill);

  const emeraldBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 8),
    new THREE.MeshBasicMaterial({ color: 0x164a38, side: THREE.DoubleSide })
  );
  emeraldBounce.rotation.x = -Math.PI / 2;
  emeraldBounce.position.set(0, -1.8, 0);
  envScene.add(emeraldBounce);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

// Periodic value noise so the cloth texture tiles without seams.
function periodicNoise(size, cells, seed) {
  let state = seed;
  const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
  const grid = Array.from({length: cells * cells}, random);
  const value = (i, j) => grid[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)];
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / size * cells, fy = y / size * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = value(ix, iy), b = value(ix + 1, iy), c = value(ix, iy + 1), d = value(ix + 1, iy + 1);
    out[y * size + x] = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  }
  return out;
}

// Worsted billiard cloth: one tile spans 0.25 m of cloth (UVs are metres).
export function makeClothTextures() {
  const size = 1024;
  const colour = document.createElement('canvas'), bump = document.createElement('canvas');
  colour.width = colour.height = bump.width = bump.height = size;
  const ctx = colour.getContext('2d'), btx = bump.getContext('2d');
  const broad = periodicNoise(size, 6, 7), medium = periodicNoise(size, 28, 11);
  const img = ctx.createImageData(size, size), bimg = btx.createImageData(size, size);
  let state = 12345;
  const random = () => ((state = (state * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < size * size; i++) {
    const fine = random() - .5;
    const shade = 1 + (broad[i] - .5) * .11 + (medium[i] - .5) * .08 + fine * .06;
    img.data[i * 4] = Math.min(255, 20 * shade);
    img.data[i * 4 + 1] = Math.min(255, 104 * shade);
    img.data[i * 4 + 2] = Math.min(255, 50 * shade);
    img.data[i * 4 + 3] = 255;
    const height = 128 + fine * 70 + (medium[i] - .5) * 30;
    bimg.data[i * 4] = bimg.data[i * 4 + 1] = bimg.data[i * 4 + 2] = height;
    bimg.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  btx.putImageData(bimg, 0, 0);
  // Faint nap streaks along the table length, as brushed worsted cloth shows.
  for (let k = 0; k < 700; k++) {
    const x = random() * size, y = random() * size, l = 40 + random() * 200, light = random() < .5;
    for (const ox of [-size, 0, size]) {
      ctx.fillStyle = light ? 'rgba(90,190,120,.035)' : 'rgba(0,30,12,.045)';
      ctx.fillRect(x + ox, y, l, 1 + random() * 1.5);
    }
  }
  // Loose surface fibres, drawn with wrap-around so the tile stays seamless.
  for (let k = 0; k < 9000; k++) {
    const x = random() * size, y = random() * size, a = random() * Math.PI, l = 2 + random() * 7;
    const light = random() < .55;
    for (const [ox, oy] of [[0, 0], [-size, 0], [size, 0], [0, -size], [0, size]]) {
      ctx.strokeStyle = light ? `rgba(120,215,150,${.05 + random() * .07})` : `rgba(4,40,18,${.05 + random() * .06})`;
      ctx.lineWidth = .7;
      ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); ctx.stroke();
      btx.strokeStyle = light ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.14)';
      btx.lineWidth = .8;
      btx.beginPath(); btx.moveTo(x + ox, y + oy); btx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); btx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(colour), bumpMap = new THREE.CanvasTexture(bump);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [map, bumpMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.anisotropy = 8;
  }
  return {map, bumpMap};
}

export function makeMapleTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e8cfa2';
  ctx.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 2) {
    const tone = Math.sin(y * .07) * .5 + Math.sin(y * .31) * .25;
    ctx.fillStyle = `rgba(150,105,55,${.05 + Math.max(0, tone) * .08})`;
    ctx.fillRect(0, y, 64, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
