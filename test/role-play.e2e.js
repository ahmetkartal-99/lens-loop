// Needs playwright. Run: node test/role-play.e2e.js
// The role play as the author asked for it on Dec 26: "make sure my current paragraph I should read from stays on
// until I am done reading it from my screen 100% … recognize different tasks (eg switching between being a patient and
// a doctor) when given automatically without me needing to tap on the phone … start the role play without me needing
// to say 'I am ready'". The real page runs with a camera this test switches (card 1 = a Patient card, card 2 = a
// Doctor card, a multiple-choice question, the desk), a dictation engine that says what the test tells it to
// (window.__say: partial transcripts and finished stretches, as the phone's engine delivers them) and a fake
// Claude endpoint for the quick look, the briefings and the role play's turns.
//   A. Two people: the lines are READ OUT. Reading is nobody's turn; the line stays until it has been read to its
//      end, also when the other party talks into it and the next line is ready; what the other party says brings the
//      next line; a line nobody read is not part of the dialogue; another card in the middle of the role play
//      switches by itself (after the line being read); a question switches too — nothing tapped, nothing commanded,
//      and the 25-second "nothing changes while you talk" hold never in the way.
//   B. Alone: nobody answers — the next line follows by itself once the line was read, and from the second such line
//      on it is fetched while the current one is still being read; the model's closing line stays until it is read.
//   C. The lines are NOT read out (they are answered in one's own words): everything said is a turn as before, also
//      when it takes up the line's own words — inside a sentence, or as its opening words reflected back.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html' : p.endsWith('.js') ? 'application/javascript' : 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
const sse = (text) => {
  const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('message_start', { type: 'message_start', message: { usage: { input_tokens: 900 } } }) +
    ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
    ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }) +
    ev('content_block_stop', { type: 'content_block_stop', index: 0 }) +
    ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 30 } }) +
    ev('message_stop', { type: 'message_stop' });
};
const textOf = (content) => content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const sysText = (sys) => (Array.isArray(sys) ? sys.map((b) => b.text).join('\n') : String(sys || ''));
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };

const CARDS = {
  card1: { role: 'Patient', line: 'CARD | Patient | Medical ward in a hospital | Explain that you are very worried about going home as you still' },
  card2: { role: 'Doctor', line: 'CARD | Doctor | Medical ward in a hospital | Advise the patient about going home and arrange a follow-up chest' },
};
const BRIEFS = {
  Patient: 'ANSWER: Worried about going home\nROLE: Patient\n\n**Setting:** Medical ward in a hospital.\n**Talking to:** the doctor on the ward round.\n**Background:** A 54-year-old admitted with pneumonia, told they can go home today; still weak and scared to go home.\n**Tasks:**\n- Explain that you are very worried about going home\n- Ask what to look out for\n- Ask about the antibiotics\n- Agree to a follow-up\n\n*The role play starts by itself — the Patient\'s lines follow, one at a time.*',
  Doctor: 'ANSWER: Discharge advice after pneumonia\nROLE: Doctor\n\n**Setting:** Medical ward in a hospital.\n**Talking to:** the patient, 54, going home today after pneumonia.\n**Background:** Admitted five days ago; improving; discharge today with oral antibiotics.\n**Tasks:**\n- Advise the patient about going home\n- Explain what to look out for\n- Arrange a follow-up chest X-ray\n- Reassure about recovery\n\n*The role play starts by itself — the Doctor\'s lines follow, one at a time.*',
};
const MCQ = 'ANSWER: C) Pneumonia\n\nThe findings fit a lobar pneumonia.';

// One page with its camera, its dictation engine and its Claude: reply(role, lastUserText, turnNo) gives the role's line.
async function harness(port, startScene, reply, settings) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.route('https://api.anthropic.com/v1/models**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"has_more":false}' }));   // the page's look at Anthropic's model list stays off the network: an empty list, so the built-in model answers
  const page = await ctx.newPage();
  const h = { browser, page, errors: [], main: [], looks: [], turns: [], scene: startScene, locked: '' };
  page.on('pageerror', (e) => h.errors.push(String(e)));
  await ctx.addInitScript(([scene, extra]) => {
    // quietSec is left at its default (25 s): the "nothing changes while you talk" hold is in force all through
    if (!localStorage.getItem('lensloop.settings')) localStorage.setItem('lensloop.settings', JSON.stringify(Object.assign({ v: 3, interval: 5, saveKey: true, saveAudio: false, key: 'sk-ant-test-0000', sttEngine: 'phone', convoPause: 0.6 }, extra || {})));
    class FakeSR {
      constructor() { this.continuous = false; this.interimResults = true; }
      start() { window.__say = (text, final) => { const results = [[{ transcript: text }]]; results[0].isFinal = !!final; this.onresult && this.onresult({ resultIndex: 0, results }); }; }
      stop() { this.onend && this.onend(); } abort() { this.stop(); }
    }
    window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
    window.__scene = scene;
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480;
    const draw = () => {
      const g = cv.getContext('2d'), s = window.__scene;
      g.fillStyle = '#787878'; g.fillRect(0, 0, 640, 480);
      if (s === 'card1') { for (let y = 0; y < 480; y += 32) for (let x = 0; x < 640; x += 32) { g.fillStyle = ((x + y) / 32) % 2 ? '#c8c8c8' : '#3c3c3c'; g.fillRect(x, y, 32, 32); } }
      if (s === 'card2') { for (let y = 0; y < 480; y += 40) { g.fillStyle = (y / 40) % 2 ? '#e0e0e0' : '#202020'; g.fillRect(0, y, 640, 40); } }
      if (s === 'mcq') { for (let x = 0; x < 640; x += 40) { g.fillStyle = (x / 40) % 2 ? '#f0f0f0' : '#101010'; g.fillRect(x, 0, 40, 480); } }
    };
    draw(); setInterval(draw, 100);
    const vstream = cv.captureStream(10);
    const md = navigator.mediaDevices || (navigator.mediaDevices = {});
    md.getUserMedia = async (c) => {
      const tracks = [];
      if (!c || c.video) tracks.push(...vstream.getVideoTracks().map((t) => t.clone()));
      if (c && c.audio) { const ac = new AudioContext(); tracks.push(...ac.createMediaStreamDestination().stream.getAudioTracks()); }
      return new MediaStream(tracks);
    };
  }, [startScene, settings || null]);
  const fulfil = (route, opts) => route.fulfill(opts).catch(() => {});   // the page may have dropped the request meanwhile
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = JSON.parse(route.request().postData());
    const ut = textOf(body.messages[0].content), st = sysText(body.system);
    if (/haiku/.test(body.model)) {
      let answer;
      if (/SAME or DIFFERENT/.test(ut)) answer = 'DIFFERENT';
      else {
        const paired = /Answer about the SECOND photo/.test(ut), c = CARDS[h.scene];
        answer = h.scene === 'mcq' ? 'CHOICE' : !c ? 'NONE' : paired ? (c.role === h.locked ? 'SAME' : c.line.replace(/^CARD/, 'NEW')) : c.line;
        h.looks.push({ scene: h.scene, answer: answer.split(' |')[0], at: Date.now() });
      }
      return fulfil(route, { status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: answer }], usage: { input_tokens: 1500, output_tokens: 20 } }) });
    }
    const turn = /You are playing the (\w+) in a spoken role-play practice/.exec(st);
    if (turn) {
      const last = body.messages[body.messages.length - 1].content;
      const t = { role: turn[1], body, at: Date.now(), text: last, words: last.split('\n\n[Elapsed')[0] };
      h.turns.push(t);
      return fulfil(route, { status: 200, contentType: 'text/event-stream', body: sse(reply(turn[1], t.words, h.turns.length)) });
    }
    const role = /preparing a spoken role-play practice/.test(st) ? ((/you will play the (\w+);/.exec(ut) || [])[1] || '?') : '';
    if (role) { h.locked = role; h.main.push({ kind: 'role:' + role, at: Date.now() }); return fulfil(route, { status: 200, contentType: 'text/event-stream', body: sse(BRIEFS[role]) }); }
    h.main.push({ kind: 'normal:' + h.scene, at: Date.now() });
    return fulfil(route, { status: 200, contentType: 'text/event-stream', body: sse(h.scene === 'mcq' ? MCQ : 'ANSWER: An empty desk\n\nA grey surface, nothing to read.') });
  });
  h.mainKinds = () => h.main.map((m) => m.kind).join();
  h.status = () => page.evaluate(() => (document.getElementById('statusText') || {}).textContent || '');
  h.panel = () => page.evaluate(() => {
    const q = (s) => document.querySelector('#answerBody ' + s);
    return { line: (q('.convo-line') || {}).textContent || '', you: (q('.convo-you') || {}).textContent || '', end: (q('.convo-end') || {}).textContent || '',
      note: q('.convo-note') && !q('.convo-note').hidden ? q('.convo-note').textContent : '', who: (q('.convo-who') || {}).textContent || '',
      words: document.querySelectorAll('#answerBody .convo-line .w').length, read: document.querySelectorAll('#answerBody .convo-line .w.read').length,
      cur: (q('.convo-line .w.cur') || {}).textContent || '', dim: !!q('.convo-line.stale'), text: (document.getElementById('answerBody') || {}).textContent || '' };
  });
  h.say = (t, final) => page.evaluate(([t, f]) => window.__say(t, f), [t, !!final]);
  // a stretch of speech as the engine delivers it: the partial grows word by word, then the finished stretch
  h.speak = async (text, ms, upTo) => {
    const w = text.split(' '), n = upTo || w.length;
    for (let i = 1; i <= n; i++) { await h.say(w.slice(0, i).join(' '), false); await page.waitForTimeout(ms === undefined ? 200 : ms); }
    if (!upTo) await h.say(text, true);
  };
  h.go = async (s) => { h.scene = s; await page.evaluate((v) => { window.__scene = v; }, s); };
  h.sent = (re) => h.turns.filter((t) => re.test(t.words));
  h.settings = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('lensloop.settings') || '{}'); } catch (e) { return {}; } });
  h.notes = () => page.evaluate(() => { try { return ((JSON.parse(localStorage.getItem('lensloop.draft') || 'null') || {}).visuals || []).filter((v) => /^rp_/.test(v.id)).map((v) => v.text); } catch (e) { return []; } });
  h.until = (fn, arg, timeout) => page.waitForFunction(fn, arg, { timeout: timeout || 8000, polling: 50 }).then(() => true).catch(() => false);
  await page.goto(`http://127.0.0.1:${port}/index.html#key=sk-ant-test-0000`);
  await page.waitForTimeout(800);
  await page.click('#startBtn');
  return h;
}
const lineIs = (text) => [(t) => { const e = document.querySelector('#answerBody .convo-line'); return !!e && e.textContent === t; }, text];

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // ================= A. Two people, the lines read out =================
  {
    const P0 = 'Hello doctor. They said I can go home today, but I still feel so weak.';
    const R1 = 'Since the weekend. I get out of breath just walking to the bathroom, and I am scared it will get worse at home.';
    const R2 = 'No fever now, but I had one on Monday. Should I worry about that?';
    const R3 = 'It gave me a rash last time, doctor, all over my arms and my chest, and I could not sleep for two nights.';
    const D0 = 'Good morning. I am Dr Lee — I hear you are going home today.';
    const reply = (role, words) => role === 'Doctor' ? (/^\[The role play begins/.test(words) ? D0 : 'I see.')
      : /^\[The role play begins/.test(words) ? P0 : /^\[No reply was heard/.test(words) ? 'Doctor?' : /allergic/.test(words) ? R3 : /fever/.test(words) ? R2 : /How long/.test(words) ? R1 : 'Yes.';
    const h = await harness(port, 'card1', reply);
    const p = h.page;

    // --- 3) it starts by itself
    assert(await h.until(...lineIs(P0), 12000), 'A1. the Patient card in view: its briefing, then the Patient\'s first line — by itself');
    assert(h.mainKinds() === 'role:Patient' && h.turns.length === 1 && /^\[The role play begins\./.test(h.turns[0].words), 'A1. nothing was said and nothing tapped: one briefing, one opening line asked for (' + h.mainKinds() + '; ' + h.turns.length + ' turn)');
    let pn = await h.panel();
    assert(/stays until you have read it to the end/.test(pn.note) && pn.read === 0 && /scared to go home/.test(pn.text), 'A1. the line waits to be read out; the briefing stays below it (' + JSON.stringify(pn.note) + ')');

    // --- 1) the line read out: in two breaths, with a pause longer than the turn pause between them
    await h.speak('Hello doctor. They said I can go home today,');
    await p.waitForTimeout(1000);
    pn = await h.panel();
    assert(h.turns.length === 1, 'A2. the first half of the line read out, then a pause: reading is nobody\'s turn — nothing was sent (' + h.turns.length + ' turns)');
    assert(pn.line === P0 && pn.read === 9 && pn.cur === 'but' && !pn.dim, 'A2. the line stays; the words read are marked, the next one underlined (' + pn.read + ' of ' + pn.words + ' read, next "' + pn.cur + '")');
    assert(/reading 9\/15 — the line stays/.test(await h.status()), 'A2. the status says so (' + await h.status() + ')');
    await h.speak('but I still feel so weak.');
    await p.waitForTimeout(250);
    pn = await h.panel();
    assert(h.turns.length === 1 && pn.line === P0 && pn.read === 15, 'A2. the second half: read to its end, still nothing sent (' + pn.read + ' of ' + pn.words + ')');

    // --- the other party answers: THAT is a turn, sent the moment it is transcribed, and its reply is the next line
    await h.speak('How long have you felt like this?', 120);
    await p.waitForTimeout(150);
    let q = h.sent(/^How long have you felt like this\?$/);
    assert(q.length === 1 && Date.now() - q[0].at < 500 && h.sent(/^\[No reply was heard/).length === 0, 'A3. the other party\'s question went out at once — and no line was fetched for a silence that never was (' + h.turns.map((t) => JSON.stringify(t.words.slice(0, 24))).join(' ') + ')');
    assert(q[0].body.messages.length === 5 && q[0].body.messages[3].content === P0, 'A3. the line that was read out is in the dialogue (' + q[0].body.messages.length + ' messages)');
    assert(await h.until(...lineIs(R1), 4000), 'A3. the Patient\'s answer is the next line');
    assert(/Heard: How long have you felt like this\?/.test((await h.panel()).you), 'A3. what was heard stands above it');

    // --- 1) the other party talks INTO the reading: their words go out, the reply is ready — and waits
    await h.speak('Since the weekend. I get out of breath');
    await h.say('And I also have a fever.', true);
    await p.waitForTimeout(1800);
    q = h.sent(/^And I also have a fever\.$/);
    pn = await h.panel();
    assert(q.length === 1, 'A4. the other party spoke while the line was being read: their words went out (' + q.length + ')');
    assert(pn.line === R1 && pn.read === 8 && !pn.dim, 'A4. the reply is in, but the line being read STAYS (' + pn.read + ' of ' + pn.words + ' read)');
    assert(/the next line is ready — it follows when this one has been read/.test(pn.note) && /the next line waits until this one is read/.test(await h.status()), 'A4. the panel and the status say the next line is waiting (' + JSON.stringify(pn.note) + ')');
    await p.waitForTimeout(2500);   // a long breath in the middle of the line: it still stays
    assert((await h.panel()).line === R1, 'A4. …through a pause of several seconds in the middle of it');
    await h.speak('I get out of breath just walking to the bathroom, and I am scared it will get worse at home.', 110);
    assert(await h.until(...lineIs(R2), 3000), 'A4. read to its end: now the next line takes the screen');
    assert((await h.settings()).convoReader === true, 'A4. two lines read out: the phone has learned that the lines are read out here');

    // --- a line nobody read was never said: it leaves the dialogue when the other party speaks again
    await p.waitForTimeout(400);
    await h.say('One more thing, I am allergic to penicillin.', true);
    await p.waitForTimeout(300);
    q = h.sent(/^And I also have a fever\. One more thing, I am allergic to penicillin\.$/);
    assert(q.length === 1 && !q[0].body.messages.some((m) => m.content === R2) && q[0].body.messages.length === 7 && q[0].body.messages[5].content === R1, 'A5. the unread line is not in the dialogue; their two remarks go as one turn (' + (q[0] ? q[0].body.messages.length : 0) + ' messages)');
    assert(await h.until(...lineIs(R3), 4000), 'A5. and its reply is the line now');

    // --- 2) the Doctor card comes into view in the MIDDLE of the role play, while a line is being read out
    await h.speak(R3, 200, 6);                       // "It gave me a rash last" … he is reading
    const mainBefore = h.main.length;
    await h.go('card2');
    let noted = false, said = 6; const words3 = R3.split(' ');
    for (let i = 0; i < 16 && !noted; i++) {         // he reads on slowly; the camera has seen the other card meanwhile
      await p.waitForTimeout(600);
      if (i % 2 === 1 && said < 16) { said++; await h.say(words3.slice(0, said).join(' '), false); }
      noted = /Another task is in view — it follows when this line has been read/.test(await h.status());
    }
    assert(noted && h.main.length === mainBefore && (await h.panel()).line === R3, 'A6. another card in view while the line is being read: the line is finished first (' + (await h.status()) + ')');
    await h.say(R3, true);                           // read to its end
    const tRead = Date.now();
    assert(await h.until(...lineIs(D0), 12000), 'A6. then the Doctor card takes over by itself: its briefing, its first line — nothing tapped, no command');
    const dReq = h.main.find((m) => m.kind === 'role:Doctor');
    assert(dReq && dReq.at - tRead < 4000, 'A6. at once, although speech was heard seconds before (the 25-second hold does not apply to a speaking task): ' + (dReq ? dReq.at - tRead : '?') + ' ms after the line was read');
    assert(h.turns[h.turns.length - 1].role === 'Doctor' && /The user plays the patient/.test(h.turns[h.turns.length - 1].body.system[0].text), 'A6. Claude now writes the Doctor\'s lines; the other party is the patient');
    const notes = await h.notes();
    assert(notes.length === 1 && /^Role play — the Patient's lines by Claude/.test(notes[0]) && /Heard \(the doctor or nurse\): How long have you felt like this\?/.test(notes[0]) && notes[0].includes('Patient: ' + R1) && !notes[0].includes(R2) && !/\[(?:Elapsed|The role play begins|No reply)/.test(notes[0]), 'A6. the Patient role play was saved as it was said — the unread line and the app\'s cues left out');
    assert(/Talking to: the patient/.test((await h.panel()).text) && !/scared to go home/.test((await h.panel()).text), 'A6. the Doctor card\'s briefing is the one below the line now');

    // --- 2) a question comes into view during the Doctor's role play, right after speech: answered at once
    await h.speak('Good morning doctor.', 100);
    await p.waitForTimeout(1500);
    const tMcq = Date.now();
    await h.go('mcq');
    const answered = await h.until(() => { const k = document.querySelector('#answerBody .big-answer.verdict .verdict-key'); return !!k && k.textContent === 'C'; }, null, 12000);
    const mq = h.main.find((m) => m.kind === 'normal:mcq');
    assert(answered && mq, 'A7. a multiple-choice question in view during the role play: the role play ends and the answer is on screen (' + h.mainKinds() + ')');
    assert(mq && mq.at - tMcq < 9000, 'A7. taken at the camera\'s next look, not held for a pause in the talk (' + (mq ? mq.at - tMcq : '?') + ' ms)');
    assert((await h.notes()).length === 2, 'A7. the Doctor role play was saved too');
    assert(h.errors.length === 0, 'A: no page errors' + (h.errors.length ? ': ' + h.errors.join(' | ') : ''));
    console.log('A looks:', h.looks.map((l) => l.scene + ':' + l.answer).join(', '));
    await h.browser.close();
  }

  // ================= B. Alone: the next line follows by itself =================
  {
    const S0 = 'Good morning. I am Dr Lee, one of the doctors on the ward, and I hear you are going home today.';
    const S1 = 'Before you go, I would like to explain what to look out for over the next few days.';
    const S2 = 'If you get a fever, chest pain, or you feel more short of breath, please come straight back.';
    const S3 = 'Take care, and we will see you at the follow-up.';
    let carried = 0;
    const reply = (role, words) => /^\[The role play begins/.test(words) ? S0 : /^\[No reply was heard/.test(words) ? [S1, S2, S3 + ' [End of role play]'][Math.min(2, carried++)] : 'Yes.';
    const h = await harness(port, 'card2', reply);
    const p = h.page;
    assert(await h.until(...lineIs(S0), 12000), 'B1. the Doctor card: the role play started by itself with the Doctor\'s first line');

    await h.speak(S0, 110);
    const t0 = Date.now();
    assert(await h.until(...lineIs(S1), 5000), 'B2. the line read out and nobody answers: the next line follows by itself');
    let c = h.sent(/^\[No reply was heard/);
    assert(c.length === 1 && c[0].at - t0 >= 900 && c[0].at - t0 < 3000, 'B2. asked for after a moment of silence (' + (c[0] ? c[0].at - t0 : '?') + ' ms after the last word)');
    assert(c[0].body.messages[3].content === S0 && c[0].body.messages.length === 5, 'B2. the line read out is in the dialogue; the cue stands in for the missing answer');
    assert(!(await h.panel()).you, 'B2. nothing was "heard": no words above the line');

    await h.speak(S1, 110);
    assert(await h.until(...lineIs(S2), 5000), 'B3. the second line read: the third follows');
    assert(h.sent(/^\[No reply was heard/).length === 2, 'B3. one request per line (' + h.sent(/^\[No reply was heard/).length + ')');

    // from here the next line is fetched WHILE the current one is being read — and still shows only when it has been read
    const w2 = S2.split(' ');
    await h.speak(S2, 110, 14);          // 14 of 18 words
    await p.waitForTimeout(700);
    let pn = await h.panel();
    assert(h.sent(/^\[No reply was heard/).length === 3, 'B4. well into the third line: the next one is already being fetched (' + h.sent(/^\[No reply was heard/).length + ' requests)');
    assert(pn.line === S2 && pn.read === 14 && /the next line is ready — it follows when this one has been read/.test(pn.note), 'B4. but the line being read stays (' + pn.read + ' of ' + pn.words + '; ' + JSON.stringify(pn.note) + ')');
    await p.waitForTimeout(1500);
    assert((await h.panel()).line === S2, 'B4. …for as long as it takes');
    for (let i = 15; i <= w2.length; i++) { await h.say(w2.slice(0, i).join(' '), false); await p.waitForTimeout(110); }
    await h.say(S2, true);
    const t2 = Date.now();
    assert(await h.until(...lineIs(S3), 3000), 'B4. read to its end: the line that was waiting takes the screen');
    assert(Date.now() - t2 < 2200, 'B4. about a second after the last word (' + (Date.now() - t2) + ' ms)');

    // the model closed the conversation: the closing line stays to be read, then the role play is over
    pn = await h.panel();
    assert(/end of role play/.test(pn.end) && !/Role play ended/.test(await h.status()), 'B5. the closing line is on screen, the end noted; the role play is not over before it was read');
    await p.waitForTimeout(2000);
    assert(!/Role play ended/.test(await h.status()) && (await h.panel()).line === S3, 'B5. it waits for the closing line to be read');
    await h.speak(S3, 110);
    assert(await h.until(() => /Role play ended \(finished\)/.test(document.getElementById('statusText').textContent), null, 4000), 'B5. read out: the role play is over (' + await h.status() + ')');
    const notes = await h.notes();
    assert(notes.length === 1 && notes[0].includes('Doctor: ' + S0) && notes[0].includes('Doctor: ' + S3) && !/Heard \(/.test(notes[0]) && !/No reply was heard/.test(notes[0]), 'B5. saved: the four lines as they were read out, no cues');
    assert(h.sent(/^\[No reply was heard/).length === 3 && h.turns.length === 4, 'B5. four requests in all — reading never was a turn (' + h.turns.length + ')');
    assert(h.errors.length === 0, 'B: no page errors' + (h.errors.length ? ': ' + h.errors.join(' | ') : ''));
    await h.browser.close();
  }

  // ================= C. The lines are not read out: everything said is a turn, as before =================
  {
    const P0 = 'I have been coughing for two weeks, doctor, and it keeps me awake at night.';
    const R1 = 'No blood, but my chest hurts when I cough, and I get very tired in the afternoon.';
    const R2 = 'About a week now. It is worse when I lie down.';
    const reply = (role, words) => /^\[The role play begins/.test(words) ? P0 : /any blood/.test(words) ? R1 : /chest hurts/.test(words) ? R2 : 'Yes.';
    const h = await harness(port, 'card1', reply);
    const p = h.page;
    assert(await h.until(...lineIs(P0), 12000), 'C1. the Patient card: the role play started by itself');

    // the line's own words INSIDE the doctor's sentence: his turn, whole, at once
    await h.speak('So you have been coughing for two weeks, any blood at all?', 110);
    await p.waitForTimeout(150);
    let q = h.sent(/^So you have been coughing for two weeks, any blood at all\?$/);
    assert(q.length === 1 && Date.now() - q[0].at < 500, 'C2. the line\'s words inside a sentence of one\'s own: a turn, whole, sent at once (' + h.turns.map((t) => JSON.stringify(t.words.slice(0, 30))).join(' ') + ')');
    assert(q[0].body.messages[3].content === P0, 'C2. the line (read silently) is part of the dialogue');
    assert(await h.until(...lineIs(R1), 3000), 'C2. the reply replaces the line without delay');
    assert((await h.panel()).read === 0, 'C2. nothing is marked as read');

    // the line's OPENING words reflected back: it looks like reading at first — taken on trust for a moment, then his turn
    await p.waitForTimeout(500);
    await h.speak('No blood, but your chest hurts when you cough.', 110);
    const tSaid = Date.now();
    await p.waitForTimeout(1300);
    assert(h.sent(/chest hurts when you cough/).length === 0 && (await h.panel()).read > 0, 'C3. the opening words of the line said back: taken for reading for a moment (' + (await h.panel()).read + ' words marked)');
    assert(await h.until(...lineIs(R2), 6000), 'C3. he did not read on: it was his own sentence — sent whole, and answered');
    q = h.sent(/^No blood, but your chest hurts when you cough\.$/);
    assert(q.length === 1 && q[0].at - tSaid > 2000 && q[0].at - tSaid < 4500, 'C3. sent ' + (q[0] ? q[0].at - tSaid : '?') + ' ms after it was said');
    assert(q[0].body.messages.some((m) => m.content === R1), 'C3. the line it answers stays in the dialogue');
    assert(h.sent(/^\[No reply was heard/).length === 0, 'C: no line was ever fetched for a silence (nobody reads the lines out here)');
    assert((await h.settings()).convoReader !== true, 'C: and the phone has not learned otherwise (' + (await h.settings()).convoReader + ')');
    await h.say('Lens, next', true);
    await p.waitForTimeout(400);
    assert(/Role play ended \(ended by you\)/.test(await h.status()), 'C4. "Lens, next" still ends a role play (' + await h.status() + ')');
    assert(h.errors.length === 0, 'C: no page errors' + (h.errors.length ? ': ' + h.errors.join(' | ') : ''));
    await h.browser.close();
  }

  server.close();
  console.log(process.exitCode ? 'ROLE PLAY FAILED' : 'ROLE PLAY PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
