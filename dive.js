/* A tiny playable dive. Film the Still Lifes. Some of them move when you look away. */
(() => {
const $ = s => document.querySelector(s);
const box = $('#play'), cv = $('#bk'), cx = cv.getContext('2d', { alpha: false });
const W = 400, H = 225, N = 25, PROJ = 303, FOV = 0.66, GOAL = 3000;
cv.width = W; cv.height = H;
const img = cx.createImageData(W, H), px = new Uint32Array(img.data.buffer), zb = new Float32Array(W);
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---- textures: flat colour plus pen hatching, like the game ---- */
const T = 128;
const tex = f => { const o = new Uint8Array(T * T * 3); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = f(x, y), i = (y * T + x) * 3; o[i] = clamp(c[0], 0, 255); o[i + 1] = clamp(c[1], 0, 255); o[i + 2] = clamp(c[2], 0, 255); } return o; };
const hatch = new Float32Array(T * T).fill(1);
for (let n = 0; n < 620; n++) {
  const v = Math.random() < .5, a = Math.random() * T, s = Math.random() * T | 0, len = rnd(14, 90), d = rnd(.55, .92), k = rnd(-.09, .09);
  for (let i = 0; i < len; i++) { const p = (s + i) & 127, q = (a + i * k) & 127; hatch[v ? p * T + q : q * T + p] *= d; }
}
const h = (x, y) => .45 + .55 * hatch[(y & 127) * T + (x & 127)];
const wall = tex((x, y) => { const s = (y % 64 < 2 || (x + (y > 63 ? 32 : 0)) % 64 < 2 ? .45 : 1) * h(x, y), b = y > 116 ? .5 : 1; return [168 * s * b, 164 * s * b, 172 * s * b]; });
const carpet = tex((x, y) => { const s = h(x, y) * rnd(.8, 1.05); return [112 * s, 106 * s, 108 * s]; });
const ceil = tex((x, y) => { const s = (x % 64 < 2 || y % 64 < 2 ? .4 : 1) * h(x + 40, y); return [92 * s, 90 * s, 100 * s]; });

/* ---- sprites ---- */
const SW = 96, SH = 160;
const sprite = draw => { const c = document.createElement('canvas'); c.width = SW; c.height = SH; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = g.lineJoin = 'round'; draw(g); return g.getImageData(0, 0, SW, SH).data; };
const diver = (skin, dark, glass, face, bent) => sprite(g => {
  g.strokeStyle = '#140d04'; g.fillStyle = skin; const o = (p, w) => { g.lineWidth = w || 4; g.fill(p); g.stroke(p); };
  const limb = (d, w) => { const p = new Path2D(d); g.lineWidth = w + 6; g.strokeStyle = '#140d04'; g.stroke(p); g.lineWidth = w; g.strokeStyle = skin; g.stroke(p); g.strokeStyle = '#140d04'; };
  limb('M38 104L35 152', 13); limb('M58 104L61 152', 13);
  limb(bent ? 'M30 66C8 60 12 34 6 20' : 'M30 66C12 80 14 104 10 126', 11); limb(bent ? 'M66 66C88 60 84 34 90 20' : 'M66 66C84 80 82 104 86 126', 11);
  o(new Path2D('M27 62Q48 48 69 62L66 112H30z')); g.fillStyle = dark; g.fillRect(30, 98, 36, 8);
  g.fillStyle = skin; o(new Path2D('M48 6C74 6 78 26 76 40C74 58 62 62 48 62C34 62 22 58 20 40C18 26 22 6 48 6z'));
  g.fillStyle = glass; const v = new Path2D(); v.arc(48, 36, 20, 0, 7); o(v, 3);
  g.strokeStyle = face; g.lineWidth = 3.4;
  if (bent) { g.fillStyle = face; g.beginPath(); g.moveTo(34, 38); g.quadraticCurveTo(48, 60, 62, 38); g.closePath(); g.fill(); g.stroke(new Path2D('M40 26v5M56 26v5')); }
  else g.stroke(new Path2D('M41 28v7M55 28v7M41 45h14'));
});
const S = {
  still: diver('#b9973f', '#7d6426', '#0d0a05', '#f6ecc9', false),
  awake: diver('#a5863a', '#6d5722', '#ff2a18', '#160302', true),
  limp: diver('#6f5b2b', '#4b3d1b', '#0c0b09', '#0c0b09', false),
  bell: sprite(g => {
    g.strokeStyle = '#140d04'; g.lineWidth = 5; g.fillStyle = '#e4a52a'; let p = new Path2D('M10 142V70C10 24 86 24 86 70V142z'); g.fill(p); g.stroke(p);
    g.fillStyle = '#ffeebc'; p = new Path2D(); p.arc(48, 82, 20, 0, 7); g.fill(p); g.stroke(p); g.fillStyle = '#b3241b'; g.fillRect(8, 128, 80, 14); g.strokeRect(8, 128, 80, 14); g.stroke(new Path2D('M48 34V2M20 142l-6 14M76 142l6 14'));
  }),
};

/* ---- world ---- */
let map, light, me, them, bell, flow, views, mode = 'idle', struggle, deadline, wobble = 0, flash = 0, said = '', saidT = 0, pitch = 0, record = 0, prev = 0, look = { x: 0, y: 0 }, stick = null, turn = null;
const solid = (x, y) => map[(y | 0) * N + (x | 0)];
const build = () => {
  map = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) map[i] = map[(N - 1) * N + i] = map[i * N] = map[i * N + N - 1] = 1;
  for (let n = 0; n < 44; n++) {
    let x = 2 + 2 * (Math.random() * 11 | 0), y = 2 + 2 * (Math.random() * 11 | 0); const v = Math.random() < .5, l = 2 + Math.random() * 5 | 0;
    for (let i = 0; i < l && x < N - 1 && y < N - 1; i++) { map[y * N + x] = 1; v ? y++ : x++; }
  }
  const mid = 12 * N + 13; for (const o of [0, 1, -1, N, -N]) map[mid + o] = 0;
  const seen = new Uint8Array(N * N), q = [mid]; seen[mid] = 1;
  while (q.length) { const c = q.pop(); for (const o of [1, -1, N, -N]) if (!map[c + o] && !seen[c + o]) { seen[c + o] = 1; q.push(c + o); } }
  for (let i = 0; i < N * N; i++) if (!seen[i]) map[i] = 1;
  light = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = .2; for (let b = 1; b < N; b += 4) for (let a = 2; a < N; a += 4) { if (map[b * N + a]) continue; const d = (a - x) ** 2 + (b - y) ** 2; if (d < 40) s += .85 / (1 + d * .55); } light[y * N + x] = Math.min(1.15, s); }
};
const lamp = (x, y) => (x & 3) === 2 && (y & 3) === 1;
const lit = (x, y) => { x = clamp(x - .5, 0, N - 1.01); y = clamp(y - .5, 0, N - 1.01); const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * N + i; return (light[k] * (1 - u) + light[k + 1] * u) * (1 - v) + (light[k + N] * (1 - u) + light[k + N + 1] * u) * v; };
const free = far => { for (let t = 0; t < 900; t++) { const x = 1 + Math.random() * (N - 2) | 0, y = 1 + Math.random() * (N - 2) | 0; if (!map[y * N + x] && Math.hypot(x - me.x, y - me.y) > far && !them.some(o => Math.hypot(o.x - x, o.y - y) < 3)) return { x: x + .5, y: y + .5 }; } return { x: 13.5, y: 12.5 }; };
const paths = () => {
  flow = new Int16Array(N * N).fill(999); const s = (me.y | 0) * N + (me.x | 0), q = [s]; flow[s] = 0;
  for (let i = 0; i < q.length; i++) for (const o of [1, -1, N, -N]) { const c = q[i] + o; if (!map[c] && flow[c] === 999) { flow[c] = flow[q[i]] + 1; q.push(c); } }
};
const clear = (x, y) => { const d = Math.hypot(x - me.x, y - me.y), n = d * 9 | 0; for (let i = 1; i < n; i++) if (solid(me.x + (x - me.x) * i / n, me.y + (y - me.y) * i / n)) return false; return true; };
const angle = o => { const a = Math.atan2(o.y - me.y, o.x - me.x) - me.a; return Math.atan2(Math.sin(a), Math.cos(a)); };
const go = (o, dx, dy, r) => { if (!solid(o.x + dx + Math.sign(dx) * r, o.y - r) && !solid(o.x + dx + Math.sign(dx) * r, o.y + r)) o.x += dx; if (!solid(o.x - r, o.y + dy + Math.sign(dy) * r) && !solid(o.x + r, o.y + dy + Math.sign(dy) * r)) o.y += dy; };

/* ---- sound: a hum that gets worse when something is close ---- */
let ac, hum, dread, muted = false;
const sound = () => {
  if (ac) { ac.resume(); return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A();
  const o = (f, type, v) => { const s = ac.createOscillator(), g = ac.createGain(); s.type = type; s.frequency.value = f; g.gain.value = v; s.connect(g).connect(ac.destination); s.start(); return g; };
  hum = [o(120, 'sawtooth', 0), o(121.3, 'triangle', 0)]; dread = o(46, 'triangle', 0);
};
const tone = (f, to, t, v, type) => { if (!ac || muted) return; const s = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime; s.type = type || 'square'; s.frequency.setValueAtTime(f, n); s.frequency.exponentialRampToValueAtTime(to, n + t); g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + t); s.connect(g).connect(ac.destination); s.start(); s.stop(n + t); };
const volume = (a, b) => { if (!ac) return; const n = ac.currentTime; hum[0].gain.setTargetAtTime(muted ? 0 : a * .012, n, .2); hum[1].gain.setTargetAtTime(muted ? 0 : a * .03, n, .2); dread.gain.setTargetAtTime(muted ? 0 : b, n, .25); };

/* ---- HUD ---- */
const ui = { v: $('#bkv'), task: $('#bkt'), msg: $('#bkm'), card: $('#bkc'), title: $('#bkh'), text: $('#bkp'), go: $('#bkgo'), bar: $('#bkb'), fill: $('#bkf') };
const shout = (t, s) => { said = t; saidT = s; ui.msg.textContent = t; };
const card = (t, p, b) => { ui.title.textContent = t; ui.text.textContent = p; ui.go.textContent = b; ui.card.hidden = false; box.classList.remove('on'); };
const end = (t, p, b) => { mode = 'idle'; volume(0, 0); ui.bar.hidden = true; if (document.pointerLockElement) document.exitPointerLock(); card(t, p, b); };

const start = () => {
  me = { x: 13.5, y: 12.5, a: rnd(0, 6.28) }; them = []; bell = null; views = 0; pitch = 0; struggle = null; build();
  let best = 0; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; let d = 0; while (d < 14 && !solid(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d)) d += .25; if (d > best) { best = d; me.a = a; } }
  const all = document.body.classList.contains('chaos');
  for (let i = 0; i < (all ? 9 : 7); i++) { const p = i ? free(5) : { x: me.x + Math.cos(me.a) * Math.min(3.4, best - .8), y: me.y + Math.sin(me.a) * Math.min(3.4, best - .8) }; them.push({ ...p, wild: i > 0 && (all || i % 2 === 1), left: 900, stun: i ? 7 : 0 }); }
  paths(); mode = 'play'; box.classList.add('on'); ui.card.hidden = true; ui.task.textContent = 'FILM THE STILL LIFES';
  shout('Point the camera at it', 3.5); sound(); prev = performance.now(); requestAnimationFrame(frame);
  if (!matchMedia('(hover: none)').matches) try { const r = cv.requestPointerLock(); r && r.catch && r.catch(() => {}); } catch {}
  cv.focus({ preventScroll: true });
};

/* ---- input ---- */
const keys = {};
const map2 = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', ShiftLeft: 'run', ShiftRight: 'run' };
const mash = () => { if (mode === 'grab') { struggle += 1 / 11; flash = .25; tone(190, 90, .07, .12); } };
addEventListener('keydown', e => {
  if (mode === 'idle') return;
  if (e.code === 'Escape') { end('Paused', 'You walked away. It is still in there.', 'Go back in'); return; }
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) mash(); return; }
  if (map2[e.code]) { keys[map2[e.code]] = 1; e.preventDefault(); }
});
addEventListener('keyup', e => { if (map2[e.code]) keys[map2[e.code]] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && locked && mode !== 'idle') end('Paused', 'You walked away. It is still in there.', 'Go back in'); locked = !!document.pointerLockElement; });
let locked = false;
addEventListener('mousemove', e => { if (locked && mode === 'play') { look.x += e.movementX; look.y += e.movementY; } });
cv.addEventListener('pointerdown', e => {
  if (mode === 'grab') { mash(); return; }
  if (mode !== 'play' || locked) return;
  const r = cv.getBoundingClientRect(); try { cv.setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'touch' && e.clientX < r.left + r.width * .45) stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; else turn = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
cv.addEventListener('pointermove', e => {
  if (stick && e.pointerId === stick.id) { stick.dx = clamp((e.clientX - stick.x) / 45, -1, 1); stick.dy = clamp((e.clientY - stick.y) / 45, -1, 1); }
  if (turn && e.pointerId === turn.id) { look.x += (e.clientX - turn.x) * 2.2; look.y += (e.clientY - turn.y) * 2; turn.x = e.clientX; turn.y = e.clientY; }
});
const lift = e => { if (stick && e.pointerId === stick.id) stick = null; if (turn && e.pointerId === turn.id) turn = null; };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
ui.go.addEventListener('click', start);

/* ---- rules ---- */
let pathT = 0, filming = false, nearest = 99;
const step = dt => {
  if (mode === 'grab') {
    struggle = Math.max(0, struggle - dt * .15); ui.fill.style.width = struggle * 100 + '%'; deadline -= dt; wobble = 1;
    const g = them.grab, want = Math.atan2(g.y - me.y, g.x - me.x) - me.a; me.a += Math.atan2(Math.sin(want), Math.cos(want)) * Math.min(1, dt * 9); pitch += (18 - pitch) * dt * 6;
    if (struggle >= 1) { mode = 'play'; ui.bar.hidden = true; g.stun = 7; g.limp = 1; for (let i = 0; i < 22; i++) go(g, (g.x - me.x) * .14, (g.y - me.y) * .14, .25); views += 400; shout('It went limp. RUN. +400 views', 3); tone(700, 60, .5, .16, 'sawtooth'); them.forEach(o => { if (o !== g) o.stun = Math.max(o.stun, 2); }); }
    else if (deadline <= 0) { record = Math.max(record, views | 0); end('Signal lost', `The tape cuts out at ${views | 0} views. Someone who looks just like you walked out.`, 'Try again'); }
    return;
  }
  me.a += look.x * .0026 + ((keys.tr || 0) - (keys.tl || 0)) * dt * 2.4; pitch = clamp(pitch - look.y * .28, -60, 60); look.x = look.y = 0;
  let f = (keys.f || 0) - (keys.b || 0), s = (keys.r || 0) - (keys.l || 0); if (stick) { f -= stick.dy; s += stick.dx; }
  const l = Math.max(1, Math.hypot(f, s)), v = (keys.run ? 3.5 : 2.5) * dt / l, c = Math.cos(me.a), n = Math.sin(me.a);
  go(me, (c * f - n * s) * v, (n * f + c * s) * v, .2); if (f || s) wobble += dt * (keys.run ? 13 : 9);
  if ((pathT -= dt) < 0) { pathT = .25; paths(); }
  filming = false; nearest = 99;
  for (const o of them) {
    const d = Math.hypot(o.x - me.x, o.y - me.y), a = Math.abs(angle(o)), sees = clear(o.x, o.y), inview = a < .66 && sees;
    o.stun = Math.max(0, o.stun - dt); o.d = d;
    if (a < .2 + .25 / d && d < 7.5 && sees && o.left > 0) { const g = Math.min(o.left, (o.wild ? 330 : 210) * (1.25 - d / 9) * dt); o.left -= g; views += g; filming = true; if (o.left <= 0) shout(o.wild ? 'That one is awake. Do not look away' : 'Chat is bored of this one', 2.6); }
    if (!o.wild || o.stun) continue;
    nearest = Math.min(nearest, d);
    if (!inview && d > .5) {
      const k = (o.y | 0) * N + (o.x | 0); let tx = me.x, ty = me.y;
      if (!sees || d > 6) { let b = flow[k], t = k; for (const q of [1, -1, N, -N]) if (flow[k + q] < b) { b = flow[k + q]; t = k + q; } tx = t % N + .5; ty = (t / N | 0) + .5; }
      const e = Math.hypot(tx - o.x, ty - o.y) || 1, sp = Math.min(e, (d > 9 ? 2.2 : 2.4) * dt); o.x += (tx - o.x) / e * sp; o.y += (ty - o.y) / e * sp;
    }
    if (d < .75) { mode = 'grab'; them.grab = o; struggle = .05; deadline = 5.5; ui.bar.hidden = false; tone(90, 900, .45, .2, 'sawtooth'); flash = 1; return; }
  }
  if (views >= GOAL && !bell) { bell = free(8); ui.task.textContent = 'GET BACK TO THE DIVING BELL'; shout('Enough views. The bell is waiting', 3.5); tone(520, 780, .6, .12, 'triangle'); }
  if (bell && Math.hypot(bell.x - me.x, bell.y - me.y) < .9) { record = Math.max(record, views | 0); end('You made it out', `${views | 0} views, and all of you came back. Count the crew again to be sure.`, 'Dive again'); }
  volume(1, nearest < 9 ? (9 - nearest) / 9 * .16 : 0);
};

/* ---- drawing ---- */
const paint = now => {
  const c = Math.cos(me.a), s = Math.sin(me.a), pxx = -s * FOV, pyy = c * FOV, hor = H / 2 + pitch + Math.sin(wobble) * 2 | 0;
  const flick = Math.sin(now / 90) * Math.sin(now / 37) > .93 ? .72 : 1, red = mode === 'grab' ? .45 : 0;
  const put = (i, r, g, b, k, x, y) => { const dx = (x - W / 2) / W, dy = (y - H / 2) / W, vg = 1.12 - (dx * dx + dy * dy) * 1.7; k *= vg; r *= k; g *= k * (1 - red); b *= k * (1 - red); px[i] = 0xff000000 | (b > 255 ? 255 : b) << 16 | (g > 255 ? 255 : g) << 8 | (r > 255 ? 255 : r); };
  for (let x = 0; x < W; x++) {
    const u = 2 * x / W - 1, rx = c + pxx * u, ry = s + pyy * u; let mx = me.x | 0, my = me.y | 0;
    const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry), sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1; let ax = (rx < 0 ? me.x - mx : mx + 1 - me.x) * ddx, ay = (ry < 0 ? me.y - my : my + 1 - me.y) * ddy, side = 0;
    for (let i = 0; i < 70; i++) { if (ax < ay) { ax += ddx; mx += sx; side = 0; } else { ay += ddy; my += sy; side = 1; } if (map[my * N + mx]) break; }
    const d = Math.max(.05, side ? ay - ddy : ax - ddx); zb[x] = d;
    const hx = me.x + rx * d, hy = me.y + ry * d, tu = ((side ? hx : hy) % 1) * T | 0, hgt = PROJ / d, top = hor - hgt / 2, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H, Math.ceil(hor + hgt / 2));
    const lw = lit(side ? hx : hx - sx * .5, side ? hy - sy * .5 : hy) * (side ? .78 : 1) / (1 + d * d * .014) * flick + .22 / (1 + d * .6);
    for (let y = y0; y < y1; y++) { const t = (((y - top) / hgt * T & 127) * T + tu) * 3; put(y * W + x, wall[t], wall[t + 1], wall[t + 2], lw, x, y); }
    for (let y = 0; y < y0; y++) { const r = .5 * PROJ / (hor - y + .001), fx = me.x + rx * r, fy = me.y + ry * r, ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy; if (lamp(ix, iy) && a > .15 && a < .85 && b > .32 && b < .68) { px[y * W + x] = flick < 1 ? 0xff7fb9c8 : 0xffd9ffff; continue; } const t = ((b * T | 0) * T + (a * T | 0)) * 3; put(y * W + x, ceil[t], ceil[t + 1], ceil[t + 2], lit(fx, fy) * .85 / (1 + r * r * .014) * flick, x, y); }
    for (let y = y1; y < H; y++) { const r = .5 * PROJ / (y - hor + .001), fx = me.x + rx * r, fy = me.y + ry * r, t = (((fy % 1) * T | 0) * T + ((fx % 1) * T | 0)) * 3; put(y * W + x, carpet[t], carpet[t + 1], carpet[t + 2], lit(fx, fy) / (1 + r * r * .014) * flick + .1 / (1 + r), x, y); }
  }
  const list = them.map(o => ({ x: o.x, y: o.y, h: .84, t: o.limp && o.stun ? S.limp : o === them.grab && mode === 'grab' || o.wild && !o.stun && o.d < 2.6 ? S.awake : S.still, low: o.limp && o.stun > 0 })); if (bell) list.push({ x: bell.x, y: bell.y, h: .95, t: S.bell });
  const inv = 1 / (pxx * s - c * pyy);
  list.forEach(o => { const dx = o.x - me.x, dy = o.y - me.y; o.tx = inv * (s * dx - c * dy); o.ty = inv * (-pyy * dx + pxx * dy); });
  list.sort((a, b) => b.ty - a.ty);
  for (const o of list) {
    if (o.ty < .25) continue;
    const X = W / 2 * (1 + o.tx / o.ty), base = PROJ / o.ty, sh = base * o.h * (o.low ? .38 : 1), sw = base * o.h * SW / SH * (o.low ? 1.9 : 1), bot = hor + base / 2, top = bot - sh, k = lit(o.x, o.y) / (1 + o.ty * o.ty * .014) * flick + .3 / (1 + o.ty * .5);
    for (let x = Math.max(0, X - sw / 2 | 0); x < Math.min(W, X + sw / 2); x++) {
      if (o.ty >= zb[x]) continue; const u = clamp((x - X + sw / 2) / sw * SW | 0, 0, SW - 1);
      for (let y = Math.max(0, Math.ceil(top)); y < Math.min(H, bot); y++) { const q = clamp((y - top) / sh * SH | 0, 0, SH - 1), i = (q * SW + u) * 4; if (o.t[i + 3] < 128) continue; const hot = o.t[i] > 240 && o.t[i + 1] < 60; put(y * W + x, o.t[i], o.t[i + 1], o.t[i + 2], hot ? 1.25 : k * h(u, q), x, y); }
    }
  }
  if (flash > 0) { flash -= .04; const n = flash * W * H * .2 | 0; for (let i = 0; i < n; i++) px[Math.random() * W * H | 0] = 0xff000000 | Math.random() * 0xffffff; }
  cx.putImageData(img, 0, 0);
};
const frame = now => {
  if (mode === 'idle') return;
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; step(dt); if (mode === 'idle') return;
  paint(now); ui.v.textContent = (views | 0).toLocaleString('en') + ' / 3,000 VIEWS'; box.classList.toggle('film', filming && mode === 'play');
  if (saidT > 0 && (saidT -= dt) <= 0) ui.msg.textContent = '';
  if (bell && saidT <= 0) { const a = angle(bell); ui.msg.textContent = (a > .5 ? 'Bell: to your right' : a < -.5 ? 'Bell: to your left' : 'Bell: ahead') + ', ' + Math.round(Math.hypot(bell.x - me.x, bell.y - me.y) * 3) + ' m'; }
  requestAnimationFrame(frame);
};
new IntersectionObserver(e => { if (!e[0].isIntersecting && mode !== 'idle') end('Paused', 'You walked away. It is still in there.', 'Go back in'); }, { threshold: .15 }).observe(box);

/* a still behind the start card */
me = { x: 13.5, y: 12.5, a: .4 }; them = []; build(); 
let far = 0; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; let d = 0; while (d < 14 && !solid(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d)) d += .25; if (d > far) { far = d; me.a = a; } }
them = [{ x: me.x + Math.cos(me.a + .22) * Math.min(3, far - 1), y: me.y + Math.sin(me.a + .22) * Math.min(3, far - 1), stun: 0, d: 9 }]; paint(0);
})();
