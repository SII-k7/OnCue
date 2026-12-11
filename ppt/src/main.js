import {ShotStage} from './stage3d.js';

const $ = id => document.getElementById(id);
const loading = $('loading');
const data = await fetch('../assets/data/shot24_geometry.json').then(response => {
  if (!response.ok) throw new Error('The registered shot data could not be loaded.');
  return response.json();
}).catch(error => {
  loading.textContent = 'The table could not load. Refresh to try again.';
  loading.classList.add('failed');
  throw error;
});
let attempts = 0, pocketed = 0, fine = false, drag = null;
const yourErrors = [];
const RADIUS_MM = data.ball_radius_m * 1000;
const MINUS = '−', NARROW = ' ';
const signed = (value, digits) => `${value < 0 ? MINUS : value > 0 ? '+' : ''}${digits === undefined ? Math.abs(value) : Math.abs(value).toFixed(digits)}`;
const capitalise = text => text.charAt(0).toUpperCase() + text.slice(1);

// A small top-down map of the paper's layout beside the provenance line.
function drawLayoutMap() {
  const svg = $('layout-map'), L = data.table.playing_length_m, W = data.table.playing_width_m, pad = .05;
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${L + 2 * pad} ${W + 2 * pad}`);
  const dot = ([x, y], r, kind) => `<circle cx="${x}" cy="${W - y}" r="${r}" class="${kind}"/>`;
  svg.innerHTML = `<rect width="${L}" height="${W}" rx=".02" class="map-bed"/>`
    + dot(data.black_m, .05, 'map-black') + dot(data.white_m, .05, 'map-white');
}

function drawStrip(error) {
  const svg = $('error-strip');
  const min = -1.25, max = 1.25, x0 = 30, x1 = 410;
  // The paper defines positive error to the left of the ideal direction.
  const map = value => x0 + (max - Math.max(min, Math.min(max, value))) / (max - min) * (x1 - x0);
  const y0 = 54, y1 = 104, ink = 'rgba(243,239,228,';
  const bandX = map(data.pocket_band_half_deg), bandW = map(-data.pocket_band_half_deg) - bandX;
  const pieces = [
    `<rect x="${bandX}" y="${y0}" width="${bandW}" height="${y1 - y0}" rx="2" fill="#4b8061" opacity=".55"/>`,
    `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" stroke="${ink}.32)" stroke-width="1"/>`,
    `<line id="strip-zero" x1="${map(0)}" y1="${y0}" x2="${map(0)}" y2="${y1}" stroke="#80dfaa" stroke-opacity=".75" stroke-dasharray="2 3"/>`
  ];
  [-1, 0, 1].forEach(value => pieces.push(`<text x="${map(value)}" y="122" text-anchor="middle" fill="${ink}.62)" font-size="11">${signed(value)}°</text>`));
  pieces.push(`<text x="${x0}" y="141" fill="${ink}.5)" font-size="10.5">Left</text><text x="${x1}" y="141" text-anchor="end" fill="${ink}.5)" font-size="10.5">Right</text>`);
  data.valid_hardware_shots.forEach((shot, index) => {
    const x = map(shot.error_deg), y = 63 + (index % 4) * 10;
    const fill = shot.pocketed ? '#8fd3a8' : '#dc9a82';
    pieces.push(`<circle cx="${x}" cy="${y}" r="4" fill="${fill}" stroke="#0c0f0e" stroke-width="1.2"><title>${signed(shot.error_deg, 3)}°, ${shot.pocketed ? 'pocketed' : 'missed'}</title></circle>`);
    // Shots beyond the axis sit on its edge with their real value beside them.
    if (Math.abs(shot.error_deg) > max) pieces.push(`<text class="clip-label" x="${x + (shot.error_deg > 0 ? 6 : -6)}" y="${index % 2 ? 10 : 22}" text-anchor="${shot.error_deg > 0 ? 'start' : 'end'}" fill="#e2ad94" font-size="10.5">${shot.error_deg > 0 ? '‹ ' : ''}${Math.abs(shot.error_deg).toFixed(1)}°${shot.error_deg > 0 ? '' : ' ›'}</text>`);
  });
  const readerX = map(error);
  const readerAnchor = readerX < 70 ? 'start' : readerX > 370 ? 'end' : 'middle';
  const off = Math.abs(error) > max ? ` ${signed(error, 2)}°` : '';
  pieces.push(`<path d="M ${readerX} 43 l -5 7 h 10 z" fill="#f3efe4"/><line id="strip-reader" x1="${readerX}" y1="50" x2="${readerX}" y2="${y1}" stroke="#f3efe4" stroke-width="1.2"/><text id="strip-you" x="${readerX}" y="37" text-anchor="${readerAnchor}" fill="#f3efe4" font-size="11" font-weight="600">You${off}</text>`);
  svg.innerHTML = pieces.join('');
}

// Where the tip strikes, in plain words: e.g. "follow, right" and "10.3 mm off centre".
function spinParts({x, y}) {
  const words = [];
  if (Math.abs(y) >= .02) words.push(y > 0 ? 'follow' : 'draw');
  if (Math.abs(x) >= .02) words.push(x > 0 ? 'right' : 'left');
  if (!words.length) return null;
  return {words: words.join(', '), offset: `${(Math.hypot(x, y) * RADIUS_MM).toFixed(1)}${NARROW}mm off centre`};
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function reveal(shot) {
  attempts++;
  if (shot.pocketed) pocketed++;
  yourErrors.push(Math.abs(shot.errorDeg));
  $('result-number').textContent = String(attempts);
  $('verdict').textContent = shot.pocketed ? 'Pocketed.' : shot.contact ? 'Missed.' : 'Clean miss.';
  $('result-caption').textContent = (shot.pocketed ? 'Your line was inside the pocket band.' : shot.contact ? 'The black ball missed the pocket.' : 'The cue ball passed the black ball without contact.') + ' Both balls are back on their spots, with these lines drawn on the table:';
  $('error-deg').textContent = `${Math.abs(shot.errorDeg).toFixed(2)}°`;
  $('error-side').textContent = Math.abs(shot.errorDeg) < .005 ? 'on the ideal line' : `${shot.errorDeg > 0 ? 'left' : 'right'} of ideal`;
  $('error-mm').textContent = `${(Math.abs(Math.tan(shot.errorDeg * Math.PI / 180)) * data.white_to_ghost_m * 1000).toFixed(1)}${NARROW}mm`;
  $('tally').textContent = `${pocketed} / ${attempts}`;
  $('your-median').textContent = `${median(yourErrors).toFixed(2)}°`;
  const note = $('spin-note'), parts = spinParts(shot.spin);
  note.hidden = !parts;
  if (parts) {
    $('note-dot').setAttribute('cx', (shot.spin.x * 11).toFixed(2));
    $('note-dot').setAttribute('cy', (-shot.spin.y * 11).toFixed(2));
    const squirt = Math.abs(shot.squirtDeg) >= .005 ? ` Side spin pushed the cue ball ${Math.abs(shot.squirtDeg).toFixed(2)}° ${shot.squirtDeg > 0 ? 'left' : 'right'} of your aim, which was ${Math.abs(shot.aimDeg).toFixed(2)}° ${shot.aimDeg >= 0 ? 'left' : 'right'} of ideal.` : '';
    $('spin-note-text').textContent = `Tip ${parts.offset} (${parts.words}).${squirt}`;
  }
  drawStrip(shot.errorDeg);
  $('result').hidden = false;
  $('heading').textContent = 'The line, revealed.';
  document.body.classList.remove('revealing');
  document.body.classList.add('revealed');
}

drawLayoutMap();
const stage = new ShotStage($('table'), data, reveal);
// The constructor has drawn the first frame; let it reach the screen, then fade the notice.
requestAnimationFrame(() => loading.classList.add('done'));
// Expose the scene state for browser verification; the interface never displays it before a strike.
window.oncueShot = stage;
{
  const strike = () => {
    if (!stage.strike()) return;
    document.body.classList.add('revealing');
  };
  $('strike').addEventListener('click', strike);
  $('again').addEventListener('click', () => {
    document.body.classList.remove('revealed', 'revealing');
    $('result').hidden = true;
    $('heading').textContent = 'Aim by eye.';
    stage.reset();
    window.scrollTo({top: 0, behavior: 'instant'});
  });
  $('fine').addEventListener('click', () => {
    fine = !fine;
    $('fine').setAttribute('aria-pressed', String(fine));
  });
  // Spin pad: the ball face spans 46 units, the allowed circle half of that.
  const pad = $('spin-pad'), face = pad.querySelector('svg'), dot = $('spin-dot'), halo = $('spin-halo');
  const showSpin = spin => {
    const cx = (spin.x * 46).toFixed(2), cy = (-spin.y * 46).toFixed(2);
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
    halo.setAttribute('cx', cx); halo.setAttribute('cy', cy);
    const parts = spinParts(spin);
    $('spin-readout').textContent = parts ? capitalise(parts.words) : 'Centre ball';
    $('spin-detail').textContent = parts ? parts.offset : 'No spin';
    pad.setAttribute('aria-valuetext', parts ? `${capitalise(parts.words)}, ${parts.offset}` : 'Centre ball, no spin');
  };
  const spinFromPointer = event => {
    const box = face.getBoundingClientRect(), r = box.width * 46 / 100;
    const x = (event.clientX - (box.left + box.width / 2)) / r, y = -(event.clientY - (box.top + box.height / 2)) / r;
    showSpin(stage.setSpin(x, y));
  };
  let spinning = null;
  // Only the ball itself takes the pointer; the words beside it do not move the tip.
  face.addEventListener('pointerdown', event => {
    if (stage.state !== 'aim' || !event.isPrimary) return;
    spinning = event.pointerId; face.setPointerCapture(event.pointerId); spinFromPointer(event); event.preventDefault();
  });
  face.addEventListener('pointermove', event => { if (spinning === event.pointerId) spinFromPointer(event); });
  const endSpin = event => { if (spinning === event.pointerId) spinning = null; };
  face.addEventListener('pointerup', endSpin);
  face.addEventListener('pointercancel', endSpin);
  face.addEventListener('dblclick', () => { if (stage.state === 'aim') showSpin(stage.setSpin(0, 0)); });
  showSpin(stage.spin);
  const input = $('table').parentElement;
  input.addEventListener('pointerdown', event => {
    if (event.target !== stage.canvas || stage.state !== 'aim' || !event.isPrimary) return;
    drag = {id: event.pointerId, x: event.clientX};
    stage.canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  input.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    stage.aimBy(-(event.clientX - drag.x) * (fine || event.shiftKey ? .01 : .05));
    drag.x = event.clientX;
  });
  const endDrag = event => { if (drag?.id === event.pointerId) drag = null; };
  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  window.addEventListener('keydown', event => {
    if (stage.state !== 'aim') return;
    if (document.activeElement === pad && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) {
      // With the spin pad focused, the arrow keys move the tip instead of the aim.
      event.preventDefault();
      const step = .05, {x, y} = stage.spin;
      if (event.key === 'Home') showSpin(stage.setSpin(0, 0));
      else showSpin(stage.setSpin(x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), y + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0)));
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      stage.aimBy((event.key === 'ArrowRight' || event.key === 'ArrowUp' ? -1 : 1) * (event.shiftKey || fine ? .01 : .05));
    } else if (event.code === 'Space' && !event.target.closest('button, a')) {
      event.preventDefault(); strike();
    }
  });
}
