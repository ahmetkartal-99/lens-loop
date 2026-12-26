// Unit test of the read-along behind the role play's lines, extracted from index.html: which of the words the
// microphone heard READ THE LINE on screen (nobody's turn: they move the highlight and keep the line there) and which
// are the other party's (a turn) — and when a line counts as begun, read to its end, or given up.
// Run: node test/readalong.test.js
const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const pick = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); if (a < 0 || b < 0) throw new Error('could not locate ' + from); return html.slice(a, b); };
const code = pick('  const normWord =', '  // The text as phrases') + pick('  const oneOff =', '  function feedReader(') + pick('  const sayWord =', '  // ----- the live role play');
const X = new Function(code + '; return { readAlong, lineState, newLine, growLine, sayWord, READ_BEAT_MS, READ_TAIL_MS, READ_SOFT_MS, READ_STALL_MS, READ_TRUST_MS };')();
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };
const words = (t) => X.newLine(t).norm;
const show = (r) => r ? r.kind + ' to ' + r.to + ' (' + r.hits + ' hits)' + (r.before ? ' before "' + r.before + '"' : '') + (r.after ? ' after "' + r.after + '"' : '') : 'null';

const LINE = 'How long have you had the pain, and is it worse at night?';
const L = words(LINE);
assert(L.length === 13 && L[0] === 'how' && L[12] === 'night', 'the line as words: punctuation off, lower case (' + L.join(' ') + ')');

// ---- reading the line: from its first word, as the partials grow
let r = X.readAlong(L, 0, 'How');
assert(r && r.kind === 'read' && r.to === 1, 'the first word alone: the reading has begun (' + show(r) + ')');
r = X.readAlong(L, 0, 'How long');
assert(r && r.kind === 'read' && r.to === 2 && r.hits === 2, 'two words in their place (' + show(r) + ')');
r = X.readAlong(L, 0, 'How long have you had');
assert(r && r.kind === 'read' && r.to === 5 && !r.before && !r.after, 'five words: read, nobody\'s turn (' + show(r) + ')');
r = X.readAlong(L, 0, 'How long have you had the pain, and is it worse at night?');
assert(r && r.kind === 'read' && r.to === 13, 'the whole line: read to its end (' + show(r) + ')');
// the engine mishears, drops and splits words: the run holds
r = X.readAlong(L, 0, 'how long of you had the pane and is it worst at night');
assert(r && r.kind === 'read' && r.to === 13, 'misheard words in the middle ("of" for "have", "pane", "worst"): still the line, to its end (' + show(r) + ')');
r = X.readAlong(L, 0, 'how long have you had the pane');
assert(r && r.kind === 'read' && r.to === 7 && !r.after, 'the last word of a stretch misheard: it stands for the line\'s word, never a turn of its own (' + show(r) + ')');
r = X.readAlong(L, 0, 'ow long have you had the pain');
assert(r && r.kind === 'read' && r.to === 7 && !r.before, 'the first word misheard: taken with the reading (' + show(r) + ')');
r = X.readAlong(L, 0, 'long have you had the pain');
assert(r && r.kind === 'read' && r.to === 7, 'the first word not heard at all (' + show(r) + ')');
r = X.readAlong(L, 0, 'have you had the pain and is it');
assert(r && r.kind === 'read' && r.to === 10, 'the first two words not heard, a long run: still a reading (' + show(r) + ')');
// across stretches: a pause in the middle of the line, then on from where the reading stood
r = X.readAlong(L, 7, 'and is it worse at night');
assert(r && r.kind === 'read' && r.to === 13, 'the second half after a pause (base 7): read on to the end (' + show(r) + ')');
r = X.readAlong(L, 7, 'and');
assert(r && r.kind === 'read' && r.to === 8, 'a lone word that is the next word of the line: the reading moves on (' + show(r) + ')');
r = X.readAlong(L, 7, 'night');
assert(r === null, 'a lone word from further down the line: not a reading (' + show(r) + ')');
r = X.readAlong(L, 7, 'is it worse at night');
assert(r && r.kind === 'read' && r.to === 13, 'a word skipped once the line is being read: the reading goes on (' + show(r) + ')');
// curly apostrophes in the line, straight ones heard
const L2 = words('I\u2019m sorry to hear that. Don\u2019t worry, we\u2019ll sort it out.');
r = X.readAlong(L2, 0, "I'm sorry to hear that. Don't worry, we'll sort it out.");
assert(r && r.kind === 'read' && r.to === L2.length && r.hits === L2.length, 'apostrophes, curly or straight, are the same word (' + show(r) + ')');

// ---- the other party: their words are a turn, whole
r = X.readAlong(L, 0, "I've had it for about three days now");
assert(r === null, 'an answer in their own words: not a reading (' + show(r) + ')');
r = X.readAlong(L, 13, 'I have had the pain for three days');
assert(r === null, 'an answer that takes up words of the line already read: theirs, whole (' + show(r) + ')');
r = X.readAlong(L, 0, 'Sorry, could you say that again?');
assert(r === null, 'nothing of the line in it (' + show(r) + ')');
r = X.readAlong(L, 0, 'Okay.');
assert(r === null, 'a lone word that is not the next word of the line (' + show(r) + ')');
// the line's words inside a sentence of somebody's own — reflective listening — are their words, not a reading
const P = words("I've been coughing for two weeks, doctor.");
r = X.readAlong(P, 0, "So you've been coughing for two weeks, any blood at all?");
assert(r === null, 'the line\'s words inside their own sentence (words before and after): their turn, whole (' + show(r) + ')');
r = X.readAlong(P, 0, 'Two weeks?');
assert(r === null, 'two words picked from the middle of the line (' + show(r) + ')');
r = X.readAlong(P, 0, 'Coughing for two weeks?');
assert(r === null, 'four words from the middle of a line nobody has begun to read (' + show(r) + ')');
r = X.readAlong(words('Do you have any allergies to medication?'), 0, 'I do have a lot of them');
assert(r === null, 'small words in common, out of place (' + show(r) + ')');

// ---- both in one stretch: the reading and the other party's words come apart
r = X.readAlong(L, 0, 'How long have you had the pain and is it worse at night? No, not really, only in the morning.');
assert(r && r.kind === 'split' && r.to === 13 && r.after === 'No, not really, only in the morning.' && !r.before, 'the line read, then their answer in the same breath: the answer alone is the turn (' + show(r) + ')');
r = X.readAlong(L, 0, 'Three days ago I think. How long have you had the pain');
assert(r && r.kind === 'split' && r.before === 'Three days ago I think.' && r.to === 7 && !r.after, 'their words first, then the line begun: their words alone are the turn (' + show(r) + ')');
r = X.readAlong(L, 7, 'and is it worse at night okay');
assert(r && r.kind === 'split' && r.to === 13 && r.after === 'okay', 'a word after the line\'s last word is not part of the line (' + show(r) + ')');

// ---- the line once more, after it was read
r = X.readAlong(L, 13, 'How long have you had the pain and is it worse at night');
assert(r && r.kind === 'again' && r.to === 13, 'read again from the top: a reading, not a turn (' + show(r) + ')');
r = X.readAlong(L, 13, 'the pain is worse at night');
assert(r === null, 'a part of it repeated by the other party: their words (' + show(r) + ')');

// ---- short lines
const Y = words('Yes.');
r = X.readAlong(Y, 0, 'Yes');
assert(r && r.kind === 'read' && r.to === 1, 'a one-word line read (' + show(r) + ')');
r = X.readAlong(Y, 0, 'Yes I do, every day');
assert(r === null, 'a sentence that starts with the one-word line: theirs (' + show(r) + ')');
const T = words('Thank you, doctor.');
r = X.readAlong(T, 0, 'Tank you doctor');
assert(r && r.kind === 'read' && r.to === 3, 'a three-word line with its first word misheard (' + show(r) + ')');
r = X.readAlong(T, 0, 'Thank you');
assert(r && r.kind === 'read' && r.to === 2, 'its first two words (' + show(r) + ')');

// ---- strict (a session in which the lines are read silently): only a plain reading of five words or more
r = X.readAlong(L, 0, 'How long have', 'strict');
assert(r === null, 'strict: three words are not yet a reading (' + show(r) + ')');
r = X.readAlong(L, 0, 'How long have you had the pain', 'strict');
assert(r && r.kind === 'read' && r.to === 7, 'strict: seven words in a row are (' + show(r) + ')');
r = X.readAlong(L, 0, 'How long have you had the pain and is it worse at night? No, not really, never.', 'strict');
assert(r === null, 'strict: a reading mixed with other words is left alone (' + show(r) + ')');
assert(X.readAlong(L, 0, '') === null && X.readAlong([], 0, 'hello') === null && X.readAlong(L, 0, '— …') === null, 'nothing heard, no line, or only punctuation: null');

// ---- where the line stands
const t0 = 1000000;
const ln = X.newLine(LINE);
assert(X.lineState(null, t0) === 'none' && X.lineState(X.newLine(''), t0) === 'none', 'no line: none');
assert(X.lineState(ln, t0) === 'unread', 'a new line: unread');
ln.pos = 1; ln.hits = 1; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 100) === 'unread', 'one word heard: not yet begun (it does not hold the line)');
ln.pos = 3; ln.hits = 3; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 1000) === 'reading' && X.lineState(ln, t0 + X.READ_SOFT_MS + 50) === 'left', 'three words: held for the next word, ' + X.READ_SOFT_MS + ' ms');
ln.pos = 6; ln.hits = 6; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 5000) === 'reading', 'well into the line: it stays through a five-second pause');
assert(X.lineState(ln, t0 + X.READ_STALL_MS - 100) === 'reading' && X.lineState(ln, t0 + X.READ_STALL_MS + 100) === 'left', 'given up after ' + X.READ_STALL_MS + ' ms without a word of it');
ln.soft = true;
assert(X.lineState(ln, t0 + X.READ_SOFT_MS + 100) === 'left', 'the reading broken off by other words: held only ' + X.READ_SOFT_MS + ' ms');
ln.soft = false;
ln.pos = 13; ln.hits = 13; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 200) === 'reading' && X.lineState(ln, t0 + X.READ_BEAT_MS + 50) === 'done', 'the last word heard: done a moment later (' + X.READ_BEAT_MS + ' ms)');
ln.pos = 12; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 300) === 'reading' && X.lineState(ln, t0 + X.READ_BEAT_MS + 50) === 'done', 'all but the last word heard: done a moment later too');
ln.pos = 11; ln.lastAt = t0;
assert(X.lineState(ln, t0 + 1000) === 'reading' && X.lineState(ln, t0 + X.READ_TAIL_MS + 50) === 'done', 'the last two words not heard, then silence: read (' + X.READ_TAIL_MS + ' ms)');
ln.pos = 8; ln.lastAt = t0;
assert(X.lineState(ln, t0 + X.READ_TAIL_MS + 50) === 'reading', 'a third of the line still to come: not done, it stays');
const two = X.newLine('Thank you.'); two.pos = 1; two.hits = 1; two.lastAt = t0;
assert(X.lineState(two, t0 + 100) === 'reading' && X.lineState(two, t0 + X.READ_BEAT_MS + 50) === 'done', 'a two-word line: one word begins it');
// a line still streaming in keeps its place
const g = X.newLine('How long have'); g.pos = 3; g.base = 2;
X.growLine(g, LINE);
assert(g.norm.length === 13 && g.pos === 3 && g.base === 2 && g.tok.length === 13, 'more of the line arrives: the place is kept');
const dash = X.newLine('Well \u2014 yes, I think so.');
assert(dash.tok.length === 6 && dash.norm.length === 5 && dash.at.join() === '0,2,3,4,5', 'a dash is shown but is not a word to read (' + dash.norm.join(' ') + ')');

// ---- many readings through a noisy engine, and many answers: the thresholds hold up
// The page's own convoRead (partials move the place, the finished stretch settles it) runs here with a clock this
// test sets; no screen, no requests.
{
  const sim = pick('  const normWord =', '  // The text as phrases') + pick('  const oneOff =', '  function feedReader(') + pick('  const sayWord =', '  // ----- the live role play') +
    pick('  const convoKnown =', '  // What was heard, against the line on screen') + pick('  function convoRead(', '  // A partial transcript: reading moves the highlight');
  const clock = { t: 1000000 };
  const mk = (S) => new Function('S', 'Date', sim + '; function paintLine() {} function convoBegin() {} return { convoRead, convoLoose, lineState, newLine };')(S, { now: () => clock.t });
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pickOf = (a) => a[Math.floor(rnd() * a.length)];
  const LINES = [
    'Good morning. I am Dr Lee, one of the doctors on the ward, and I hear you are going home today.',
    'I have been coughing for two weeks, doctor, and it keeps me awake at night.',
    'Since the weekend. I get out of breath just walking to the bathroom, and I am scared it will get worse at home.',
    'Before you go, I would like to explain what to look out for over the next few days.',
    'If you get a fever, chest pain, or you feel more short of breath, please come straight back to the hospital.',
    'Thank you, doctor. That is a relief. Can my daughter stay with me for the first few nights?',
    'I understand that you are worried. Let us go through the tablets together, one at a time, so that nothing is unclear.',
    'It started about three days ago, after dinner, and it has not really gone away since then.',
    'No, I do not smoke, but my husband does, and I am around it most of the day.',
    'Could you tell me a little more about the pain, where exactly it is and what makes it worse?',
  ];
  const WRONG = ['um', 'the', 'pane', 'they', 'well', 'weather', 'a', 'four', 'bath', 'and', 'so', 'ward', 'hear', 'he', 'is'];
  // a stretch as the engine might hear it: a word dropped now and then, a word misheard now and then
  const noisy = (words) => { const out = []; for (const w of words) { const x = rnd(); if (x < 0.07) continue; out.push(x < 0.14 ? pickOf(WRONG) : w); } return out.length ? out : [words[0]]; };
  // the line read out in one to four breaths; returns { done, bogus } — read to its end? words taken for the other party's?
  const readOut = (X, S, text) => {
    const c = { line: X.newLine(text), proof: S.convoReader === true ? 0 : 1, reads: 1, loose: null };   // (known: the lines are read out)
    const words = text.split(' '), cuts = [0];
    const breaths = 1 + Math.floor(rnd() * 4);
    for (let k = 1; k < breaths; k++) cuts.push(2 + Math.floor(rnd() * (words.length - 3)));
    cuts.push(words.length); cuts.sort((a, b) => a - b);
    let bogus = 0;
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (cuts[k + 1] - cuts[k] < 1) continue;
      const heard = noisy(words.slice(cuts[k], cuts[k + 1]));
      for (let i = 2; i < heard.length; i += 2) { clock.t += 400; X.convoRead(c, heard.slice(0, i).join(' '), false); }
      clock.t += 900;
      const r = X.convoRead(c, heard.join(' '), true);
      if (!r || r.before || r.after) bogus++;
      clock.t += 600;
    }
    clock.t += 2100;   // a moment after the last word
    return { done: X.lineState(c.line, clock.t) === 'done', bogus, pos: c.line.pos, n: c.line.norm.length };
  };
  const S1 = { convoReader: true }, X1 = mk(S1);
  let done = 0, bogus = 0, runs = 400, stretches = 0;
  for (let i = 0; i < runs; i++) { const r = readOut(X1, S1, pickOf(LINES)); if (r.done) done++; bogus += r.bogus; stretches++; }
  assert(done >= runs * 0.93, 'a line read out through a noisy engine (7 % of the words dropped, 7 % misheard, one to four breaths) ends up read: ' + done + ' of ' + runs);
  assert(bogus <= runs * 0.12, 'and its breaths are seldom taken for the other party\'s words: ' + bogus + ' stretches in ' + runs + ' readings');
  // clean readings: always done, never a turn
  seed = 777; let clean = 0, cb = 0;
  const cleanRead = (text) => {
    const c = { line: X1.newLine(text), proof: 1, reads: 1, loose: null }, w = text.split(' ');
    const mid = 3 + Math.floor(rnd() * (w.length - 5));
    let b = 0;
    for (const part of [w.slice(0, mid), w.slice(mid)]) { for (let i = 1; i <= part.length; i++) { clock.t += 300; X1.convoRead(c, part.slice(0, i).join(' '), false); } clock.t += 900; const r = X1.convoRead(c, part.join(' '), true); if (!r || r.before || r.after) b++; }
    clock.t += 800;
    return { done: X1.lineState(c.line, clock.t) === 'done' && c.line.pos === c.line.norm.length, b };
  };
  for (let i = 0; i < 200; i++) { const r = cleanRead(pickOf(LINES)); if (r.done) clean++; cb += r.b; }
  assert(clean === 200 && cb === 0, 'heard word for word, in two breaths cut anywhere: read to the last word every time, never a turn (' + clean + ' of 200, ' + cb + ' turns)');
  // the other party's answers — their own words, with words of the line taken up here and there — are never a reading
  const ANSWERS = ['Yes, of course.', 'About three days now, I think.', 'No, not really, only in the morning.', 'I see. And what about the tablets, do I have to finish them all?', 'Thank you. That helps a lot.',
    'Could you say that again, please?', 'It hurts here, on the left side, when I breathe in.', 'My daughter can stay with me, yes.', 'I am not sure I understand what you mean by that.', 'Okay.', 'Right.', 'Two weeks ago.',
    'Well, the pain is worse at night, and I get out of breath on the stairs.', 'I would like to go home today if that is possible.', 'So what happens next, doctor?', 'And you are sure it will not get worse at home?'];
  let taken = 0, tried = 0;
  const first2 = (t) => t.toLowerCase().replace(/[^a-z ]/g, '').split(' ').slice(0, 2).join(' ');
  for (const line of LINES) for (const a of ANSWERS) for (const base of [0, X1.newLine(line).norm.length]) {
    if (first2(a) === first2(line)) continue;   // (an answer that opens with the very words the unread line opens with — "Thank you. That…" — cannot be told from a reading of them)
    const c = { line: X1.newLine(line), proof: 1, reads: 1, loose: null }; c.line.pos = c.line.base = base; if (base) { c.line.hits = c.line.hitsBase = base; }
    tried++;
    const r = X1.convoRead(c, a, true);
    if (r && !(r.kind === 'split')) taken++;
    else if (r && r.kind === 'split' && (r.before + r.after).trim().split(/\s+/).length < a.split(' ').length - 2) taken++;
  }
  assert(taken === 0, 'the other party\'s answers are never taken for a reading of the line, before it is read or after (' + taken + ' of ' + tried + ')');
  // not yet known to be a session of lines read out: half a line read word for word is taken on trust for longer than a reflection of its words
  const S2 = { convoReader: null }, X2 = mk(S2);
  let c2 = { line: X2.newLine(LINES[0]), proof: 0, reads: 0, loose: null };
  X2.convoRead(c2, 'Good morning. I am Dr Lee, one of the doctors', true);
  assert(c2.loose && c2.loose.wait === X.READ_TRUST_MS && c2.line.pos === 10, 'unknown session: a word-for-word reading that stops mid-line is taken on trust, for ' + X.READ_TRUST_MS + ' ms (' + (c2.loose && c2.loose.wait) + ')');
  clock.t += 1500; X2.convoRead(c2, 'on the ward,', false);
  assert(c2.loose === null && c2.line.pos === 13, 'read on: it stands');
  c2 = { line: X2.newLine(LINES[2]), proof: 0, reads: 0, loose: null };
  X2.convoRead(c2, 'Since the weekend, you get out of breath just walking.', true);
  assert(c2.loose && c2.loose.wait === X.READ_SOFT_MS, 'the line\'s opening words said back with a word changed: on trust for ' + X.READ_SOFT_MS + ' ms only (' + (c2.loose && c2.loose.wait) + ')');
  const back = X2.convoLoose(c2, '');
  assert(back === 'Since the weekend, you get out of breath just walking.' && c2.line.pos === 0 && c2.line.hits === 0 && X2.lineState(c2.line, clock.t) === 'unread', 'not read on: the whole stretch is their turn and the line is unread again');
  // a session in which the lines are read silently (learned): three words in their place move nothing
  const S3 = { convoReader: false }, X3 = mk(S3);
  const c3 = { line: X3.newLine(LINES[1]), proof: 0, reads: 0, loose: null };
  assert(X3.convoRead(c3, 'I have been', false) === null && c3.line.pos === 0, 'lines read silently (learned): a few words in their place are not a reading');
  assert(X3.convoRead(c3, 'I have been coughing for two weeks', true) !== null && c3.loose, '…a plain run of seven words is — on trust');
}
console.log(process.exitCode ? 'READ-ALONG FAILED' : 'ALL TESTS PASSED');
