// Unit test of what makes the switch between roles faster at the same effort (extracted from index.html). The author,
// Dec 28: "The way it is right now is perfect! It would be only more ideal if we could make the switch between roles
// even way way faster while keeping the same effort as right now". What is fixed here:
//   FAST MODE — which lines ask for it (the first line by default; every line; none), how long it rests after being
//   turned down (a limit passes, a refusal stands for the open), its price;
//   THE HEAD START — its meter (so many in hand, one more every so often, a pause after so many in a row for
//   nothing, on again once a card has been found); the role its reply names against the role the quick look read;
//   its rules and its one message; its reply read as it streams (the ROLE line taken off, the line behind it);
//   A CARD'S FIRST LINE, REMEMBERED — for the same card, model and effort only;
//   what a switch took, in a line;
//   and the page's own wiring: the speed goes in at one place, a fast request turned down goes again at standard
//   speed without counting against the model, a head start is never shown before the look has spoken.
// Run: node test/head.test.js
const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const pick = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); if (a < 0 || b < 0) throw new Error('could not locate ' + from); return html.slice(a, b); };
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };
const code = pick('  const FAST_PRICE = 2;', '  const modelIdle =') +
  pick('  const normName = ', '  const tabKey = ') + pick('  function sameCard(', '  // The decision for a new picture once the quick look is back.') +
  pick('  function convoRules(', '  const DIGEST_RULES =') +
  pick('  const HS_BUCKET = ', '  // ----- the head start, on the page -----');
const make = (S) => new Function('S', code + '; return { FAST_PRICE, FAST_STATUS, FAST_REST_MS, fastWanted, fastOpen, fastRest, setFastNo: (v) => { fastNo = v; }, HS_BUCKET, HS_REFILL, HS_MISSES, HS_REARM, HS_MAX_MS, headBudgetNew, headBudgetTake, headBudgetSaw, roleAgrees, headRules, headMessages, headText, OPENERS_MAX, openerFor, openerKeep, switchText };')(S);
const S = { convoSpeed: 'first', sceneCharacter: '' };
const X = make(S);

// ---------------- fast mode ----------------
assert(X.fastWanted(true) === true && X.fastWanted(false) === false, 'fast mode, the default ("first"): the first line of a role play asks for it, the lines after it do not');
S.convoSpeed = 'all';
assert(X.fastWanted(true) && X.fastWanted(false), '"all": every line');
S.convoSpeed = 'off';
assert(!X.fastWanted(true) && !X.fastWanted(false), '"off": none');
S.convoSpeed = undefined;
assert(X.fastWanted(true) && !X.fastWanted(false), 'a phone that has never stored the setting: the default');
S.convoSpeed = 'first';
assert(X.FAST_PRICE === 2, 'fast mode is costed at twice the standard token prices (Fable 5.2: $16 / $80 per million)');
assert([400, 403, 404, 429, 529].every((s) => X.FAST_STATUS.includes(s)) && !X.FAST_STATUS.includes(500) && !X.FAST_STATUS.includes(401), 'the answers to a fast request that send it again at standard speed: a refusal (400/403/404), a limit (429), no capacity (529) — not a server error, not a bad key');
const now = 1e12;
assert(X.fastRest(429, 0, now) === now + 60000 && X.fastRest(529, 0, now) === now + 60000, 'turned down by a limit with no retry-after: fast mode rests a minute');
assert(X.fastRest(429, 12, now) === now + 12000 && X.fastRest(429, 1, now) === now + 5000 && X.fastRest(429, 3600, now) === now + 300000, '… or as long as retry-after says, between five seconds and five minutes');
assert(X.fastRest(400, 0, now) === Infinity && X.fastRest(403, 30, now) === Infinity && X.fastRest(404, 0, now) === Infinity, 'a refusal — a model or an account without fast mode — stands until the page is opened again');
X.setFastNo({ 'claude-fable-5-2': { until: now + 60000, why: 'HTTP 429' } });
assert(!X.fastOpen('claude-fable-5-2', now) && !X.fastOpen('claude-fable-5-2', now + 59999) && X.fastOpen('claude-fable-5-2', now + 60000) && X.fastOpen('claude-fable-6', now), 'resting: not asked for again before the time — for that model; another model is asked');
X.setFastNo({});

// ---------------- the head start's meter ----------------
{
  const b = X.headBudgetNew(); let t = 1e9, n = 0;
  while (X.headBudgetTake(b, t)) { n++; t += 100; }
  assert(n === X.HS_BUCKET && n === 3, 'the meter: ' + n + ' head starts in hand');
  assert(!X.headBudgetTake(b, t + 5000) && X.headBudgetTake(b, t + X.HS_REFILL + 200) && !X.headBudgetTake(b, t + X.HS_REFILL + 300), '… then one more every ' + X.HS_REFILL / 1000 + ' s');
  const c = X.headBudgetNew();
  c.tokAt = t; assert(X.headBudgetTake(c, t + 10 * 60000) && c.tokens === X.HS_BUCKET - 1, 'a long calm does not fill it past ' + X.HS_BUCKET);
}
{
  const b = X.headBudgetNew(); let t = 2e9;
  for (let i = 0; i < X.HS_MISSES; i++) { assert(X.headBudgetTake(b, t), 'head start ' + (i + 1) + ' is asked for'); X.headBudgetSaw(b, false, t + 1500); t += 20000; }
  assert(!X.headBudgetTake(b, t) && !X.headBudgetTake(b, t + 30000), X.HS_MISSES + ' in a row for nothing (a phone being moved about, a card being scrolled): none after that, though the meter would allow one');
  X.headBudgetSaw(b, true, t + 31000);
  assert(X.headBudgetTake(b, t + 32000), '… until a look has found a new card again: on again');
  const d = X.headBudgetNew(); let u = 3e9;
  for (let i = 0; i < X.HS_MISSES; i++) { X.headBudgetTake(d, u); X.headBudgetSaw(d, false, u + 1000); u += 20000; }
  const lastMiss = u - 20000 + 1000;
  assert(!X.headBudgetTake(d, lastMiss + X.HS_REARM - 1000) && X.headBudgetTake(d, lastMiss + X.HS_REARM + 1000), '… or ' + X.HS_REARM / 1000 + ' s have passed since the last one');
  X.headBudgetSaw(d, false, lastMiss + X.HS_REARM + 2500);
  assert(!X.headBudgetTake(d, lastMiss + X.HS_REARM + 40000), 'that one for nothing too: paused again');
  const e = X.headBudgetNew(); let v = 4e9;
  X.headBudgetTake(e, v); X.headBudgetSaw(e, false, v + 1000); X.headBudgetTake(e, v + 20000); X.headBudgetSaw(e, true, v + 21000); X.headBudgetTake(e, v + 40000); X.headBudgetSaw(e, false, v + 41000);
  assert(X.headBudgetTake(e, v + 60000), 'a card found in between: the count of those for nothing starts over');
  const g = X.headBudgetNew(); let w = 5e9, used = 0;
  for (let i = 0; i < 12; i++) { if (X.headBudgetTake(g, w)) { used++; X.headBudgetSaw(g, true, w + 1500, true); } w += 4000; }
  assert(used === 12, 'a head start that was USED goes back into the meter: a dozen cards shown four seconds apart all get theirs (' + used + ')');
  const k = X.headBudgetNew(); let z = 6e9, asked = 0;
  for (let i = 0; i < 12; i++) { if (X.headBudgetTake(k, z)) { asked++; X.headBudgetSaw(k, i % 2 ? true : false, z + 1500, false); } z += 4000; }
  assert(asked < 12 && asked >= 3, '… a card found WITHOUT one puts nothing back: the meter still holds (' + asked + ' of 12 pictures in 48 s)');
}

// ---------------- the role the reply names against the role the look read ----------------
const yes = [['Doctor', 'Doctor'], ['doctor', 'DOCTOR'], ['the Doctor', 'Doctor'], ['Doctor.', 'Doctor'], ['Junior Doctor', 'Doctor'], ['GP', 'Doctor'], ['Dr', 'Doctor'], ['Emergency Physician', 'Doctor'],
  ['Patient', 'Patient'], ['Patient\'s carer', 'Carer'], ['Carer', 'Caregiver'], ['Ward Nurse', 'Nurse'], ['Candidate (Nurse)', 'Nurse'], ['Mum', 'Mother'], ['Community Pharmacist', 'Pharmacist']];
const no = [['Doctor', 'Patient'], ['Nurse', 'Doctor'], ['Patient', 'Patient\'s mother'], ['Patient', 'Carer'], ['Parent', 'Patient'], ['Pharmacist', 'Nurse'], ['', 'Doctor'], ['Doctor', ''], ['none', 'Doctor'], ['Candidate', 'Doctor'], ['Ward Nurse', 'Ward Doctor']];
assert(yes.every(([a, b]) => X.roleAgrees(a, b) && X.roleAgrees(b, a)), 'the same role, however each of the two wrote it: ' + yes.filter(([a, b]) => !(X.roleAgrees(a, b) && X.roleAgrees(b, a))).map((p) => p.join(' / ')).join('; '));
assert(no.every(([a, b]) => !X.roleAgrees(a, b) && !X.roleAgrees(b, a)), 'another role — or none to go by — is not: ' + no.filter(([a, b]) => X.roleAgrees(a, b) || X.roleAgrees(b, a)).map((p) => p.join(' / ')).join('; '));

// ---------------- its rules and its message ----------------
const rules = X.headRules(null);
assert(/^WHICH ROLE\. /.test(rules) && /YOU play that role: the one the card is written for and whose tasks it lists/.test(rules) && /The FIRST line of this reply is exactly "ROLE: " plus that role as the card names it/.test(rules) && /reply with the single line "ROLE: none"/.test(rules), 'the head start\'s rules: no role is named — the model reads it off the card, plays it, and names it on the reply\'s first line');
assert(!/You are playing the (?:Doctor|Patient|Nurse)\b/.test(rules) && /You are playing the character in a spoken role-play practice/.test(rules) && /The user plays the other party in the conversation \(the doctor or nurse for a patient's, relative's or carer's card; the patient, or the relative or carer the card describes, for a doctor's or nurse's card\)/.test(rules), '… "the character" stands for it in the turn\'s own rules, and the other party follows from the card');
assert(/HOW IT RUNS\./.test(rules) && /Stay in character the whole time/.test(rules) && /one to three sentences a turn/.test(rules) && /"\[The role play begins …\]" asks for your opening line/.test(rules) && /\[End of role play\]/.test(rules) && /BRIEFING:\n\(not written yet — work from the card's photo\)$/.test(rules), '… which are a turn\'s own, word for word: the line is thought through exactly as it would be after the look');
assert(!/A first look read the role/.test(rules), 'asked for beside the look: nothing has been read off the card yet');
const rules2 = X.headRules({ role: 'Doctor', setting: 'Medical ward in a hospital', task: 'Advise the patient about going home' });
assert(/A first look read the role as "Doctor"\. /.test(rules2) && /a first look read it as: SETTING Medical ward in a hospital — first task: Advise the patient about going home\)$/.test(rules2), 'asked for while a line is still being read (the look is back): what the look read goes along');
S.sceneCharacter = 'Calm GP in her 40s.';
assert(/VOICE NOTES for your character: Calm GP in her 40s\./.test(X.headRules(null)), 'the voice notes apply to it like to any turn');
S.sceneCharacter = '';
const msgs = X.headMessages({ b64: 'QUJD' }, 5);
assert(msgs.length === 1 && msgs[0].role === 'user' && msgs[0].content.length === 3 && msgs[0].content[1].type === 'image' && msgs[0].content[1].source.data === 'QUJD' && !JSON.stringify(msgs).includes('cache_control'), 'its one message: the card\'s photo between two lines of text — nothing marked for the cache (no later request shares its opening)');
assert(/^\[The role play begins\. First the line "ROLE: " plus the role you play, as the card names it\. Then, on the next line, open the conversation with your first line in that role/.test(msgs[0].content[2].text) && /\n\n\[Elapsed 0:00 of about 5 minutes\.\]$/.test(msgs[0].content[2].text), '… the app\'s opening cue, asking for the ROLE line first, and the clock');

// ---------------- its reply, read as it streams ----------------
const feed = (chunks) => { const f = { head: { raw: '', read: false, ok: false, role: '', skip: 0 }, text: '', c: null }; const seen = []; for (const ch of chunks) { f.head.raw += ch; seen.push(X.headText(f) ? f.text : null); } return { f, seen }; };
let r = feed(['RO', 'LE: Doc', 'tor', '\n', 'Good mor', 'ning. I am Dr Lee.']);
assert(r.seen.slice(0, 4).every((x) => x === null) && r.seen[4] === 'Good mor' && r.seen[5] === 'Good morning. I am Dr Lee.' && r.f.head.role === 'Doctor' && r.f.head.ok, 'the reply as it streams: nothing to show until its ROLE line is whole and the line behind it has begun; then the line, the ROLE line taken off (' + JSON.stringify(r.seen) + ')');
r = feed(['ROLE: Patient\nHello doctor. They said I can go home today.']);
assert(r.seen[0] === 'Hello doctor. They said I can go home today.' && r.f.head.role === 'Patient', 'in one piece');
r = feed(['\n\n**ROLE:** Carer.\n\nHello, I am his daughter.']);
assert(r.f.head.ok && r.f.head.role === 'Carer' && r.f.text === 'Hello, I am his daughter.', 'written with a blank line before it, bold, a full stop: still the ROLE line (' + r.f.head.role + ')');
r = feed(['ROLE: none']);
assert(r.seen[0] === null && !r.f.head.read, '"ROLE: none" with nothing after it: nothing to show (the reply ends without a line, which is a failed line)');
r = feed(['ROLE: none\n']);
assert(r.f.head.read && !r.f.head.ok && r.f.text === '', '"ROLE: none": no role-play card in the photo — no line');
r = feed(['Good morning. I am Dr Lee, one of the doctors on the ward, and I hear that you are going home today.', ' How do you feel about that?']);
assert(r.f.head.read && !r.f.head.ok && r.f.text === '' && r.seen.every((x) => x === null), 'a reply that opens with the spoken line itself, no ROLE line: the role cannot be checked — never shown');
r = feed(['Hello doctor.\nI feel weak.']);
assert(r.f.head.read && !r.f.head.ok && r.f.text === '', '… also when its first line is short');

// ---------------- a card's first line, remembered ----------------
{
  const list = [], P = { role: 'Patient', setting: 'Medical ward in a hospital', task: 'Explain that you are very worried about going home as you still' }, D = { role: 'Doctor', setting: 'Medical ward in a hospital', task: 'Advise the patient about going home and arrange a follow-up chest' };
  X.openerKeep(list, P, null, 'Hello doctor.', 'high', 'claude-fable-5-2', 1);
  X.openerKeep(list, D, null, 'Good morning. I am Dr Lee.', 'high', 'claude-fable-5-2', 2);
  const P2 = { role: 'Patient', setting: 'Medical ward in a hospital', task: 'Explain that you are very worried about going home as you still' };
  assert(X.openerFor(list, P2, 'high', 'claude-fable-5-2').text === 'Hello doctor.' && X.openerFor(list, D, 'high', 'claude-fable-5-2').text === 'Good morning. I am Dr Lee.', 'a card back in view: the line it opened with earlier in the session — each card its own, though the two share setting and layout');
  assert(!X.openerFor(list, P2, 'max', 'claude-fable-5-2') && !X.openerFor(list, P2, 'high', 'claude-fable-6'), '… only when it would be thought through by the same model at the same effort now');
  assert(!X.openerFor(list, { role: 'Nurse', setting: 'Outpatient clinic', task: 'Explain to the patient how to use the new inhaler' }, 'high', 'claude-fable-5-2') && !X.openerFor(list, { role: 'Patient', setting: 'Suburban clinic', task: 'Ask the doctor about your knee and the tablets you were given' }, 'high', 'claude-fable-5-2'), 'a card that was not played, or another card of the same role: none');
  assert(!X.openerFor(list, { role: 'Patient', setting: '', task: '' }, 'high', 'claude-fable-5-2'), 'a card recognised only by the answer (no setting, no task read): nothing to tell it by — none');
  X.openerKeep(list, P2, null, 'Morning, doctor.', 'high', 'claude-fable-5-2', 3);
  assert(list.length === 2 && X.openerFor(list, P, 'high', 'claude-fable-5-2').text === 'Morning, doctor.', 'another go at a card ("I\'m ready") brings a fresh line, which takes the place of the remembered one');
  for (let i = 0; i < 12; i++) X.openerKeep(list, { role: 'Role' + i, setting: 'Setting number ' + i, task: 'Task words for the card number ' + i + ' alpha beta' }, null, 'Line ' + i, 'high', 'm', 10 + i);
  assert(list.length === X.OPENERS_MAX, 'no more than ' + X.OPENERS_MAX + ' are kept');
  X.openerKeep(list, null, null, 'x', 'high', 'm', 99); X.openerKeep(list, P, null, '', 'high', 'm', 99);
  assert(list.length === X.OPENERS_MAX, 'nothing is kept without a card or without a line');
}

// ---------------- what a switch took ----------------
{
  const t = { t0: 10000, rest: 10450, back: 11700, open: 11710, asked: 10460, first: 12900, shown: 13200, head: 'head start', fast: true, role: 'Doctor' };
  assert(X.switchText(t) === 'card → line 3.2 s (at rest 0.5 · recognised 1.7 · first word 2.9) · head start · fast mode' || X.switchText(t) === 'card → line 3.2 s (at rest 0.4 · recognised 1.7 · first word 2.9) · head start · fast mode', 'a switch in a line: ' + X.switchText(t));
  assert(/^Doctor — card → line 3\.2 s/.test(X.switchText(t, true)), 'with the role in front for the diagnostics');
  assert(X.switchText({ t0: 5000, rest: 0, back: 0, open: 5000, asked: 5000, first: 0, shown: 5000, head: 'from memory', fast: false }) === 'card → line 0.0 s · from memory', 'a remembered first line: ' + X.switchText({ t0: 5000, rest: 0, back: 0, first: 0, shown: 5000, head: 'from memory', fast: false }));
  assert(X.switchText({ t0: 5000, rest: 5400, back: 6900, first: 0, shown: 0, head: '', fast: false }) === 'card → line … (at rest 0.4 · recognised 1.9)', 'before the line is up');
}

// ---------------- the page's own wiring ----------------
assert((html.match(/body\.speed = 'fast'/g) || []).length === 2 && /if \(fastWanted\(first\)\) body\.speed = 'fast';/.test(html) && /if \(fastWanted\(true\)\) body\.speed = 'fast';/.test(html), 'the speed goes into a request at two places only: a line of the role play (the first, unless every line is asked for) and the head start (which is a first line)');
assert(!/speed: 'fast'/.test(html) && !/fast-mode-2026/.test(html), 'no request is built with it outright, and no beta header (Fable 5.2 needs none)');
const door = pick('  async function claudeFetch(', '  // ---------- DOM ----------');
assert(/if \(body\.speed && !fastOpen\(model, Date\.now\(\)\)\) delete body\.speed;/.test(door), 'the one door: fast mode is not asked for while it rests for the model in force');
assert(/if \(body\.speed && FAST_STATUS\.includes\(res\.status\)\) \{[\s\S]{0,700}delete body\.speed; tries--; continue;/.test(door), '… and a fast request turned down goes again at once at standard speed, without counting as a try of the model');
assert(door.indexOf('FAST_STATUS.includes(res.status)') < door.indexOf('modelRefused(model, res.status, err)'), '… before the model itself is called into question: a refusal of fast mode never steps back from the model');
assert(/if \(res\.ok\) \{ modelWorked\(model\); if \(down\) fastDown\(model, down\); return res; \}/.test(door), '… and fast mode rests only when the same request then got through at standard speed');
const run = pick('  async function lineRun(', '  // the first word of a line is in');
assert(/if \(u\.speed\) f\.fast = u\.speed === 'fast';/.test(run) && (run.match(/\* \(f\.fast \? FAST_PRICE : 1\)/g) || []).length === 2, 'the cost of a line: at the speed its own usage reports, input and output both');
const go = pick('  function headStartGo(', '  // let go: nobody will take it over');
assert(/output_config: \{ effort \}/.test(go) && /const effort = convoEffortNow\(\);/.test(go) && /max_tokens: convoTokens\(effort, 1\)/.test(go) && /lineRun\(f, body\);/.test(go), 'the head start runs at the role play\'s own effort, with its allowance, through the same request code as any line');
const snapGo = pick('  function snapGo(', '  function snapProceed(');
assert(/if \(frame\.novel && headStartDue\(frame\)\) headStartGo\(frame, null, 'look'\);\s*\n\s*roleCardCheck\(/.test(snapGo) && (snapGo.match(/headStartAfter\(frame\)/g) || []).length === 2, 'it is asked for in the same moment as the quick look, and settled when the look is back — whether the look answered or failed');
const due = pick('  function headStartDue(', '  function headStartGo(');
assert(/S\.convoHead === false/.test(due) && /S\.answersOnly/.test(due) && /heldByVoice/.test(due) && /roleLock\.kind !== 'role'/.test(due) && /openerLike\(frame\.fine\)/.test(due) && /headBudgetTake\(headBudget, Date\.now\(\)\)/.test(due), 'only under a role lock; not when switched off, in Answers only, under "Lens, hold", or for a picture whose first line is remembered; and only within the meter');
const start = pick('  function startConvo(', '  const convoBegin =');
assert(/const f = again \|\| op \? null : headStartTake\(roleLock\.frame, role\);/.test(start) && /const c = convo, op = again \? null : openerFor\(openers, roleLock\.card, convoEffortNow\(\), S\.model\);/.test(start), 'the head start reaches the screen at one place only: startConvo — after the look has said "a new card" — and "I\'m ready" (another go) takes neither it nor a remembered line');
assert(/startConvo\(true\)/.test(pick('  function handleUtterance(', '  // ---------- ')) || (html.match(/startConvo\(true\)/g) || []).length === 2, '"I\'m ready", plain or after "Lens": another go, a fresh line (' + (html.match(/startConvo\(true\)/g) || []).length + ' places)');
assert(/if \(scene\) \{ const lead = headStart && headStart\.frame === frame \? Date\.now\(\) - headStart\.at : 0; if \(lead < BRIEF_AFTER_MS\) await new Promise/.test(html), 'the briefing goes onto the wire 400 ms after the first line was asked for — a head start has had that lead already');
console.log(process.exitCode ? 'HEAD START FAILED' : 'HEAD START PASSED');
