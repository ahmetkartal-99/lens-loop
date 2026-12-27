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
//   D. THE SWITCH, TIMED (the author, Dec 26 evening: "It still recognizes different roles during the 'switch period'
//      very slow; make that way way way way 1000% better … set the thinking mode for role play modes default from
//      low to high"). Two cards of the SAME layout — to the coarse fingerprints one picture, the tick used to skip
//      them: the card at rest costs no look; the other card is looked at within a second and a half of appearing,
//      in ONE quick look (the locked card beside it small and in words, no "same or different?" first); the panel
//      is the new role's as soon as it is recognised; the first line and the briefing are asked for TOGETHER, the
//      line at high effort with room to think, the briefing at low; the line is on screen while the briefing is
//      still on its way and the briefing fills in below it; back to the first card in the middle of a line: it
//      waits only while words keep coming, then takes over with its briefing from memory; a quick look that never
//      comes back is given up and asked again.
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
CARDS.tplA = CARDS.card1; CARDS.tplB = CARDS.card2;   // the same two cards as pages of print in ONE layout (part D)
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
  const h = { browser, page, errors: [], main: [], looks: [], turns: [], scene: startScene, locked: '', sameDiff: 0, briefDelay: 0, hang: 0, hung: [] };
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
      // two cards of ONE layout: a heading and sixteen lines of print in the same places — only how far each line runs differs
      if (s === 'page') { g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#4a4a4a'; for (let i = 0; i < 9; i++) g.fillRect(60 + i * 12, 40 + i * 44, 420 - i * 30, 22); }   // something else altogether
      if (s === 'tplA' || s === 'tplB') {
        g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 640, 480);
        let r = s === 'tplA' ? 12345 : 67890; const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
        g.fillStyle = '#303030'; g.fillRect(40, 22, 150 + Math.floor(rnd() * 40), 16);
        g.fillStyle = '#606060'; for (let i = 0; i < 16; i++) g.fillRect(40, 64 + i * 25, 440 + Math.floor(rnd() * 80), 8);
      }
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
      if (/SAME or DIFFERENT/.test(ut)) { answer = 'DIFFERENT'; h.sameDiff++; }
      else {
        if (h.hang > 0) { h.hang--; h.hung.push(Date.now()); return; }   // never answered: the page has to give it up itself
        const paired = /Answer about the SECOND photo/.test(ut), c = CARDS[h.scene];
        const locked = (/It was read as: ROLE (\w+)/.exec(ut) || [])[1] || h.locked;   // the card the page holds locked, as the look itself names it (a briefing from memory makes no request to go by)
        answer = h.scene === 'mcq' ? 'CHOICE' : h.scene === 'page' ? (paired ? 'OTHER' : 'NONE') : !c ? 'NONE' : paired ? (c.role === locked ? 'SAME' : c.line.replace(/^CARD/, 'NEW')) : c.line;
        h.looks.push({ scene: h.scene, answer: answer.split(' |')[0], at: Date.now(), paired, text: ut, imgs: body.messages[0].content.filter((c) => c.type === 'image').map((c) => c.source.data.length) });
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
    if (role) {
      h.locked = role; h.main.push({ kind: 'role:' + role, at: Date.now(), body });
      if (h.briefDelay) await new Promise((r) => setTimeout(r, h.briefDelay));   // a briefing slow to arrive
      return fulfil(route, { status: 200, contentType: 'text/event-stream', body: sse(BRIEFS[role]) });
    }
    h.main.push({ kind: 'normal:' + h.scene, at: Date.now() });
    return fulfil(route, { status: 200, contentType: 'text/event-stream', body: sse(h.scene === 'mcq' ? MCQ : h.scene === 'page' ? 'ANSWER: Discharge planning\n\nA page of text about planning a discharge from hospital.' : 'ANSWER: An empty desk\n\nA grey surface, nothing to read.') });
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
  h.wait = async (fn, timeout) => { const t = Date.now(); while (Date.now() - t < (timeout || 4000)) { if (fn()) return true; await new Promise((r) => setTimeout(r, 40)); } return !!fn(); };   // … for what the fake Claude has been asked (the briefing goes out a moment after the first line)
  h.briefIn = (re) => h.until((src) => new RegExp(src).test((document.querySelector('#answerBody .convo-brief') || {}).textContent || ''), re, 5000);   // the briefing has filled in below the line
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
    assert(await h.until(...lineIs(P0), 12000), 'A1. the Patient card in view: the Patient\'s first line — by itself');
    assert(await h.wait(() => h.main.length >= 1, 3000) && await h.briefIn('scared to go home'), 'A1. … and its briefing, asked for a moment after the line, fills in below it');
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
    const tCard2 = Date.now();
    await h.go('card2');
    let noted = false, said = 6; const words3 = R3.split(' ');
    for (let i = 0; i < 16 && !noted; i++) {         // he reads on slowly; the camera has seen the other card meanwhile
      await p.waitForTimeout(600);
      if (i % 2 === 1 && said < 16) { said++; await h.say(words3.slice(0, said).join(' '), false); }
      noted = /Another card \(Doctor\) is in view — it takes over the moment you stop reading|another card in view — it takes over when you stop reading/.test(await h.status());
    }
    assert(noted && h.main.length === mainBefore && (await h.panel()).line === R3, 'A6. another card in view while the line is being read — the words still coming: the line is finished first (' + (await h.status()) + ')');
    const look2 = h.looks.find((l) => l.scene === 'card2');
    assert(look2 && look2.at - tCard2 < 1500 && /another card is in view — it takes over the moment you stop reading/.test((await h.panel()).note), 'A6. the camera saw it at once all the same (' + (look2 ? look2.at - tCard2 : '?') + ' ms after it appeared — no ten-second tick waited for), and the note under the line says it is waiting');
    await h.say(R3, true);                           // read to its end
    const tRead = Date.now();
    assert(await h.until(...lineIs(D0), 12000), 'A6. then the Doctor card takes over by itself: its briefing, its first line — nothing tapped, no command');
    await h.wait(() => h.main.some((m) => m.kind === 'role:Doctor'), 3000);
    const dReq = h.main.find((m) => m.kind === 'role:Doctor');
    assert(dReq && dReq.at - tRead < 4000, 'A6. at once, although speech was heard seconds before (the 25-second hold does not apply to a speaking task): ' + (dReq ? dReq.at - tRead : '?') + ' ms after the line was read');
    assert(h.turns[h.turns.length - 1].role === 'Doctor' && /The user plays the patient/.test(h.turns[h.turns.length - 1].body.system[0].text), 'A6. Claude now writes the Doctor\'s lines; the other party is the patient');
    const notes = await h.notes();
    assert(notes.length === 1 && /^Role play — the Patient's lines by Claude/.test(notes[0]) && /Heard \(the doctor or nurse\): How long have you felt like this\?/.test(notes[0]) && notes[0].includes('Patient: ' + R1) && !notes[0].includes(R2) && !/\[(?:Elapsed|The role play begins|No reply)/.test(notes[0]), 'A6. the Patient role play was saved as it was said — the unread line and the app\'s cues left out');
    assert(await h.briefIn('Talking to: the patient') && !/scared to go home/.test((await h.panel()).text), 'A6. the Doctor card\'s briefing is the one below the line now');

    // --- 2) a question comes into view during the Doctor's role play, right after speech: answered at once
    await h.speak('Good morning doctor.', 100);
    await p.waitForTimeout(1500);
    const tMcq = Date.now();
    await h.go('mcq');
    const answered = await h.until(() => { const k = document.querySelector('#answerBody .big-answer.verdict .verdict-key'); return !!k && k.textContent === 'C'; }, null, 12000);
    const mq = h.main.find((m) => m.kind === 'normal:mcq');
    assert(answered && mq, 'A7. a multiple-choice question in view during the role play: the role play ends and the answer is on screen (' + h.mainKinds() + ')');
    assert(mq && mq.at - tMcq < 3000, 'A7. taken the moment the camera saw it, not at the next tick and not held for a pause in the talk (' + (mq ? mq.at - tMcq : '?') + ' ms)');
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

  // ================= D. The switch, timed =================
  {
    const P0 = 'Hello doctor. They said I can go home today, but I still feel so weak.';
    const D0 = 'Good morning. I am Dr Lee — I hear you are going home today.';
    const h = await harness(port, 'tplA', (role) => (role === 'Patient' ? P0 : D0));
    const p = h.page;
    const who = (re) => [(src) => new RegExp(src).test((document.querySelector('#answerBody .convo-who') || {}).textContent || ''), re];
    assert(await h.until(...lineIs(P0), 12000), 'D0. the Patient card — a page of print — is in view: its role play is on');
    await h.wait(() => h.main.some((m) => m.kind === 'role:Patient'), 3000);
    const first = h.turns[0], firstBrief = h.main.find((m) => m.kind === 'role:Patient');
    assert(first && firstBrief && firstBrief.at - first.at >= 250 && firstBrief.at - first.at < 1500, 'D0. its first line was asked for FIRST and its briefing ' + (first && firstBrief ? firstBrief.at - first.at : '?') + ' ms after it — the line does not wait for the briefing, and goes first on the wire');

    // --- the card at rest costs nothing: the watch knows the picture
    await p.waitForTimeout(2500);
    const looks0 = h.looks.length, sd0 = h.sameDiff;
    await p.waitForTimeout(12500);                    // a ten-second tick comes and goes
    assert(h.looks.length === looks0, 'D1. the card at rest for 12.5 s, a tick included: not one quick look (' + (h.looks.length - looks0) + ')');
    assert(/camera watching — another card switches by itself/.test(await h.status()), 'D1. and the status line says the camera is watching (' + await h.status() + ')');

    // --- the Doctor's card of the SAME layout comes into view; its briefing is slow to arrive (3 s)
    h.briefDelay = 3000;
    const t0 = Date.now();
    await h.go('tplB');
    const flipped = await h.until(...who('^Doctor'), 6000);
    const tFlip = Date.now();
    const lineUp = await h.until(...lineIs(D0), 3000);
    const tLine = Date.now();
    let pn = await h.panel();                         // the panel at the moment the first line is up: the briefing still on its way
    await h.wait(() => h.main.some((m) => m.kind === 'role:Doctor' && m.at >= t0), 3000);
    const look = h.looks.find((l) => l.at >= t0);
    assert(look && look.answer === 'NEW' && look.at - t0 < 1800, 'D2. ANOTHER CARD OF THE SAME LAYOUT: looked at ' + (look ? look.at - t0 : '?') + ' ms after it appeared — by the watch, not by the ten-second tick (which took the two for one picture)');
    assert(look && look.paired && look.imgs.length === 2 && look.imgs[0] < look.imgs[1], 'D2. ONE quick look: the new picture, and the locked card beside it as its small copy (' + (look ? look.imgs.join(' / ') : '') + ' characters of picture — this test camera\'s pictures are 640 px, under the copy\'s 960; a phone\'s 1568-px picture shrinks to well under half)');
    assert(look && /It was read as: ROLE Patient — SETTING Medical ward in a hospital — tasks: Explain that you are very worried about going home; Ask what to look out for; Ask about the antibiotics; Agree to a follow-up\./.test(look.text) && /Shown smaller:/.test(look.text), 'D2. … with what is known of the locked card in words: its role, its setting and every task of its briefing (a view of the same card scrolled to its later tasks is still that card)');
    assert(h.sameDiff === sd0, 'D2. no "same or different?" look before it (' + (h.sameDiff - sd0) + ')');
    assert(flipped && tFlip - t0 < 2500, 'D3. the panel is the Doctor\'s ' + (tFlip - t0) + ' ms after the card appeared: the new role is on screen as soon as it is recognised');
    const dBrief = h.main.find((m) => m.kind === 'role:Doctor' && m.at >= t0), dTurn = h.turns.find((t) => t.role === 'Doctor' && t.at >= t0);
    assert(dBrief && dTurn && dBrief.at - dTurn.at >= 250 && dBrief.at - dTurn.at < 1500 && dTurn.at - t0 < 2500, 'D3. the Doctor\'s first line asked for ' + (dTurn ? dTurn.at - t0 : '?') + ' ms after the card appeared, its briefing ' + (dBrief && dTurn ? dBrief.at - dTurn.at : '?') + ' ms after the line (the line first on the wire)');
    assert(dTurn && dTurn.body.output_config.effort === 'high' && dTurn.body.max_tokens >= 4000, 'D3. the line at HIGH effort, with room for the thinking (' + (dTurn ? dTurn.body.output_config.effort + ', max_tokens ' + dTurn.body.max_tokens : '') + ')');
    assert(dBrief && dBrief.body.output_config.effort === 'low', 'D3. the briefing at low: read off the card');
    assert(dTurn && /a first look read it as: SETTING Medical ward in a hospital — first task: Advise the patient about going home/.test(dTurn.body.system[0].text) && dTurn.body.messages[0].content.some((c) => c.type === 'image'), 'D3. the line is written from the card itself: its photo, and what the quick look read');
    assert(lineUp, 'D4. the Doctor\'s first line is on screen');
    assert(dTurn && tLine - dTurn.at < 600, 'D4. … ' + (dTurn ? tLine - dTurn.at : '?') + ' ms after it was asked for: no pause is waited out for a line nobody\'s words set off');
    assert(dBrief && tLine < dBrief.at + 2500 && /First task: Advise the patient about going home/.test(pn.text) && /briefing is being written/.test(pn.text) && !/Talking to: the patient/.test(pn.text), 'D4. … while the briefing (held back 3 s here) is still on its way: what the quick look read stands in below the line');
    assert(await h.until(() => /Talking to: the patient, 54/.test(document.getElementById('answerBody').textContent), null, 6000), 'D4. then the briefing fills in below the line');
    pn = await h.panel();
    assert(pn.line === D0 && /^Doctor/.test(pn.who) && !/briefing is being written/.test(pn.text) && !/scared to go home/.test(pn.text), 'D4. the line untouched by it, the Patient\'s briefing gone');
    const saved = await h.notes();
    assert(saved.length === 0, 'D4. (the Patient role play, in which nobody said a word, left no note)');
    h.briefDelay = 0;

    // --- back to the Patient's card while the Doctor's line is being read: it waits only as long as words keep coming
    const dw = D0.split(' ');
    await h.speak(D0, 150, 5);                        // "Good morning. I am Dr" … he is reading
    const t1 = Date.now(), mainAt1 = h.main.length;
    await h.go('tplA');
    for (let i = 6; i <= 10; i++) { await p.waitForTimeout(450); await h.say(dw.slice(0, i).join(' '), false); }   // he reads on for two seconds and more
    const tLast = Date.now();
    pn = await h.panel();
    const look1 = h.looks.find((l) => l.at >= t1);
    assert(look1 && look1.answer === 'NEW' && look1.at - t1 < 1800, 'D5. the Patient card again, in the middle of the Doctor\'s line: seen ' + (look1 ? look1.at - t1 : '?') + ' ms after it appeared');
    assert(/^Doctor/.test(pn.who) && pn.line === D0 && pn.read >= 5 && /another card is in view — it takes over the moment you stop reading/.test(pn.note), 'D5. the words are still coming: the line stays, and the note under it says what is waiting (' + JSON.stringify({ who: pn.who, read: pn.read, note: pn.note }) + ')');
    const back = await h.until(...who('^Patient'), 6000);   // he stops in the middle of the line
    const tBack = Date.now();
    assert(back && tBack - tLast >= 1000 && tBack - tLast < 3500, 'D5. he stops in mid-line: the Patient card takes over ' + (tBack - tLast) + ' ms after his last word — not after the eight seconds a line begun is otherwise kept');
    assert(await h.until(...lineIs(P0), 3000), 'D5. its first line follows');
    pn = await h.panel();
    assert(h.main.length === mainAt1 && /Talking to: the doctor on the ward round/.test(pn.text) && !/Talking to: the patient, 54/.test(pn.text), 'D5. its briefing came from memory — the Patient\'s, not the Doctor\'s, though the two cards share a fingerprint (' + h.mainKinds() + ')');
    assert((await h.notes()).length === 1 && /^Role play — the Doctor's lines by Claude/.test((await h.notes())[0]), 'D5. the Doctor role play, read from, was saved');

    // --- something else passing through the view (a window on the way to another) does not end the role play; staying does
    await p.waitForTimeout(1200);
    const mainAtP = h.main.length;
    await h.go('page'); await p.waitForTimeout(1300); await h.go('tplA');
    await p.waitForTimeout(3600);
    pn = await h.panel();
    const pageLooks = h.looks.filter((l) => l.scene === 'page');
    assert(pageLooks.length === 1 && pageLooks[0].answer === 'OTHER' && /^Patient/.test(pn.who) && pn.line === P0 && !pn.end && h.main.length === mainAtP, 'D6. something else in view for a second (seen, and judged "something else"), then the card again: the role play goes on, nothing is asked (' + h.mainKinds() + ')');
    await h.go('page');
    const tPage = Date.now();
    const answeredPage = await h.until(() => /Discharge planning/.test((document.getElementById('answerBody') || {}).textContent || '') || /Discharge planning/.test((document.getElementById('readerTitle') || {}).textContent || ''), null, 9000);
    const pageReq = h.main.find((m) => m.kind === 'normal:page');
    assert(answeredPage && pageReq && pageReq.at - tPage >= 2300 && pageReq.at - tPage < 6000, 'D6. … and when it STAYS: the role play ends and it is answered, ' + (pageReq ? pageReq.at - tPage : '?') + ' ms after it appeared (two and a half seconds of staying, not the moment it is glimpsed)');
    assert((await h.notes()).length === 1, 'D6. (the Patient role play, in which nothing was said, left no note)');
    await h.go('tplA');
    assert(await h.until(...who('^Patient'), 20000) && await h.until(...lineIs(P0), 4000), 'D6. the card again: its role play again, by itself');

    // --- a quick look that never comes back (a dead spot in the connection) does not leave the camera blind
    await p.waitForTimeout(1500);
    h.hang = 1;
    const t2 = Date.now();
    await h.go('tplB');
    const again = await h.until(...who('^Doctor'), 16000);
    const tAgain = Date.now();
    assert(h.hung.length === 1 && again && tAgain - t2 > 8000 && tAgain - t2 < 14000, 'D7. a quick look that hangs: given up after nine seconds, asked again, and the Doctor card taken (' + (tAgain - t2) + ' ms; ' + h.hung.length + ' look never answered)');
    assert(h.errors.length === 0, 'D: no page errors' + (h.errors.length ? ': ' + h.errors.join(' | ') : ''));
    console.log('D looks:', h.looks.map((l) => l.scene + ':' + l.answer).join(', '));
    await h.browser.close();
  }

  server.close();
  console.log(process.exitCode ? 'ROLE PLAY FAILED' : 'ROLE PLAY PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
