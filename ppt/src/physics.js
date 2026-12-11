// Deterministic shot playback in table coordinates (metres, seconds; +y is
// the shooter's left when facing +x, z is up). Balls slide, then roll; the
// cue tip's offset sets their spin. They collide, bounce off cushion noses and
// jaw facings, and drop once they cross a pocket mouth.

const DT = .0005, RECORD = .008, GRAVITY = 9.81, DROP = .085;
const MU_SLIDE = .2, MU_ROLL = .012, SIDE_SPIN_DECAY = 10;   // cloth friction, rad/s² for side spin
const CUSHION_E = .74, CUSHION_KEEP = .94, CUSHION_ENGLISH = .22, BALL_E = .94;
// Ball-to-cue end-mass ratio of a low-deflection shaft; sets the squirt angle.
const MASS_RATIO = 45;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = a => Math.hypot(a[0], a[1]);

export function mouthCentre(pocket) {
  return [pocket.x + pocket.inward[0] * pocket.mouthDistance, pocket.y + pocket.inward[1] * pocket.mouthDistance];
}

// Signed lateral offset where a ball leaving `from` at `angle` crosses the pocket mouth line.
export function mouthOffset(pocket, from, angle) {
  const m = mouthCentre(pocket), n = pocket.inward, d = [Math.cos(angle), Math.sin(angle)];
  const along = dot(d, n);
  if (along > -1e-9) return Infinity;
  const t = dot(sub(m, from), n) / along;
  const hit = [from[0] + d[0] * t, from[1] + d[1] * t];
  return dot(sub(hit, m), [-n[1], n[0]]);
}

// First contact of a straight cue-ball path with the object ball, if any.
export function firstContact(white, black, angle, R) {
  const d = [Math.cos(angle), Math.sin(angle)], rel = sub(black, white);
  const along = dot(rel, d), lateral = rel[0] * d[1] - rel[1] * d[0];
  const disc = 4 * R * R - lateral * lateral;
  if (along <= 0 || disc < 0) return null;
  const s = along - Math.sqrt(disc), point = [white[0] + d[0] * s, white[1] + d[1] * s];
  return {distance: s, point, normalAngle: Math.atan2(black[1] - point[1], black[0] - point[0])};
}

// Side spin pushes the cue ball away from the side the tip strikes (squirt).
// `side` is the tip offset as a fraction of the radius, positive to the right;
// the result is in radians, positive to the left.
export function squirtAngle(side) {
  const s = Math.max(-.95, Math.min(.95, side)), c = 1 - s * s;
  return Math.atan(2.5 * s * Math.sqrt(c) / (1 + MASS_RATIO + 2.5 * c));
}

export function simulateShot(layout, options) {
  const {R, segments, pockets} = layout;
  const {white, black, angle, aimAngle = angle, speed, objectAngle, outcome, spin = {x: 0, y: 0}} = options;
  // The tip's offset sets the spin: side spin about the vertical axis, top or
  // back spin about the horizontal axis to the shooter's left.
  const k = 5 * speed / (2 * R), left = [-Math.sin(aimAngle), Math.cos(aimAngle)];
  const balls = [
    {id: 'white', p: [...white], v: [Math.cos(angle) * speed, Math.sin(angle) * speed], w: [k * spin.y * left[0], k * spin.y * left[1], k * spin.x], h: R, state: 'table', trail: [[...white, 0]]},
    {id: 'black', p: [...black], v: [0, 0], w: [0, 0, 0], h: R, state: 'table', trail: [[...black, 0]]}
  ];
  const [wb, bb] = balls;
  const frames = [], events = {};
  let t = 0, nextRecord = 0, contacted = false, closest = Infinity;
  const record = () => frames.push({t, w: [wb.p[0], wb.p[1], wb.h, wb.state !== 'gone'], b: [bb.p[0], bb.p[1], bb.h, bb.state !== 'gone']});
  const mark = (name, value = t) => { if (events[name] === undefined) events[name] = value; };

  // Friction at the cloth: slide until the contact point stops slipping, then roll.
  const cloth = ball => {
    const [vx, vy] = ball.v, [wx, wy] = ball.w;
    const ux = vx - R * wy, uy = vy + R * wx, slip = Math.hypot(ux, uy);
    if (slip > 1e-4) {
      const a = MU_SLIDE * GRAVITY * DT, ex = ux / slip, ey = uy / slip;
      // Slip shrinks at 7/2 of the linear deceleration; stop exactly at rolling.
      if (3.5 * a >= slip) {
        const f = slip / 3.5;
        ball.v = [vx - ex * f, vy - ey * f];
        ball.w[0] -= 2.5 / R * ey * f; ball.w[1] += 2.5 / R * ex * f;
      } else {
        ball.v = [vx - ex * a, vy - ey * a];
        ball.w[0] -= 2.5 / R * ey * a; ball.w[1] += 2.5 / R * ex * a;
      }
    } else {
      const speedNow = len(ball.v), next = Math.max(0, speedNow - MU_ROLL * GRAVITY * DT);
      ball.v = speedNow > 0 ? [vx * next / speedNow, vy * next / speedNow] : [0, 0];
      ball.w[0] = -ball.v[1] / R; ball.w[1] = ball.v[0] / R;
    }
    const decay = SIDE_SPIN_DECAY * DT;
    ball.w[2] = Math.abs(ball.w[2]) <= decay ? 0 : ball.w[2] - Math.sign(ball.w[2]) * decay;
  };

  const bounceSegment = (ball, [a, c]) => {
    const ab = sub(c, a), lengthSq = dot(ab, ab);
    const u = Math.max(0, Math.min(1, dot(sub(ball.p, a), ab) / lengthSq));
    const q = [a[0] + ab[0] * u, a[1] + ab[1] * u], d = sub(ball.p, q), dist = len(d);
    if (dist >= R || dist < 1e-12) return false;
    const n = [d[0] / dist, d[1] / dist], vn = dot(ball.v, n);
    ball.p = [q[0] + n[0] * R, q[1] + n[1] * R];
    if (vn < 0) {
      // Side spin grips the cushion and adds speed along it (running english).
      const tangentDir = [-n[1], n[0]];
      const tangent = [ball.v[0] - n[0] * vn, ball.v[1] - n[1] * vn];
      const english = CUSHION_ENGLISH * R * ball.w[2];
      ball.v = [tangent[0] * CUSHION_KEEP - n[0] * vn * CUSHION_E + tangentDir[0] * english, tangent[1] * CUSHION_KEEP - n[1] * vn * CUSHION_E + tangentDir[1] * english];
      ball.w[2] *= .55;
    }
    return true;
  };

  const capture = ball => {
    for (const pocket of pockets) {
      const rel = sub(ball.p, [pocket.x, pocket.y]), s = dot(rel, pocket.inward);
      const lateral = dot(rel, [-pocket.inward[1], pocket.inward[0]]);
      if (s >= pocket.mouthDistance - .001 || Math.abs(lateral) > layout.mouth / 2) continue;
      const allowed = ball.id === 'white' || outcome === 'pocketed';
      if (!allowed) {
        // A missed object ball rattles out of the mouth instead of dropping.
        const vn = dot(ball.v, pocket.inward), back = pocket.mouthDistance - .001 - s;
        ball.p = [ball.p[0] + pocket.inward[0] * back, ball.p[1] + pocket.inward[1] * back];
        if (vn < 0) ball.v = [ball.v[0] - (1 + CUSHION_E) * vn * pocket.inward[0], ball.v[1] - (1 + CUSHION_E) * vn * pocket.inward[1]];
        mark(ball.id + 'Rail');
        return;
      }
      ball.state = 'falling'; ball.fallT = 0; ball.fallFrom = [...ball.p]; ball.hole = [pocket.hole.x, pocket.hole.y];
      mark(ball.id + 'Pocket'); mark(ball.id + 'PocketName', pocket.name);
      return;
    }
  };

  record();
  while (t < 7) {
    t += DT;
    for (const ball of balls) {
      if (ball.state === 'table') {
        cloth(ball);
        if (len(ball.v) > 0) {
          ball.p = [ball.p[0] + ball.v[0] * DT, ball.p[1] + ball.v[1] * DT];
          for (const segment of segments) if (bounceSegment(ball, segment)) mark(ball.id + 'Rail');
          capture(ball);
          const last = ball.trail[ball.trail.length - 1];
          if (Math.hypot(ball.p[0] - last[0], ball.p[1] - last[1]) > .012) ball.trail.push([...ball.p, t]);
        }
      } else if (ball.state === 'falling') {
        ball.fallT += DT;
        const f = Math.min(1, ball.fallT / .16), ease = 1 - (1 - f) * (1 - f);
        ball.p = [ball.fallFrom[0] + (ball.hole[0] - ball.fallFrom[0]) * ease * .7, ball.fallFrom[1] + (ball.hole[1] - ball.fallFrom[1]) * ease * .7];
        ball.h = R - Math.min(DROP, .5 * GRAVITY * Math.max(0, ball.fallT - .03) ** 2);
        if (ball.h <= R - DROP + 1e-6) { ball.state = 'gone'; mark(ball.id + 'Gone'); ball.trail.push([...ball.p, t]); }
      }
    }
    if (wb.state === 'table' && bb.state === 'table') {
      const gap = sub(bb.p, wb.p), dist = len(gap);
      if (!contacted && dist < closest) { closest = dist; events.pass = t; }
      if (dist < 2 * R) {
        let n = [gap[0] / dist, gap[1] / dist];
        if (!contacted && objectAngle !== null && objectAngle !== undefined) {
          // Rewind the cue ball to the exact touching point on its path.
          const v = wb.v, vv = dot(v, v);
          if (vv > 0) {
            const rel = sub(wb.p, bb.p), bq = dot(rel, v), cq = dot(rel, rel) - 4 * R * R, disc = bq * bq - vv * cq;
            const tau = disc > 0 ? (bq + Math.sqrt(disc)) / vv : 0;
            wb.p = [wb.p[0] - v[0] * tau, wb.p[1] - v[1] * tau];
          }
          n = [Math.cos(objectAngle), Math.sin(objectAngle)];
          mark('contact'); events.contactPoint = [...wb.p];
        } else {
          const push = (2 * R - dist) / 2;
          wb.p = [wb.p[0] - n[0] * push, wb.p[1] - n[1] * push];
          bb.p = [bb.p[0] + n[0] * push, bb.p[1] + n[1] * push];
          mark('contact');
        }
        // Smooth balls exchange only the normal momentum; spin stays with
        // each ball and then bends its path as the cloth takes hold.
        const closing = dot(sub(wb.v, bb.v), n);
        if (closing > 0) {
          const j = (1 + BALL_E) / 2 * closing;
          wb.v = [wb.v[0] - n[0] * j, wb.v[1] - n[1] * j];
          bb.v = [bb.v[0] + n[0] * j, bb.v[1] + n[1] * j];
        }
        contacted = true;
      }
    }
    if (t >= nextRecord) { record(); nextRecord += RECORD; }
    const moving = balls.some(ball => ball.state === 'falling' || (ball.state === 'table' && len(ball.v) > 1e-4));
    if (!moving) break;
  }
  record();
  const stop = t;
  // End the playback once the decisive moment has settled.
  let key;
  if (outcome === 'pocketed') key = (events.blackGone ?? stop) + .7;
  else if (outcome === 'missed') key = (events.blackRail ?? events.contact ?? stop) + 1.1;
  else key = Math.max(events.pass ?? 0, events.whiteRail ?? 0) + .45;
  let end = Math.min(stop, Math.max(key, outcome === 'clean-miss' ? 0 : (events.contact ?? 0) + .9), 4.6);
  // A clean miss ends before any later rebound reaches the object ball.
  if (outcome === 'clean-miss' && events.contact !== undefined) end = Math.min(end, events.contact - .03);
  const cut = trail => trail.filter(point => point[2] <= end);
  return {frames, events, end, stop, trails: {white: cut(wb.trail), black: cut(bb.trail)}};
}

export function sampleFrames(frames, time) {
  if (time <= frames[0].t) return frames[0];
  let lo = 0, hi = frames.length - 1;
  if (time >= frames[hi].t) return frames[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (frames[mid].t <= time) lo = mid; else hi = mid; }
  const a = frames[lo], c = frames[hi], f = (time - a.t) / (c.t - a.t);
  const mix = (x, y) => [x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f, f < .5 ? x[3] : y[3]];
  return {t: time, w: mix(a.w, c.w), b: mix(a.b, c.b)};
}
