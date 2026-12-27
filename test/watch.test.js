// Unit test of the card watch (extracted from index.html): the fine fingerprint of the live picture and the decision
// taken three times a second while a role card is locked — is the picture at rest, is it one the quick look has
// already judged, and if not: look NOW. The author, Dec 26: "It still recognizes different roles during the 'switch
// period' very slow; make that way way way way 1000% better". What is fixed here:
//   the fingerprint (cell means; a change of exposure is no change; another card of the SAME layout is one);
//   a known picture at rest never costs a look — with sensor noise, with the exposure drifting, with a video tile
//   moving in a corner; a new picture is looked at within a second of coming to rest, also when only its text
//   differs; "nothing to read" is looked at again twice; looks are spaced, back off and are metered;
//   what the watch tells the ten-second tick (known / moving / new / off);
//   and the two checks that go with it: the same card read twice (sameCard), a remembered briefing that must be
//   this card's (briefFits).
// Run: node test/watch.test.js
const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const pick = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); if (a < 0 || b < 0) throw new Error('could not locate ' + from); return html.slice(a, b); };
const code = pick('  const CW_MS = 300;', '  // ----- the card watch, on the page -----');
const W = new Function(code + '; return { CW_MS, CW_W, CW_K, CW_T, CW_B, CW_GAP_MIN, CW_GAP_EVENT, CW_GAPS, CW_BUCKET, CW_REFILL, CW_RESERVE, CW_RELOOK, CW_MOVING_MAX, CW_FAST_MS, fineFit, fineDiff, cardWatchNew, cardWatchStep, cardWatchSaw, cardWatchSays, cardWatchNext, cardWatchForget, lookKind };')();
const { CW_MS, CW_W, fineDiff, cardWatchNew, cardWatchStep, cardWatchSaw, cardWatchSays, cardWatchNext, cardWatchForget, lookKind } = W;
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };

// ---- a camera of our own: pages of "print" drawn at the fingerprint's working size, seen through a lens ----
const TK = 4, GW = CW_W, GH = 54, PW = GW * TK, PH = GH * TK;   // 96 × 54 cells from a 384 × 216 picture
// the fingerprint as the page makes it (fineSig): each cell the mean of its own pixels, the grid's width riding along
function fineCells(d, Wd, Hd, k) {
  const out = new Float32Array(Wd * Hd), row = Wd * k * 4, q = 1 / (k * k * 10);
  for (let y = 0; y < Hd; y++) for (let x = 0; x < Wd; x++) {
    let s = 0;
    for (let j = 0; j < k; j++) { let p = (y * k + j) * row + x * k * 4; for (let i = 0; i < k; i++, p += 4) s += d[p] * 3 + d[p + 1] * 6 + d[p + 2]; }
    out[y * Wd + x] = s * q;
  }
  out.w = Wd;
  return out;
}
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const reseed = (s) => { seed = s >>> 0; };
// a page: a layout (where the heading and the lines of print sit — the template) and its text (how far each line
// runs, where its words end, what the heading says). Two cards of one template differ in the text alone. Print at
// this size is a grey band with gaps between the words, as a camera sees it.
function page(layout, text, heading) {
  const lum = new Float32Array(PW * PH).fill(236);
  reseed(layout * 7919 + 11);
  const lines = []; let y = 24;
  while (y < PH - 14) { lines.push(y); y += 9 + (rnd() < 0.18 ? 9 : 0); }   // lines of print, a paragraph gap now and then
  const band = (x0, x1, y0, h, level, spread) => {
    let x = x0;
    while (x < x1) { const len = 3 + Math.floor(rnd() * 8), v = level + rnd() * spread; for (let xx = x; xx < Math.min(x1, x + len); xx++) for (let yy = y0; yy < y0 + h; yy++) lum[yy * PW + xx] = v; x += len + 1 + Math.floor(rnd() * 2); }
  };
  reseed((heading === undefined ? text : heading) * 15485863 + 3);
  band(24, 24 + 50 + Math.floor(rnd() * 80), 8, 7, 70, 30);                        // the heading: PATIENT / DOCTOR …
  reseed(text * 104729 + layout * 31 + 5);
  for (const ly of lines) band(24, 24 + Math.floor((0.45 + rnd() * 0.5) * (PW - 48)), ly, 4, 160, 14);   // ragged right
  return lum;
}
// a desk: no print, a soft gradient
function desk() { const lum = new Float32Array(PW * PH); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) lum[y * PW + x] = 96 + 30 * Math.sin(x / 61) + 18 * Math.cos(y / 37); return lum; }
// the picture as the camera gives it: shifted by (dx, dy) pixels, the exposure changed, sensor noise added, a tile of video in a corner
function shot(lum, o) {
  o = o || {};
  const dx = o.dx || 0, dy = o.dy || 0, gain = o.gain || 1, off = o.off || 0, noise = o.noise || 0;
  const d = new Uint8ClampedArray(PW * PH * 4);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const sx = Math.min(PW - 1.001, Math.max(0, x + dx)), sy = Math.min(PH - 1.001, Math.max(0, y + dy));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    let v = (lum[y0 * PW + x0] * (1 - fx) + lum[y0 * PW + x0 + 1] * fx) * (1 - fy) + (lum[(y0 + 1) * PW + x0] * (1 - fx) + lum[(y0 + 1) * PW + x0 + 1] * fx) * fy;
    v = (v - 128) * gain + 128 + off;
    if (noise) v += (Math.random() + Math.random() + Math.random() - 1.5) * 2 * noise;
    if (o.tile && x >= PW - 96 && y < 60) v = 60 + 150 * Math.random();   // a video tile: different every time
    if (o.blip && x >= 8 + (o.blip % 23) * 7 && x < 40 + (o.blip % 23) * 7 && y >= 8 + (o.blip % 5) * 9 && y < 40 + (o.blip % 5) * 9) v = 70;   // something small that turns up here and there: a pointer, a notification
    const p = (y * PW + x) * 4; d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255;
  }
  return fineCells(d, GW, GH, TK);
}
const A = page(1, 1), B = page(1, 2), C = page(2, 3), DESK = desk();   // A and B: one template, two texts; C: another layout
const A2 = page(1, 1, 9);   // A with another heading and nothing else changed (PATIENT → DOCTOR on an otherwise identical page)

// ---- 1. the fingerprint ----
{
  const flat = new Uint8ClampedArray(PW * PH * 4).fill(200);
  const f = fineCells(flat, GW, GH, TK);
  assert(f.length === GW * GH && Math.abs(f[0] - 200) < 0.01 && Math.abs(f[f.length - 1] - 200) < 0.01, '1. a flat picture: every cell its grey (' + f[0] + ')');
  const half = new Uint8ClampedArray(PW * PH * 4).fill(255);
  for (let y = 0; y < TK; y++) for (let x = 0; x < TK / 2; x++) { const p = (y * PW + x) * 4; half[p] = half[p + 1] = half[p + 2] = 0; }
  assert(Math.abs(fineCells(half, GW, GH, TK)[0] - 127.5) < 0.01 && fineCells(half, GW, GH, TK)[1] === 255, '1. a cell half black is half grey — the mean of its own pixels, its neighbour untouched');
  const a = shot(A), a2 = shot(A), b = shot(B), c = shot(C);
  let d = fineDiff(a, a2);
  assert(d.frac === 0 && d.mean === 0, '1. the same picture twice: no difference');
  d = fineDiff(a, shot(A, { gain: 1.08, off: 6 }));
  assert(d.frac === 0 && d.mean < 0.4, '1. the exposure a shade up (gain 1.08, +6): fitted away (' + JSON.stringify(d) + ')');
  d = fineDiff(a, shot(A, { gain: 0.9, off: -9 }));
  assert(d.frac === 0 && d.mean < 0.4, '1. … and down (' + JSON.stringify(d) + ')');
  d = fineDiff(a, c);
  assert(d.frac > 0.1, '1. another page altogether: a tenth of the cells and more (' + d.frac.toFixed(3) + ')');
  d = fineDiff(a, b);
  // the coarse comparison the tick went by: 48×36 cells, "the same scene" when the mean difference is under 7 and under 12 % of the cells are off by more than 20
  const coarse = (lum) => { const o = new Float32Array(48 * 36), bw = PW / 48, bh = PH / 36; for (let y = 0; y < 36; y++) for (let x = 0; x < 48; x++) { let t = 0; for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) t += lum[(y * bh + j) * PW + x * bw + i]; o[y * 48 + x] = t / (bw * bh); } return o; };
  const ca = coarse(A), cb = coarse(B); let cm = 0, cf = 0; for (let i = 0; i < ca.length; i++) { const e = Math.abs(ca[i] - cb[i]); cm += e; if (e > 20) cf++; } cm /= ca.length; cf /= ca.length;
  assert(d.frac > 0.012 && cm < 7 && cf < 0.12, '1. ANOTHER CARD OF THE SAME LAYOUT — only the text differs: seen here (' + (d.frac * 100).toFixed(1) + ' % of the cells changed), where the coarse 48×36 comparison saw one picture (mean ' + cm.toFixed(1) + ' < 7, ' + (cf * 100).toFixed(1) + ' % < 12 %) and the tick skipped it');
  assert(fineDiff(a, a, new Uint8Array(a.length).fill(1)).n === 0 && fineDiff(a, new Float32Array(5)).frac === 1, '1. nothing to compare (every cell skipped, or another size): a difference, never a match');
}

// ---- the watch, run against a scene that changes on a script ----
// scene(t) → { lum, …shot options }; verdict(sceneName) → 'same' | 'new' | 'none' | 'fail', given after `lag` ms.
function run(st, ms, scene, verdict, opts) {
  opts = opts || {};
  const lag = opts.lag === undefined ? 1200 : opts.lag, looks = [], t0 = opts.t0 || 100000;
  let pendingAt = 0, pendingSig = null, pendingName = '';
  for (let t = t0; t <= t0 + ms; t += cardWatchNext(st)) {   // (every CW_MS at rest, every CW_FAST_MS while something has just changed — as the page does)
    if (pendingAt && t >= pendingAt) { cardWatchSaw(st, pendingSig, verdict(pendingName, t - t0), t); pendingAt = 0; }
    const s = scene(t - t0), sig = shot(s.lum, s);
    const go = cardWatchStep(st, sig, t, { busy: !!pendingAt || !!(opts.busy && opts.busy(t - t0)), adjusting: !!(opts.adjusting && opts.adjusting(t - t0)) });
    if (opts.trace) opts.trace(t - t0, st, go);
    if (go === 'look') { looks.push(t - t0); pendingAt = t + lag; pendingSig = sig; pendingName = s.name; }
  }
  return looks;
}
const known = (lum) => { const st = cardWatchNew(); cardWatchSaw(st, shot(lum), 'new', 0); return st; };

// ---- 2. a known picture at rest costs nothing ----
{
  let st = known(A);
  let looks = run(st, 30000, () => ({ lum: A, name: 'A' }), () => 'same');
  assert(looks.length === 0 && cardWatchSays(st, 100000 + 30000) === 'known', '2. the locked card, still, for 30 s: not one look; the tick is told "known"');
  st = known(A);
  looks = run(st, 30000, () => ({ lum: A, name: 'A', noise: 3 }), () => 'same');
  assert(looks.length === 0, '2. … with sensor noise on every pixel: none (' + looks.length + '; a block may now differ by ' + st.lim[5].map((v) => v.toFixed(1)).join(' cells / ') + ' on average)');
  st = known(A);
  looks = run(st, 30000, (t) => ({ lum: A, name: 'A', noise: 2, gain: 1 + 0.1 * Math.sin(t / 4000), off: 8 * Math.sin(t / 2500) }), () => 'same');
  assert(looks.length === 0, '2. … with the exposure wandering all the while: none (' + looks.length + ')');
  st = known(A);
  looks = run(st, 40000, () => ({ lum: A, name: 'A', noise: 2, tile: true }), () => 'same');
  assert(looks.length <= 1 && cardWatchSays(st, 100000 + 40000) === 'known', '2. … with a video tile moving in a corner: its cells are left out, the rest is the known card (' + looks.length + ' look' + (looks.length === 1 ? '' : 's') + ')');
}

// ---- 3. a new picture is looked at the moment it has come to rest ----
{
  // a picture nobody has judged yet
  let st = cardWatchNew();
  let looks = run(st, 6000, () => ({ lum: A, name: 'A' }), () => 'same');
  assert(looks.length === 1 && looks[0] <= 900, '3. a picture not yet judged, at rest: looked at once, ' + looks[0] + ' ms after the watch began — and not again once it is known (' + looks.join() + ')');
  // the switch: the doctor's card after the patient's, another layout
  st = known(A);
  looks = run(st, 12000, (t) => t < 5000 ? { lum: A, name: 'A' } : { lum: C, name: 'C' }, (n) => n === 'C' ? 'new' : 'same');
  assert(looks.length === 1 && looks[0] - 5000 <= 900, '3. ANOTHER CARD comes into view at 5.0 s: looked at ' + (looks[0] - 5000) + ' ms later (the ten-second tick is not waited for), once (' + looks.join() + ')');
  // … of the same layout: only the text differs
  st = known(A);
  looks = run(st, 12000, (t) => t < 5000 ? { lum: A, name: 'A', noise: 1.5 } : { lum: B, name: 'B', noise: 1.5 }, (n) => n === 'B' ? 'new' : 'same');
  assert(looks.length === 1 && looks[0] - 5000 <= 900, '3. another card OF THE SAME LAYOUT at 5.0 s (noise on): looked at ' + (looks.length ? looks[0] - 5000 : '—') + ' ms later, once (' + looks.join() + ')');
  // … scrolled into view: the picture is on the move for a second, then rests
  st = known(A);
  looks = run(st, 12000, (t) => t < 5000 ? { lum: A, name: 'A' } : t < 6200 ? { lum: C, name: 'mid', dy: (6200 - t) / 12 } : { lum: C, name: 'C' }, (n) => n === 'C' ? 'new' : 'none');
  assert(looks.length === 1 && looks[0] >= 6200 && looks[0] - 6200 <= 900, '3. a card scrolled into view (moving until 6.2 s): not looked at on the move, then ' + (looks.length ? looks[0] - 6200 : '—') + ' ms after it rests (' + looks.join() + ')');
  // … of which only the HEADING differs (a few cells in one block of the picture)
  st = known(A);
  looks = run(st, 12000, (t) => t < 5000 ? { lum: A, name: 'A', noise: 1.5 } : { lum: A2, name: 'A2', noise: 1.5 }, (n) => n === 'A2' ? 'new' : 'same');
  assert(looks.length === 1 && looks[0] - 5000 <= 900, '3. the same page with ANOTHER HEADING and nothing else changed: looked at ' + (looks.length ? looks[0] - 5000 : '—') + ' ms later — a few cells count in the block they are in (' + looks.join() + ')');
  // … while a video tile keeps moving in a corner of the screen
  st = known(A);
  looks = run(st, 16000, (t) => t < 9000 ? { lum: A, name: 'A', noise: 1.5, tile: true } : { lum: B, name: 'B', noise: 1.5, tile: true }, (n) => n === 'B' ? 'new' : 'same');
  const sw = looks.filter((t) => t >= 9000);
  assert(sw.length === 1 && sw[0] - 9000 <= 900 && looks.length - sw.length <= 1, '3. another card while a video tile moves in the corner: looked at ' + (sw.length ? sw[0] - 9000 : '—') + ' ms later (the tile is restless for itself alone; ' + (looks.length - sw.length) + ' look before the switch)');
  // back to the first card: it is no longer the known one
  st = known(A);
  looks = run(st, 20000, (t) => t < 4000 ? { lum: A, name: 'A' } : t < 12000 ? { lum: B, name: 'B' } : { lum: A, name: 'A' }, (n, t) => (t < 12000 ? n === 'B' : n === 'A') ? 'new' : 'same');
  assert(looks.length === 2 && looks[1] - 12000 <= 900, '3. and back to the first card at 12.0 s: looked at again, ' + (looks.length > 1 ? looks[1] - 12000 : '—') + ' ms later (' + looks.join() + ')');
  // the same card shown again after the desk: known pictures are kept (the desk and the card both judged)
  st = known(A);
  looks = run(st, 24000, (t) => t < 4000 ? { lum: A, name: 'A' } : t < 14000 ? { lum: DESK, name: 'desk' } : { lum: A, name: 'A' }, (n) => n === 'desk' ? 'none' : 'same');
  const atDesk = looks.filter((t) => t >= 4000 && t < 14000), after = looks.filter((t) => t >= 14000);
  assert(atDesk.length === 3 && after.length === 0, '3. the desk in between (nothing to read: one look and two more), then the locked card again: known, no look (' + looks.join() + ')');
}

// ---- 4. "nothing to read" is looked at again, twice ----
{
  const st = known(A);
  const looks = run(st, 30000, (t) => t < 3000 ? { lum: A, name: 'A' } : { lum: C, name: 'blur' }, () => 'none');
  const d = looks.map((t) => t - 3000);
  assert(looks.length === 3, '4. a new picture judged "nothing to read" (a card caught out of focus): three looks in all, then it rests (' + d.join() + ')');
  assert(d[1] - d[0] >= 1200 + 1500 - 300 && d[1] - d[0] <= 1200 + 1500 + 600 && d[2] - d[1] >= 1200 + 3500 - 300 && d[2] - d[1] <= 1200 + 3500 + 600, '4. … the second ~1.5 s after the first answer, the third ~3.5 s after the second (' + (d[1] - d[0]) + ', ' + (d[2] - d[1]) + ' ms from look to look, the answer taking 1.2 s)');
  // the second look finds the card: no third
  const st2 = known(A); let n = 0;
  const looks2 = run(st2, 20000, (t) => t < 3000 ? { lum: A, name: 'A' } : { lum: C, name: 'C' }, () => (++n === 1 ? 'none' : 'new'));
  assert(looks2.length === 2, '4. … and when the second look reads the card, that is the end of it (' + looks2.join() + ')');
}

// ---- 5. looks are spaced, back off, and are metered ----
{
  // a phone held in the hand: the picture drifts, never the same view twice — and every answer is "the same card"
  let st = known(A);
  let looks = run(st, 60000, (t) => ({ lum: A, name: 'A', dx: 3 * Math.sin(t / 2300) + t / 9000, dy: 2.5 * Math.cos(t / 3100) }), () => 'same');
  assert(looks.length <= 17, '5. a drifting hand for a minute, the answer always "the same card": the looks are metered (' + looks.length + ' in 60 s, at most ' + (W.CW_BUCKET + 60000 / W.CW_REFILL) + ')');
  const gaps = looks.slice(1).map((t, i) => t - looks[i]);
  assert(gaps.every((g) => g >= W.CW_GAP_MIN), '5. … never closer than ' + W.CW_GAP_MIN + ' ms (' + (gaps.length ? Math.min(...gaps) : '—') + ')');
  // … and a real switch in the middle of the drift is still looked at promptly
  st = known(A);
  looks = run(st, 40000, (t) => ({ lum: t < 20000 ? A : C, name: t < 20000 ? 'A' : 'C', dx: 1.2 * Math.sin(t / 2300), dy: 1.1 * Math.cos(t / 3100) }), (n) => n === 'C' ? 'new' : 'same');
  const first = looks.find((t) => t >= 20000);
  assert(first !== undefined && first - 20000 <= 6000, '5. another card while the hand drifts: looked at ' + (first - 20000) + ' ms after it appears');
  // the picture jumping back and forth, every answer "same": the bucket empties, then one look per refill
  st = known(A);
  looks = run(st, 30000, (t) => (Math.floor(t / 1500) % 2 ? { lum: C, name: 'C' } : { lum: B, name: 'B' }), () => 'fail', { lag: 300 });
  const early = looks.filter((t) => t < 8000).length;
  assert(early <= W.CW_BUCKET + 2 && looks.length <= W.CW_BUCKET + 30000 / W.CW_REFILL + 1, '5. a picture that keeps jumping and a look that keeps failing: ' + W.CW_BUCKET + ' looks in hand, then one every ' + W.CW_REFILL / 1000 + ' s (' + early + ' in the first 8 s, ' + looks.length + ' in 30 s)');
  // something small that turns up in a new place every two seconds, the answer always "the same card": after two
  // such answers the looks thin out — and a change across the picture is still looked at promptly
  st = known(A);
  looks = run(st, 70000, (t) => t < 60000 ? { lum: A, name: 'A', blip: 1 + Math.floor(t / 2000) } : { lum: C, name: 'C' }, (n) => n === 'C' ? 'new' : 'same');
  const blips = looks.filter((t) => t < 60000), gl = blips.slice(1).map((t, i) => t - blips[i]), sw2 = looks.find((t) => t >= 60000);
  assert(blips.length >= 3 && blips.length <= 12 && Math.max(...gl.slice(-3)) >= 5000, '5. a pointer turning up somewhere new every 2 s for a minute (30 times): ' + blips.length + ' looks, thinning out (' + gl.map((g) => (g / 1000).toFixed(1)).join(', ') + ' s apart)');
  assert(sw2 !== undefined && sw2 - 60000 <= 1200, '5. … and another card after all that: looked at ' + (sw2 - 60000) + ' ms later — a change across the picture does not queue behind the flicker');
  // a calm minute, and the count of "the same card" answers starts over
  st = known(A); st.sames = 5; st.lookAt = 100000 - 61000;
  looks = run(st, 6000, (t) => ({ lum: A, name: 'A', blip: t >= 3000 ? 3 : 0 }), () => 'same');
  assert(looks.length === 1 && looks[0] - 3000 <= 900, '5. after a calm minute a small change is looked at promptly again (' + looks.join() + ')');
  // while a look is on the wire, or the lens is moving, none is added
  st = cardWatchNew();
  looks = run(st, 8000, () => ({ lum: A, name: 'A' }), () => 'same', { busy: (t) => t < 5000 });
  assert(looks.length === 1 && looks[0] >= 5000 && looks[0] <= 5300, '5. a look already on the wire: the watch waits, and asks the moment it is back (' + looks.join() + ')');
  st = cardWatchNew();
  looks = run(st, 8000, () => ({ lum: A, name: 'A' }), () => 'same', { adjusting: (t) => t < 4000 });
  assert(looks.length === 1 && looks[0] >= 4000 && looks[0] <= 4300, '5. the lens still zooming: no look until it has settled (' + looks.join() + ')');
}

// ---- 6. what the tick is told ----
{
  const st = cardWatchNew();
  assert(cardWatchSays(st, 1000) === 'off', '6. before the first look: no say');
  const says = [];
  run(known(A), 3000, () => ({ lum: A, name: 'A' }), () => 'same', { trace: (t, s) => says.push(cardWatchSays(s, 100000 + t)) });
  assert(says[0] === 'moving' && says[1] === 'moving' && says.slice(2).every((x) => x === 'known'), '6. the first two looks: not at rest yet ("moving"); from the third on "known" (' + says.slice(0, 5).join() + ')');
  const st2 = known(A), says2 = [];
  run(st2, 9000, (t) => t < 3000 ? { lum: A, name: 'A' } : { lum: C, name: 'C' }, () => 'same', { busy: () => true, trace: (t, s) => says2.push([t, cardWatchSays(s, 100000 + t)]) });
  assert(says2.find((x) => x[0] >= 3000)[1] === 'moving' && says2.filter((x) => x[0] >= 3900).every((x) => x[1] === 'new'), '6. another picture: "moving" as it arrives, then "new" for as long as nobody has judged it (the tick then asks, whatever the coarse fingerprints say)');
  // a picture that changes with every other look — never two looks in a row alike — is never at rest
  const st3 = known(A), says3 = [];
  run(st3, 14000, (t) => ({ lum: Math.floor(t / (2 * W.CW_FAST_MS)) % 2 ? A : C, name: 'x' }), () => 'same', { trace: (t, s) => says3.push([t, cardWatchSays(s, 100000 + t)]) });
  assert(says3.filter((x) => x[0] >= 1200 && x[0] < 7000).every((x) => x[1] === 'moving') && says3[says3.length - 1][1] === 'off', '6. a picture that never rests: "moving" — and after ' + W.CW_MOVING_MAX / 1000 + ' s no say at all (the tick decides as it always did)');
  assert(cardWatchSays(st2, 100000 + 9000 + 2000) === 'off', '6. the watch not looking for 2 s (no card locked, the page hidden): no say');
  // after such a pause it starts afresh, and keeps what it knew
  const st4 = known(A);
  run(st4, 3000, () => ({ lum: A, name: 'A' }), () => 'same');
  const looks = run(st4, 3000, () => ({ lum: A, name: 'A' }), () => 'same', { t0: 400000 });
  assert(looks.length === 0 && cardWatchSays(st4, 403000) === 'known', '6. … back after five minutes on the same card: still known, no look');
  // a picture changing all over, all the time (a camera on the move, heavy shimmer): every block's own unrest is
  // allowed for, so it is not a stream of looks — and a still picture after it is judged again within a moment
  const st5 = known(A);
  const looks5 = run(st5, 20000, (t) => t < 12000 ? { lum: A, name: 'A', noise: 60 } : { lum: C, name: 'C' }, (n) => n === 'C' ? 'new' : 'same');
  assert(looks5.filter((t) => t < 12000).length <= 2 && looks5.some((t) => t >= 12000 && t <= 14500), '6. a picture changing all over, all the time: no stream of looks (' + looks5.filter((t) => t < 12000).length + ' in 12 s); a card at rest after it: looked at ' + ((looks5.find((t) => t >= 12000) || 0) - 12000) + ' ms later');
}

// ---- 7. the verdicts ----
assert(lookKind(null) === 'fail' && lookKind({ card: { role: 'Doctor' } }) === 'new' && lookKind({ choice: true }) === 'new' && lookKind({ other: true }) === 'new' && lookKind({ tabs: {} }) === 'new' && lookKind({ write: 'a letter' }) === 'new' && lookKind({ newTask: 'x' }) === 'new',
  '7. a card, a question, another task: a new picture; a failed look: nothing learned');
assert(lookKind({ same: true }) === 'same' && lookKind({ more: true }) === 'same' && lookKind({ notes: 'Mrs S' }) === 'same' && lookKind({ none: true }) === 'none', '7. the same card, more of the task, case notes: nothing changes; nothing to read: looked at again');
{
  const st = cardWatchNew(), s = shot(A);
  for (let i = 0; i < 12; i++) cardWatchSaw(st, shot(A, { dx: i }), 'same', i);
  assert(st.refs.length === 8 && st.sames === 12, '7. judged pictures are kept, eight of them');
  cardWatchSaw(st, s, 'fail', 20); cardWatchSaw(st, null, 'same', 21);
  assert(st.refs.length === 8 && st.sames === 12, '7. a failed look, or a picture without a fingerprint, teaches nothing');
  cardWatchSaw(st, s, 'new', 22);
  assert(st.refs.length === 1 && st.sames === 0 && st.nones === 0, '7. a different card: it alone is the known picture from here on');
  // the tick falling between the look's answer and the watch's next look must not ask about the same picture again
  const st2 = cardWatchNew(); let t = 500000, asked = 0;
  for (let i = 0; i < 6 && !asked; i++, t += cardWatchNext(st2)) if (cardWatchStep(st2, shot(C), t, {}) === 'look') asked = t;
  assert(asked && cardWatchSays(st2, asked + 20) === 'new', '7. a picture at rest and not yet judged: the tick is told "new" …');
  const judged = shot(C);
  cardWatchSaw(st2, judged, 'new', asked + 40);
  assert(cardWatchSays(st2, asked + 60) === 'known', '7. … and "known" from the moment the look has answered, before the watch has looked again');
  // a verdict that was never acted on (its picture went out of view while it waited): forgotten, and looked at afresh when the picture is back
  cardWatchSaw(st2, shot(A), 'same', asked + 100);
  cardWatchForget(st2, judged);
  assert(st2.refs.length === 1, '7. a judged picture forgotten: the others are kept');
  const again = run(st2, 4000, () => ({ lum: C, name: 'C' }), () => 'new', { t0: asked + 5000 });
  assert(again.length === 1 && again[0] <= 900, '7. … and when it is in view again it is looked at (' + again.join() + ')');
}

// ---- 8. the same card read twice; a remembered briefing that must be this card's ----
{
  const code2 = pick('  const normName = ', '  const tabKey = ') + pick('  function sameCard(', '  // The decision for a new picture once the quick look is back.') +
    pick('  function splitAnswer(', '  function headlineSize(') + pick('  function briefFits(', '  function recall(');
  const { sameCard, briefFits } = new Function(code2 + '; return { sameCard, briefFits };')();
  const P = { role: 'Patient', setting: 'Medical ward in a hospital', task: 'Explain that you are very worried about going home as you still' };
  assert(sameCard({ role: 'patient', setting: 'Medical ward, hospital', task: 'Explain that you are very worried about going home as you' }, P), '8. the same role, the same task and setting in nearly the same words: the same card, read twice');
  assert(!sameCard({ role: 'Doctor', setting: P.setting, task: P.task }, P), '8. the doctor\'s card of the same scenario: a different card (the role)');
  assert(!sameCard({ role: 'Patient', setting: P.setting, task: 'Ask the pharmacist whether the new tablets can be taken with alcohol' }, P), '8. the same role and setting, another task: a different card');
  assert(!sameCard({ role: 'Patient', setting: 'Community pharmacy', task: P.task }, P), '8. the same role and task in another setting: a different card');
  assert(!sameCard({ role: 'Patient', setting: '', task: '' }, P) && !sameCard({ role: 'Patient', setting: '', task: '' }, { role: 'Patient', setting: '', task: '' }) && !sameCard(null, P), '8. a card of which only the role is known is never "the same"');
  const brief = 'ANSWER: Worried about going home\nROLE: Patient\n\n**Setting:** Medical ward in a hospital.\n**Talking to:** the doctor on the ward round.\n**Background:** Admitted with pneumonia; still weak.\n**Tasks:**\n- Explain that you are very worried about going home\n- Ask what to look out for\n\n*The role play starts by itself — the Patient\'s lines follow, one at a time.*';
  assert(briefFits(P, brief), '8. the remembered briefing of this very card: it fits');
  assert(!briefFits({ role: 'Doctor', setting: P.setting, task: 'Advise the patient about going home and arrange a follow-up chest' }, brief), '8. … under the doctor\'s card of the same layout: it does not (the role)');
  assert(!briefFits({ role: 'Patient', setting: 'Community pharmacy', task: 'Ask the pharmacist whether the new tablets can be taken with alcohol' }, brief), '8. … under another patient card: it does not (other task, other setting)');
  assert(briefFits({ role: 'Patient', setting: '', task: '' }, brief) && briefFits(null, brief), '8. a card of which only the role was read: the role decides');
  assert(!briefFits(P, 'ANSWER: A desk\n\nA grey surface.'), '8. a remembered text with no ROLE line is no briefing for a card');
}
