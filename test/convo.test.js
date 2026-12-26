// Unit test of the live role play's pieces, extracted from index.html: who plays whom, the rules for a turn, the
// message list with its clock note, the app's own cues (the start, a silence after a line was read), when the next
// line follows by itself, which line was never said, and the spoken ways in and out ("I'm ready" for another go,
// "Lens, next", "end role play"). The read-along itself (which words read the line) is test/readalong.test.js.
// Run: node test/convo.test.js
const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const pick = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); if (a < 0 || b < 0) throw new Error('could not locate ' + from); return html.slice(a, b); };
const code = pick('  const normWord =', '  // The text as phrases') + pick('  const oneOff =', '  function feedReader(') + pick('  const sayWord =', '  // ----- the live role play') +
  pick('  function convoRules(', '  const DIGEST_RULES =') +
  pick('  let convo = null;', '  function startConvo(') +
  pick('  const convoKnown =', '  // What was heard, against the line on screen') +
  pick('  function convoUnsaid(', '  function convoSend(') +
  pick('  function convoCarryOnDue(', '  function convoCarryOn(') +
  pick('  const lineText =', '  // The reply takes the screen') +
  pick('  function convoMessages(', '  async function convoRequest(') +
  pick('  function convoTranscript(', '  function endConvo(') +
  pick('  function parseCommand(', '  function handleUtterance(');
const make = (S) => new Function('S', code + '; return { convoRules, counterpartOf, convoMessages, parseCommand, READY_RE, START_CUE, CARRY_CUE, isCue, lineText, convoTranscript, convoCarryOnDue, convoUnsaid, convoKnown, convoReadOut, newLine, CARRY_SOLO_MS, CARRY_DUO_MS, CARRY_LEFT_MS, setConvo: (c) => { convo = c; } };')(S);
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };

// who plays whom: the model is the card's role, the user the other party
const S = { sceneCharacter: '', convoMinutes: 5 };
const X = make(S);
assert(/^the patient/.test(X.counterpartOf('Doctor')) && /^the patient/.test(X.counterpartOf('Nurse')) && /^the patient/.test(X.counterpartOf('GP')), 'a doctor\'s or nurse\'s card: the user is the patient');
assert(/^the doctor or nurse/.test(X.counterpartOf('Patient')) && /^the doctor or nurse/.test(X.counterpartOf('Carer')) && /^the doctor or nurse/.test(X.counterpartOf('Relative')), 'a patient\'s, carer\'s or relative\'s card: the user is the doctor or nurse');

// the rules for a turn
const c = { role: 'Patient', counterpart: X.counterpartOf('Patient'), brief: '**Setting:** Medical ward\n**Tasks:**\n- Explain that you are worried about going home', history: [], startedAt: Date.now() };
const rules = X.convoRules(c);
assert(/You are playing the Patient/.test(rules) && /The user plays the doctor or nurse/.test(rules), 'rules: the model is the Patient, the user the doctor');
assert(/Stay in character/.test(rules) && /one to three sentences a turn/.test(rules), 'rules: in character, conversational turns, not a speech');
assert(/Ask for more information/.test(rules) && /two or three realistic worries or objections/.test(rules), 'rules: asks for information, raises two or three worries');
assert(/\[End of role play\]/.test(rules) && /final exchange/.test(rules), 'rules: the clock and the closing line');
assert(/never give the user feedback/.test(rules) && /never mention being an AI/.test(rules), 'rules: no feedback, no breaking character');
assert(/BRIEFING:\n\*\*Setting:\*\* Medical ward/.test(rules), 'rules: the briefing is in the prompt');
assert(!/VOICE NOTES/.test(rules), 'rules: no voice notes when none are set');
assert(/put on a phone screen as the Patient's next line and is usually READ ALOUD/.test(rules) && /what the microphone heard from the other party/.test(rules), 'rules: the lines are read out from the screen; the user\'s turn is what was heard from the other party');
assert(/"\[The role play begins …\]" asks for your opening line/.test(rules) && /"\[No reply was heard …\]" means nobody answered your last line — carry on yourself/.test(rules) && /without repeating the last line and without remarking on the silence/.test(rules), 'rules: what the app\'s two cues mean');
S.sceneCharacter = 'Nervous, speaks quickly.';
assert(/VOICE NOTES for your character: Nervous, speaks quickly\./.test(X.convoRules(c)), 'rules: the voice notes from settings are passed on');
S.sceneCharacter = '';

// the messages: the card's photo opens, the dialogue follows, the user's words last with the clock
c.frame = { b64: 'AAAA' };
c.history = [{ role: 'user', text: '[I am ready. Open…]' }, { role: 'assistant', text: 'Hello doctor.' }];
X.setConvo({ startedAt: Date.now() - 42 * 1000, ended: false });
let m = X.convoMessages(c, 'Good morning, how are you feeling?');
assert(m.length === 5 && m[0].role === 'user' && m[0].content.some((b) => b.type === 'image' && b.source.data === 'AAAA') && /This is the role card/.test(m[0].content[0].text), 'messages: the role card\'s photo opens the conversation');
assert(m[1].role === 'assistant' && /I am the Patient/.test(m[1].content), 'messages: the model\'s standing answer follows');
assert(m[2].role === 'user' && m[3].role === 'assistant' && m[3].content === 'Hello doctor.', 'messages: the dialogue so far');
assert(m[4].role === 'user' && /^Good morning, how are you feeling\?\n\n\[Elapsed 0:42 of about 5 minutes\.\]$/.test(m[4].content), 'messages: the user\'s words with the clock (' + JSON.stringify(m[4].content) + ')');
assert(m[0].content.find((b) => b.type === 'image').cache_control, 'messages: the card image is cache-marked');
X.setConvo({ startedAt: Date.now() - 4 * 60 * 1000 - 10 * 1000, ended: false });
m = X.convoMessages(c, 'ok');
assert(/\[Elapsed 4:10 of 5 minutes — the time is nearly up; steer towards a natural close\.\]/.test(m[4].content), 'clock: at 4:10 of 5 the close is steered (' + m[4].content + ')');
X.setConvo({ startedAt: Date.now() - 5 * 60 * 1000 - 3 * 1000, ended: false });
m = X.convoMessages(c, 'ok');
assert(/this is the final exchange: close the conversation and end with "\[End of role play\]"/.test(m[4].content), 'clock: at 5:03 of 5 the final exchange is called (' + m[4].content + ')');
S.convoMinutes = 8;
X.setConvo({ startedAt: Date.now() - 5 * 60 * 1000 - 3 * 1000, ended: false });
m = X.convoMessages(c, 'ok');
assert(/\[Elapsed 5:03 of about 8 minutes\.\]/.test(m[4].content), 'clock: the length comes from settings (' + m[4].content + ')');
S.convoMinutes = 5;
c.frame = null;
m = X.convoMessages(c, 'ok');
assert(m[0].content.length === 1 && m[0].content[0].type === 'text', 'messages: no photo when the card\'s frame is gone (memory replay)');

// the clock runs from the first words, not from the card: until then it stands at 0:00
X.setConvo({ startedAt: 0, ended: false });
m = X.convoMessages(c, X.START_CUE('Patient'));
assert(/^\[The role play begins\. Open the conversation with your first line as the Patient[^\]]*\]\n\n\[Elapsed 0:00 of about 5 minutes\.\]$/.test(m[m.length - 1].content), 'the opening cue, with the clock not yet running (' + JSON.stringify(m[m.length - 1].content) + ')');

// the app's own cues: recognised as such — alone, never with words after them
assert(X.isCue(X.START_CUE('Doctor')) && X.isCue(X.CARRY_CUE) && X.isCue('[I am ready. Open the conversation…]'), 'cues: the start, the silence after a line (and the start cue of older transcripts)');
assert(!X.isCue('Good morning.') && !X.isCue(X.CARRY_CUE + ' Good morning.') && !X.isCue('[sighs] I do not know.') && !X.isCue('') && !X.isCue(null), 'cues: words are not a cue, nor a cue with words after it');
// the end marker is not part of the line — whole, or still arriving
assert(X.lineText('Thank you, doctor. [End of role play]') === 'Thank you, doctor.' && X.lineText('Thank you, doctor. [End of ro') === 'Thank you, doctor.' && X.lineText('Thank you, doctor. [') === 'Thank you, doctor.' && X.lineText('  Yes.  ') === 'Yes.', 'the line without the end marker, whole or half-arrived');
// the saved transcript: what was heard and the role's lines, without the cues
const tr = X.convoTranscript({ role: 'Patient', counterpart: X.counterpartOf('Patient'), history: [{ role: 'user', text: X.START_CUE('Patient') }, { role: 'assistant', text: 'Hello doctor.' }, { role: 'user', text: 'How are you feeling?' }, { role: 'assistant', text: 'Weak.' }, { role: 'user', text: X.CARRY_CUE }, { role: 'assistant', text: 'And worried.' }] });
assert(tr === 'Patient: Hello doctor.\nHeard (the doctor or nurse): How are you feeling?\nPatient: Weak.\nPatient: And worried.', 'transcript: heard / the role\'s lines, the cues left out (' + JSON.stringify(tr) + ')');

// when the next line follows by itself: the line read and nobody answering
const now = 5000000;
const read = (text, pos, at) => { const ln = X.newLine(text); ln.pos = pos; ln.hits = pos; ln.lastAt = at; ln.settled = true; return ln; };
const LONG = 'I have been coughing for two weeks, doctor, and it keeps me awake at night.';   // 15 words
let cc = { line: read(LONG, 15, now - 1500), lineNo: 1, otherLine: -9, soloRun: 0, heardAt: now - 1500, failedAt: 0, closing: 0 };
assert(!X.convoCarryOnDue(cc, 'done', now - 1500 + X.CARRY_SOLO_MS - 100) && X.convoCarryOnDue(cc, 'done', now - 1500 + X.CARRY_SOLO_MS + 50), 'carry on: alone, ' + X.CARRY_SOLO_MS + ' ms of silence after the line was read');
cc.otherLine = 0;
assert(!X.convoCarryOnDue(cc, 'done', now + 2000) && X.convoCarryOnDue(cc, 'done', now - 1500 + X.CARRY_DUO_MS + 50), 'carry on: the other party has been answering — they get ' + X.CARRY_DUO_MS + ' ms first');
cc.lineNo = 2;
assert(!X.convoCarryOnDue(cc, 'done', now) && X.convoCarryOnDue(Object.assign({}, cc, { lineNo: 3 }), 'done', now), 'carry on: two lines without an answer and the pace is the solo one again');
cc = { line: read(LONG, 15, now - 1500), lineNo: 1, otherLine: -9, soloRun: 0, heardAt: now - 1500, failedAt: 0, closing: 0 };
cc.line.asked = true; assert(!X.convoCarryOnDue(cc, 'done', now + 9000), 'carry on: once per line'); cc.line.asked = false;
cc.line.settled = false; assert(!X.convoCarryOnDue(cc, 'done', now + 9000), 'carry on: not for a line still arriving'); cc.line.settled = true;
cc.closing = now; assert(!X.convoCarryOnDue(cc, 'done', now + 9000), 'carry on: not after the closing line'); cc.closing = 0;
cc.failedAt = now + 8000; assert(!X.convoCarryOnDue(cc, 'done', now + 9000) && X.convoCarryOnDue(cc, 'done', now + 12100), 'carry on: after a failed request, a moment\'s wait');
cc.failedAt = 0;
assert(!X.convoCarryOnDue(cc, 'unread', now + 60000), 'carry on: never for a line nobody began to read');
cc.line.pos = 10;
assert(!X.convoCarryOnDue(cc, 'reading', now), 'carry on: not while the line is being read…');
cc.soloRun = 1;
assert(X.convoCarryOnDue(cc, 'reading', now) && !X.convoCarryOnDue(Object.assign({}, cc, { line: read(LONG, 8, now) }), 'reading', now), '…unless reading alone is under way: then the next line is fetched once the line is well past its middle (10 of 15, not 8)');
assert(!X.convoCarryOnDue(Object.assign({}, cc, { otherLine: 0 }), 'reading', now), '…and never ahead when the other party has been answering');
cc.soloRun = 0; cc.heardAt = now; cc.line.lastAt = now;
assert(!X.convoCarryOnDue(cc, 'left', now + X.CARRY_LEFT_MS - 100) && X.convoCarryOnDue(cc, 'left', now + X.CARRY_LEFT_MS + 100) && !X.convoCarryOnDue(Object.assign({}, cc, { line: read(LONG, 5, now) }), 'left', now + 60000), 'carry on: a line given up past its middle, after ' + X.CARRY_LEFT_MS + ' ms of nothing at all');

// which line was never said: read out, a line not begun before the other party spoke again leaves the dialogue
const hist = () => [{ role: 'user', text: X.START_CUE('Patient') }, { role: 'assistant', text: 'Hello doctor.' }, { role: 'user', text: 'How long has it been?' }, { role: 'assistant', text: LONG }];
const unreadLine = () => { const ln = X.newLine(LONG); ln.settled = true; return ln; };
S.convoReader = true;
cc = { line: unreadLine(), history: hist(), turns: 2, reads: 0, proof: 0, dropped: 0 };
let u = X.convoUnsaid(cc, 'And is it getting worse?');
assert(u === 'How long has it been? And is it getting worse?' && cc.history.length === 2 && cc.turns === 1 && cc.line.unsaid && cc.dropped === 1, 'unsaid: the line nobody read is gone from the dialogue, their two remarks are one turn (' + JSON.stringify(u) + ')');
assert(X.convoUnsaid(cc, 'Hello?') === 'Hello?' && cc.history.length === 2, 'unsaid: only once per line');
cc = { line: unreadLine(), history: hist().slice(0, 2), turns: 1, reads: 0, proof: 0, dropped: 0 };
cc.line.text = 'Hello doctor.';
u = X.convoUnsaid(cc, 'Good morning, I am Dr Lee.');
assert(u === 'Good morning, I am Dr Lee.' && cc.history.length === 0, 'unsaid: an opening line never read goes with its cue — the other party spoke first (' + JSON.stringify(u) + ')');
cc = { line: read(LONG, 15, now), history: hist(), turns: 2, reads: 1, proof: 1, dropped: 0 };
assert(X.convoUnsaid(cc, 'I see.') === 'I see.' && cc.history.length === 4, 'unsaid: a line that was read out stays');
cc = { line: unreadLine(), history: hist(), turns: 2, reads: 0, proof: 0, dropped: 0 };
assert(X.convoUnsaid(cc, X.CARRY_CUE) === X.CARRY_CUE && cc.history.length === 4, 'unsaid: a cue of the app\'s own never drops a line');
cc.line.settled = false;
assert(X.convoUnsaid(cc, 'I see.') === 'I see.' && cc.history.length === 4, 'unsaid: nor is a line still arriving dropped');
S.convoReader = null;
cc = { line: unreadLine(), history: hist(), turns: 2, reads: 0, proof: 0, dropped: 0 };
assert(X.convoUnsaid(cc, 'I see.') === 'I see.' && cc.history.length === 4 && !X.convoKnown(cc), 'unsaid: where the lines are not known to be read out, every line shown counts as said');
cc.proof = 1; cc.reads = 1;
assert(X.convoKnown(cc) && !X.convoReadOut(cc), 'learned: one line of some length read out — a reading is taken at its word, lines are not yet dropped');
cc.proof = 2; cc.reads = 2;
assert(X.convoReadOut(cc) && X.convoUnsaid(cc, 'I see.') === 'How long has it been? I see.', 'learned: two — a line never begun is never said');
S.convoReader = true;
assert(!X.convoReadOut({ reads: 0, proof: 0, dropped: 2 }) && X.convoReadOut({ reads: 0, proof: 0, dropped: 1 }) && X.convoReadOut({ reads: 1, proof: 0, dropped: 5 }), 'learned on the phone, but two lines dropped and none read in this role play: it stops dropping');
S.convoReader = null;

// the spoken way to ANOTHER go (the first one starts by itself): plain "I'm ready" (no wake word) in its common shapes; and not just anything
const ready = ['I\'m ready', 'im ready', 'I am ready.', 'Okay, I\'m ready', 'Ready', 'ready!', 'We\'re ready', 'Let\'s start', 'let\'s begin', 'Start the role play', 'start roleplay'];
for (const t of ready) assert(X.READY_RE.test(t), 'ready: ' + JSON.stringify(t));
const notReady = ['I\'m ready to go home', 'Are you ready?', 'ready for the next page', 'I am not ready', 'the patient is ready'];
for (const t of notReady) assert(!X.READY_RE.test(t), 'not ready: ' + JSON.stringify(t));
// with the wake word: a command of its own
assert(X.parseCommand('Lens, I\'m ready').kind === 'ready' && X.parseCommand('Lens ready').kind === 'ready' && X.parseCommand('Lens, start the role play').kind === 'ready', 'command: "Lens, I\'m ready" / "Lens, start the role play"');
assert(X.parseCommand('Lens, end the role play').kind === 'endplay' && X.parseCommand('Lens, stop role play').kind === 'endplay' && X.parseCommand('Lens, finish roleplay').kind === 'endplay', 'command: "Lens, end the role play"');
assert(X.parseCommand('Lens, next').kind === 'next' && X.parseCommand('Lens, stop').kind === 'stop', 'command: "Lens, next" and "Lens, stop" still themselves');
assert(X.parseCommand('Lens, what is the dose').kind === 'question', 'command: a question is still a question');
assert(X.parseCommand('I\'m ready') === null, 'command: plain "I\'m ready" is not a command (handled by the utterance: another go at a card whose role play is over)');
console.log(process.exitCode ? 'CONVO FAILED' : 'ALL TESTS PASSED');
