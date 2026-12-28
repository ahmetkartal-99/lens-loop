# Lens Loop — baseline for every future change

Lens Loop is one file, `index.html` (plus `pcm-worklet.js`), published by GitHub Pages from `main` at
https://ahmetkartal-99.github.io/lens-loop/. The branch **`baseline`** on GitHub marks the state the author
approved (the same commit also carries the local tags `baseline` and `baseline-<date>`; some sessions cannot
push tags, so the branch is the one that is always there). Everything in the inventory below exists at the
baseline and **must survive every change**. A feature is never removed, narrowed, or quietly degraded unless
the author asks for exactly that in the current conversation — an earlier session once stripped the hands-free
feed and it had to be restored commit by commit. When unsure whether something is still intact, diff against
the baseline: `git fetch origin baseline && git diff origin/baseline -- index.html`, or read
`git show origin/baseline:index.html`.

## Rules

- The Claude API key and the ElevenLabs key are never committed or embedded in the page; they live only in the
  `#key=…&stt=…` link fragment and the phone's storage. The Google OAuth client ID is public and stays in the page.
- Model and effort come from the constants near the top of the script (`MODEL`, `EFFORT`; currently Fable 5.2 at
  max) — and, with `MODEL_AUTO`, from Anthropic's own model list: the NEWEST model of `MODEL_LINE` ('fable') the key
  can use answers, found on every open with nothing to edit (inventory 11a). Settings cannot override either past
  the current open. When a new Fable is out, still bump `MODEL` (and `MODEL_BEFORE`, the price table `PRICES`) at
  the next change: the built-in model is what answers before the list is in and what the page steps back to.
- Keep it one self-contained file: no build step, no framework, no external script beyond what is already loaded.
- Bump the `BUILD` stamp (near `MODEL`/`EFFORT`) with every change: it is shown at the foot of Settings and is what
  `freshBuild` compares to reload a phone that is still running a cached build.
- Commit messages end with the attribution lines the session asks for; push to `main` only after the tests below pass.
- When a change is approved by the author, move the baseline to that commit: `git push -f origin main:baseline`
  (and, where tags can be pushed, `git tag -f baseline && git push -f origin baseline`, plus a dated tag).

## Must-keep inventory

1. **Hands-free loop.** Start opens the camera and microphone together, keeps the screen awake, snaps a frame every
   N seconds (5–600, default 15), watches the picture twice a second and sends anything new that holds still
   (settled, ≥3 s apart; while a role card is locked the finer card watch does the watching — 13c), skips a picture
   that has not changed since the last frame sent, and stops with Stop or
   "Lens, stop recording". Busy policy (latest/skip), image size, max output tokens, zoom chips, upright photo.
2. **Snap cache.** The last 20 frames' signatures keep their answers (`snapCache`, with `readPos`): a picture that
   already has an answer shows it again without a request, opens the reader and resumes where reading stopped.
3. **Metered feed.** Every camera answer that is text to read aloud opens the reader by itself (`openReader(..., { force: true })`) and
   plays word by word at `wordSecs` = 1.5 s per word (−/+ 0.25–4 s, Auto/Pause); `closeReader` saves the position.
   Lyrics layout (`phrasesOf`, `layoutReader`, `paintReader`): phrases as `.ph` divs, the live one `.on` biggest
   and bright in the upper part of the box, earlier ones `.done`, the live word `.w.cur`. The reply streams into
   the panel as soon as its first sentence is in (`streamToPanel` → `growReader`, `reader.streamId`), and the
   text on screen is never replaced while the camera stays on its scene (`shownSig`, diff < 12).
   The feed is **not full-screen**: with the `feed` class it takes the answer panel's place over the lower part
   of the camera (dark, translucent, `.reader.feed`, the reader element lives inside `.stage`), so the status
   bar, the camera strip and the Snap/Stop buttons stay visible and tappable. Only the manual Read view fills
   the screen. Both turn with the phone's tilt exactly like the answer panel (`applyPanelRotation`, `turnedCss`);
   sideways, the panel grows up to the top bar's top edge (over the camera strip and the header).
   **Your voice leads** (`heardSpeech` → `voiceFollow`, `feedReader(…, wide, from)` returns the match): while you
   speak the highlight follows the words you say anywhere in the text (the last up-to-six words aligned over every
   window, ≥60 % agreeing with a real word among them, nearest window on ties; a lone word only nudges forward) and the timer pauses, resuming 5 s after you stop. Real time:
   `voiceDisplay` advances between partials at the measured reading pace with a `VOICE_LAT` lead, capped at
   three words past the last match; the worklet streams 100 ms chunks (`Int16Array(1600)`, both copies).
   **Nothing changes while you talk** (`holdingForSpeech`, `S.quietSec` = 25): no camera text is generated
   (`snap` holds, `heldSnap`) or shown (`finish` parks the answer in `heldReq`) until the quiet spell has
   passed; your own spoken questions show at once. (One exception: a SPEAKING task — a role card, and what follows
   one — is taken at once however much is being said; its talk is the task. See 13b.) By voice: "Lens, hold" (`heldByVoice`) keeps the text until
   "Lens, next" (which also skips the quiet spell); "Lens, again / slower / faster / pause / play" drive the panel.
   Every answer, photo or not, becomes a note in its storyline; the Drive `.txt` lists them in full.
   **Documents page by page** (`docFrames`, `docFramesFor`, `rememberFrame`/`forgetFrame`): the frames of the last
   `DOC_FRAMES_MINUTES` = 50 minutes (the newest `DOC_FRAMES_SEND` = 24 of up to `DOC_FRAMES_KEEP` = 48 kept) go into
   every request before the current one (not for a role-play card — see 13), oldest first, the last one cache-marked; the
   session's open tail now rides in the message after them (`buildSystem` returns `{ blocks, tail }`) so the
   frames stay cached. The reply's third line `FRAMES: continues|new` (`splitAnswer(...).frames`): `new` waits
   for `readingUnderWay()` to end before display; a reply that is NO ANSWER (`nothingToRead(text, choice)`: the
   head `nothing to read`, OR a title that only describes a blurred or empty frame — `emptyFrameTitle`,
   `EMPTY_FRAME_RE`: "Overexposed, motion-blurred frame — only washed-out white", "Out-of-focus, washed-out pale
   blur", the author's morning captures of Oct 15 came back exactly so, titled instead of "nothing to read" — never
   an option / Yes-No / value verdict, a "No legible text" head aside) keeps the text, is never cached or recorded,
   sets `nothingFrame`, puts the shown meta line back (`shownMeta`) and says "F-0012: nothing to read · keeping the
   answer" (`req.keptNote`, which the readout loop keeps); `renderCurrent` never draws such a reply over the panel
   while it streams (the panel waits, dimmed, until the first line is in, then draws an answer or stays as it was).
   The rules now say so too ("never a title that describes the blur, the glare or the lack of text"). With NOTHING
   on screen yet, "nothing to read" for a screen larger than the view with no block of print in it gets a line
   added before display: "The camera is looking at a blank part of the screen (… cut off on the right and top and
   bottom). Aim it at the question — the zoom then closes in on it — or hold the phone a hand's width further back
   so the whole screen fits." (the author's 07:05–07:14 session: the phone 10 cm from the screen, the question at
   the far corner of the frame or out of it, forty frames of blank page and moiré).
   **An answer is KEPT for ten seconds** (`ANSWER_HOLD_MS`, `holdAnswer` from `displayAnswer`/`showRecalled`,
   `answerHeld`; the author: "if faced with MC questions it shouldn't change its answer for at least 10 seconds and
   stay with the right answer"): once a VERDICT is on screen, `snap` (every source but the button), `watchFrame`
   and the queued `pending` frame stand down until the hold is over — no capture, no quick look, no request, however
   the hand drifts or the zoom settles — and `reschedule` makes the hold's end the next tick, so the next look comes
   then; a spoken question is never held; titles, briefings and letters are not held (the feed has its own
   `readingUnderWay` guard). While a verdict is on screen (< 3 min), every camera request carries it "for
   consistency" (`send`: "the answer on the user's screen at this moment … is "B) 42". If this frame shows the SAME
   question, give that same answer unless this frame shows plainly that a different option is the correct one"), so
   the same question re-framed keeps its answer instead of flickering between readings. `test/hold.e2e.js`: the
   verdict B, the picture moved 3 s later — nothing for the hold; after it the moved picture sent (≥ 10 s), the
   consistency note, a blur-titled reply keeping B with its meta line and status; a different question answered at
   once; "nothing to read" keeping C. Scene comparison: `sameScene`/`nearScene` (mean + share of cells off by
   >20, 48×36 cells) against the shown frame, the empty scene and the last sent frame; when alike but not
   identical (mean < 40) `looksSame` asks `PAGE_CHECK_MODEL` (Haiku) SAME/DIFFERENT (`pageCheckBusy`).
   **Memory first** (`recall` → `memoryHit`/`cacheHit`): every visual note keeps the picture's fingerprint
   (`sig`, base64 of the 32×24 grey signature) and the whole `text`; a matching picture or question is answered
   from memory with no request, labelled `[memory · Google Drive]` / `[memory · this phone]`; fresh answers are
   labelled by what they drew on, `[Claude API · your storylines | this session | general knowledge]`
   (`sourceLabel`, `apiSource`, `#readerSrc`, the answer meta line). Every fresh answer comes from the model in
   force at the effort in force (the newest Fable the key can use, at max — see 11a), which is told the reader is
   waiting hands-free.
4. **Read-along.** The reader shows the text large with the Apple-Music-style highlight (`.w`, `.w.read`,
   `.w.cur`): when opened by hand with no session running it follows the reader's own voice (`feedReader`, phone
   or cloud engine); when forced open during a session it auto-scrolls instead. A+/A− sizing.
5. **Recording.** ElevenLabs Scribe v2 Realtime through an AudioWorklet (AGC, 16 kHz PCM, single-use token per
   connection, key terms: the personal glossary `S.sttTerms` first, then saved-storyline names; `language_code`
   the phone's language unless chosen), with keepalives, a watchdog that replaces a dead or silent
   connection and never gives up (forced reconnects back off 30 s → 5 min), microphone reacquire, audio-engine
   resume; phone dictation as fallback. "Lens, …" voice commands (question, look at this, new chapter, stop).
   Draft saved every utterance; a cut-off recording is restored on the next open and digested.
6. **Storylines.** Stop saves the session to IndexedDB, Claude writes title/summary/key terms. Every request
   carries the index of all storylines plus full transcripts within `STORY_BUDGET_CHARS`; a routing call picks
   storylines when the library is bigger; the storyline block is cache-marked. Sheet: rename, read, read aloud,
   untick, delete, export/import JSON.
7. **Live session in every request, no time limit.** The recording in progress goes in after the saved
   storylines as frozen ~4k-character blocks (`liveBlocks`, cache mark on the last frozen one) plus an open tail
   with the newest sentences, the sentence in progress and a `[time, words]` line; past `LIVE_BUDGET_CHARS`
   (240k) the oldest blocks drop a quarter at a time with an omission note. Visual notes are capped
   (`VISUALS_LIVE_MAX/HIGH`, `VISUALS_SAVED_MAX`) and counted in the budget. Nothing stops a session by the clock.
8. **Visual notes.** Every analysed photo is kept with its storyline (IndexedDB `frames`), uploaded to Drive as a
   JPEG with Claude's description, and listed in the storyline's record and prompt.
9. **Google Drive mirror.** OAuth by redirect (works in Safari and Home Screen apps). With `S.driveHelper`
   set (the web-app URL of `drive-helper.gs`, a Google Apps Script holding the client secret), the sign-in is the
   authorization-code flow with offline access: the helper redeems the code (`driveHelper`, a plain text/plain
   POST so no preflight) and renews the access token from the refresh token five minutes before expiry
   (`driveRenewWithHelper`, also on a 401) — permanent, hands-free, any browser. It also renews on every open after
   the hour has lapsed (`silentRefresh`, then `driveCheck` every 30 s, on returning to the foreground and on `online`);
   a passing failure keeps the refresh token and retries on a backoff (`driveRetryDue`, 15 s doubling to 10 min, a
   30 s timeout per request) and stays off the screen the first time; only `invalid_grant` — read from the error's
   `code`, since Google's description never names it — asks for a fresh Connect. The startup "sign-in has expired"
   banner appears only when nothing will renew by itself, and a fresh token clears any Drive banner (`storeDriveToken`).
   A helper reply without an access token is never a success: waking from idle, the script can answer a POST with its
   doGet greeting (`{ ok, helper: "lens-loop" }` — measured on the real one: 11 s, nothing redeemed), so `driveHelper`
   asks again at once (up to three tries) and otherwise fails as a passing error. With a permanent sign-in the Drive
   row says "Connected for good" while the hourly key is fetched and hides Connect; Sync fetches the key first.
   Files can vanish from Drive while the phone still holds their addresses: `drive()` errors carry `status` and
   `notFound`; `syncDrive` looks directly at any remembered address the listing lacks and, when the file is really
   gone, forgets it and copies the storyline afresh; `pushStory` turns an update that meets "not found" into a new
   file on the spot (the live transcript too); one storyline's failure never stops the others, and renames stop
   asking about a file that is gone.
   Without the helper: implicit
   flow, silent `prompt=none` refresh on open, hidden-frame renewal (`driveRenewSilently`; the framed copy of
   the page posts the fragment to the parent and stops — see the top of the script). Two-way sync of
   storylines, the live transcript pushed every 8 s, audio in 2-minute parts, catch-up of everything pending
   after a reconnect, uploaded blobs pruned from the phone. The helper's web-app address is the built-in default
   (`DRIVE_HELPER_URL`, public by design; Settings → Drive helper overrides it). The client secret never goes in
   the page or the repo.
10. **Recovery.** A frame whose request failed is sent again on the next tick even if the picture did not move
    (`retryFrame`, sooner with backoff after a passing failure); a failed spoken question is asked again once;
    a camera the phone took away is reopened (`cameraCheck`); wake lock and engines resume on `visibilitychange`.
11. **Always the latest build.** `freshBuild` fetches the page past the cache shortly after opening and reloads
    once when the server's `BUILD` differs (never mid-session or during a sign-in bounce); the build stamp is at
    the foot of Settings. A declined motion permission shows a banner instead of silently leaving text unturned.
11a. **Always the newest Fable, at max** (the author, Nov 10: "make sure to make Fable 5.2 MAX thinking the default …
    make the newest Fable model always the default without me needing to tell you to change that. I want it to
    automatically adjust"). Built in: `MODEL = 'claude-fable-5-2'`, `EFFORT = 'max'`, `MODEL_AUTO`, `MODEL_LINE =
    'fable'`, `MODEL_BEFORE = 'claude-fable-5-1'`. **The list** (`checkModels`: on every open once a key is in, at
    Start, and on coming back to the foreground after `MODEL_RECHECK_MS` = 6 h; a failed look is repeated after a
    minute at the earliest; 12 s timeout; quiet when it fails): `GET https://api.anthropic.com/v1/models?limit=1000`
    with the key, `anthropic-version: 2023-06-01` and the browser-access header (the endpoint answers browsers:
    `access-control-allow-origin: *`, checked Nov 10). `newestOfLine(list, line)` picks the newest model of the
    line: the list's own `line` field decides (Anthropic: "do not infer a line from the id"; only a list without the
    field is read by id), only plain ids count (`claude-fable-6`, a dated snapshot — never "-fast", "-preview"),
    models on their way out (`lifecycle` deprecated/retired) and models that take no images are left out;
    `newerModel` ranks two ids of one family by version (5.10 > 5.9, the plain id over its dated snapshot), anything
    else by release time (`created_at`; an epoch value = unknown), then by the list's order. **Remembered at once**
    (`modelFound` → `S.modelSeen` { id, name, created, efforts, maxTokens, told, before }): the next open starts on
    it from the first request, list or no list. **The model in force** (`S.model`, `useModel`) is the first of
    `modelChain()` = `modelOrder(seen, MODEL, MODEL_BEFORE, BUILT_AT)` not turned down in this open: the list's
    newest when it is NEWER than the built-in model (an id whose version cannot be set against the built-in one's is
    newer exactly when released after this build), then `MODEL`, then the list's newest when older, then
    `MODEL_BEFORE` — the list only ever moves the model UP. **Never under a running session** (`modelIdle`:
    not running, listening, asking, a request in flight or a role play): `modelWaiting` holds until `stop()`
    (1.5 s after), the next `start()`, or the foreground (`modelAdopt`); once per newly found model that is
    answering, `modelTell` sets the status "Now on Claude Fable 6 — the newest Fable, taken automatically" and a note
    ("A newer model is out: … (before: Claude Fable 5.2). Nothing to do — only its price per token may differ").
    **The effort** is `EFFORT`, or the deepest one the model lists below it when its `capabilities.effort` does not
    list `EFFORT` (`deepestEffort`, `effortFor`); `max_tokens` is capped by the model's own `max_tokens` when the
    list gives one (`modelCap`). **One door** (`claudeFetch(body, signal, deep)`): the answer (`send`, deep except a
    role card's briefing), the role play's lines (turns and head starts, both through `lineRun`: 13d), the storyline
    routing call and the digest all go through it — it puts the model in force (and with `deep` the effort in
    force) into the body; a request sent in FAST MODE (`body.speed`, 13d) that is turned down goes again at once at
    standard speed, before the model is called into question and without counting as a try of it; and on a
    400/403/404 it asks
    `modelRefused`: a 404 / `not_found_error` (unknown to this key, whatever it did before) or a 400/403 from a
    model that has never answered (`S.modelOk`, set by `modelWorked` on the first 200) and whose message is not the
    account's trouble (credit, billing, balance, quota, usage limit) puts the model in `modelNo` for this open,
    moves to the next in line, shows "Claude Fable 7 turned the request down (HTTP 400 · …) — answering with Claude
    Fable 5.2 instead. It is tried again the next time the page opens." and the SAME request goes again at once
    (≤ 4 tries); when every model in line turned it down the request is at fault: `modelNo` is cleared, the model
    goes back to the top and the failure is reported as usual. The two quick looks keep their own fixed model
    (`PAGE_CHECK_MODEL`, Haiku 4.5: their prompts and `max_tokens: 5` are tuned to it — Haiku 5.5 thinks by default
    and would need testing with a key); `modelWatch` reads the same list and says so when Anthropic is retiring a
    model in use (a note at most every three days for the quick look's model, a line in Settings). **Manual**: a
    model or an effort CHANGED in Settings (`sheetModel`/`sheetEffort` = what the sheet showed) is used as typed
    until the page is closed (`modelManual`, `effortManual`: no auto-pick, no stepping back); an emptied model field
    goes back to automatic; while the sheet is open its two fields follow the model unless typed in. **Shown**:
    `#modelNow` in Settings (`modelNote()`: "Claude Fable 5.2 at max · the newest Fable Anthropic lists for this key
    (checked 9:05 PM)", "… found on an earlier open; Anthropic's list could not be read just now (HTTP 500 …)",
    "… turned the page's request down (…), tried again on the next open", "it takes over when the session is
    over", "xhigh is the deepest effort it offers", "typed in here…"), the build stamp ("Lens Loop · build … ·
    Claude Fable 5.2 · max"), the diagnostics' first line (the model, the line of fallbacks, the list's size).
    **Prices** (`PRICES`, `priceFor` → [input, output, cache-read share, known]): Fable 5.2 $8 / $40 with cache reads
    at 2.5 % of input (5.1: $10 / $50, 2.5 %; older models 10 %; Opus/Sonnet 5.5: 5 %) — the cost lines used 10 % for
    every model before; each request is costed at the model that answered it (`req.model`), and a model the table
    does not know (a Fable newer than this build) at the newest Fable's price, shown with "≈". **Fable 5.2 on the
    API** (the migration guide, checked Nov 10): adaptive thinking always on (no `thinking` field is sent), effort
    low…max with `max` accepted, no `temperature`/`top_p`/`top_k`, no prefill, thinking blocks never sent back —
    all as the page already did for 5.1; `test/model.test.js` keeps those out of every request. Not testable here
    without the author's key: a real request to `claude-fable-5-2` — which is why the page steps back to
    `MODEL_BEFORE` by itself if that model should refuse. `test/model.test.js` (the picker, the order, the effort,
    the names, the prices, the page's own constants) and `test/model.e2e.js` (today's list; a Fable 6 appearing; the
    list unreachable; a model withdrawn; a newer model refusing; a key without the built-in model; no credit; a
    request no model takes; a model without max; the list arriving mid-session; a typed model). Every other browser
    test answers the list request with an empty list (`ctx.route('…/v1/models**')`), so none of them reaches the
    real API.
12. **Answer panel.** "ANSWER:" headline, storyline tag, cost/latency readouts (cached tokens counted), history
    of 40, copy, Read button, settings sheet, intro text, privacy/terms pages, PWA icons. **A verdict stays in the
    panel, big and bold, and never opens the feed** (`verdictOf(a, loose)`, `isVerdictText`, `showVerdictPanel`;
    `.big-answer.verdict`, `.verdict-key` 104 px in the accent colour, `.verdict-text`): the letter of a
    multiple-choice option ("B) …", "C.", "(D)", "3)", a bare "C"), Yes/No/True/False, or a bare value with units —
    the question's label in front is stripped ("Q1: C) …", "Question 3 — B.", "#4 D)", "1. C)", "Option C:", "The
    answer is B)") — never an answer with a ROLE:/TASK: line, nor a title that merely starts with "A " or "B-".
    **Two layers, so it does not hinge on the model's wording**: the quick look judges the PAGE (`CHOICE` — a
    question with lettered/numbered options, any subject, true/false, fill-in-the-blank → `frame.choice`, meta line
    "a question with options"; with a lock it is a different task and the lock lets go), and with `frame.choice` the
    verdict is `loose`: "C Water…" is option C and even an answer line with no option mark is shown big (no key,
    ≥40 px). The rules tell the model the ANSWER line begins with the option itself (no "Q1:", "Option", "Answer")
    and that the explanation never narrates the frames. `displayAnswer`, `streamToPanel`, `showRecalled` and
    `renderCurrent` route on it; a feed open over the panel is closed first. Text to read aloud (role lines, a
    letter, a description) keeps the feed. `test/verdict.test.js` fixes the boundary, `role-cards.e2e.js` steps 7
    and 3e check the rendered panel.
13a. **Status notices hold.** `setStatus` stamps `statusAt`; the 250 ms ticker leaves a fresh `armed` notice alone
    for `NOTICE_HOLD_MS` = 2.5 s (`noticeHolding`), so "Moving on", "Keeping the Patient role play", "Case notes
    collected (2 pages)" are readable instead of being overwritten by the session line on the next tick.
13b. **The live role play** (the author's spec; Dec 26: "make sure my current paragraph I should read from stays on
    until I am done reading it from my screen 100% … recognize different tasks (eg switching between being a patient
    and a doctor) when given automatically without me needing to tap on the phone to stop recording or whatever …
    start the role play without me needing to say 'I am ready' literally"). A speaking role card brings a BRIEFING —
    `SCENE_SYSTEM_RULES`/`SCENE_PROMPT` and `SYSTEM_RULES` rule (1) both ask for it — "ANSWER: title", "ROLE: <the
    role on the card, whose lines CLAUDE writes>", then markdown with exactly **Setting:** / **Talking to:** (the
    other party: the doctor or nurse for a patient's, relative's or carer's card, the patient for a doctor's) /
    **Background:** / **Tasks:** (four or five bullets) and the cue *The role play starts by itself — the <role>'s
    lines follow, one at a time.* It is locked like any role lock and runs at its own `BRIEF_EFFORT` = `low`
    (streamed, no storyline routing call before it) — it is read off the card — whatever the role play's lines run
    at, and goes onto the wire `BRIEF_AFTER_MS` 400 ms after the first line was asked for (the line, one picture,
    first; the briefing, several pictures heavy, after it: on a slow connection the two uploads do not share it — a
    first line asked for ahead of the look, 13d, has had that lead already).
    **It STARTS BY ITSELF, AND WHEN THE CARD IS RECOGNISED** — nothing to say, nothing to tap, and no waiting for the
    briefing (the author, Dec 26 evening: the switch between roles "way way way way 1000% better"): `snapProceed`
    calls `startConvo()` in the same moment as `send(frame)` asks for the briefing (`roleLock.played` keeps a
    briefing that arrives later, or is asked for again, from starting anything a second time; `displayAnswer` still
    starts it for a card recognised "by the answer", and `snapProceed` when the briefing came from memory; only while
    `running`, never in Answers only). The panel is the new role's at once — `.convo-who.fresh`, large, in the accent
    colour, "…" and the note "the Doctor's first line is coming · 3 s — nothing to say or tap" — with what the quick
    look read off the card (role, setting, first task) standing in below the line (`convoBriefHtml`) until the
    briefing streams into that small print (`convoOf(req)`: `renderCurrent` → `convoBriefIn(…, false)`,
    `displayAnswer` → `convoBriefIn(…, true)`; never drawn over the panel; the 250 ms ticker leaves the role play's
    status alone meanwhile; a briefing that fails beside a running role play is a note, and is asked for again). The
    first line is written from the card itself — its photo opens the conversation — and `convoRules` says "BRIEFING:
    (not written yet — work from the card's photo; a first look read it as: SETTING … — first task: …)" until the
    briefing is whole (`c.brief`), from which turn on the rules carry it.
    The opening line is asked for with `START_CUE(role)` ("[The role play begins. Open the
    conversation with your first line as the <role> …]"); the clock (`convo.startedAt`, `convoBegin`) starts with the
    first words heard, not with the card, so preparing costs no time. "I'm ready" (plain `READY_RE`, or "Lens, I'm
    ready") starts ANOTHER go at a card whose role play is over — with a FRESH first line (`startConvo(true)`: no
    remembered line, no head start); said from habit while one is on and nothing else was said yet, it is nobody's
    turn. (How the first line of an automatic start is come by — remembered, taken over from a head start, or
    asked for now, in fast mode — is 13d.)
    **The lines are there to be read out, and a line STAYS until it has been read to its end.** Claude writes the
    lines of the card's role (`convoRules(c)`: in character, 1–3 sentences a turn, asks for information, raises two
    or three of the card's worries one at a time, works through the tasks, never feedback, never narration; told that
    each reply is put on a phone screen and usually READ ALOUD, that the user's turn is what the microphone heard
    from the other party, and what the app's two bracketed cues mean; the briefing and `S.sceneCharacter` voice notes
    in the cached system block); the other party is `counterpartOf(role)`. Every partial transcript and every
    finished stretch of speech is laid against the line on screen (`convoInterim` / `convoSaid` → `convoRead` →
    `readAlong(line, base, heard, mode)`: a local alignment, a word in common +2, a misheard or missing word −1;
    `sayWord`, `wordEq`) → null, or `'read'` (the stretch reads the line), `'split'` (it reads the line and says other
    words before or after it: `before`/`after`), `'again'` (the line, read already, once more from its top). **Words
    that read the line are nobody's turn**: they move the highlight (`paintLine`: `.w.read` faded, `.w.cur` underlined
    in the accent colour; `convoScroll` keeps the word in view in the panel's own scroller) and nothing is sent — in
    the build before, every sentence read out went to the model as the other party's words and its reply replaced
    the paragraph in the middle of the reading. Only the rest is a turn (`convoHeard`). Partials move the place as
    the words come; the finished stretch settles it (`ln.base`, `ln.hits`) and takes back what its first words
    seemed to read when the stretch as a whole was somebody's own sentence. `lineState(ln, now)`: `'unread'` |
    `'reading'` (begun — two words in their place — and a word of it heard within `READ_STALL_MS` 8 s; only
    `READ_SOFT_MS` 2.5 s while no more than three words were heard or the reading broke off into other words,
    `ln.soft`) | `'done'` (its last word heard + `READ_BEAT_MS` 0.7 s; or all but a word or two, then `READ_TAIL_MS`
    2 s — the tail was said, not heard) | `'left'` (begun, then given up). **`convoShow`**: a reply takes the screen
    only when the line there is not `'reading'`; otherwise it WAITS (`f.kept`; the note "the next line is ready — it
    follows when this one has been read", the status "the next line waits until this one is read") until the line is
    done or left (`convoTick`, five times a second); words the other party adds meanwhile fold into the waiting reply
    as into a provisional one.
    **Learned, not set — are the lines read out here?** (`S.convoReader`, `c.proof`, `convoKnown`, `convoReadOut`.) A
    line of six words or more read out plainly to its end is proof for the role play (`convoCloseLine`); two are
    remembered on the phone (`S.convoReader = true`); a whole role play of four turns with no line read out says the
    opposite (`false`: the lines are read silently and answered in one's own words — everything said is then a turn
    exactly as before, `readAlong`'s `'strict'` mode asking for a plain run of five words). Known (`'known'` mode):
    what falls into place is the reading going on, however the engine heard it — in mid-line the run may start
    further on, a short breath may hold one clear word (an in-order fallback, the longest common subsequence over the
    words that come next, when no run holds); a line not yet begun is begun at its top. Not yet known: a reading
    that stops short of the line's end is taken ON TRUST (`c.loose`; `READ_TRUST_MS` 6 s when it was word for word
    from where the reading stood, else `READ_SOFT_MS`): read on and it stands; if not, the stretch was somebody's own
    sentence — the line's opening words reflected back, "So you've been coughing for two weeks" — and goes as their
    turn, whole, the line unread again (`convoLoose`); the line's words INSIDE a sentence (words before and after)
    are never a reading. Read out (`convoReadOut`), a line never begun before the other party spoke again was never
    said: `convoUnsaid` takes it (and the cue that asked for it) out of the dialogue and joins their words to the ones
    it had answered.
    **Nobody answers: the next line follows by itself** (`convoCarryOnDue` / `convoCarryOn`, `CARRY_CUE` "[No reply
    was heard. Carry on yourself …]"): the line read and `CARRY_SOLO_MS` 1.2 s of silence when nobody else was heard
    over the last two lines (`c.otherLine`), `CARRY_DUO_MS` 6 s when the other party has been answering; once a line
    fetched this way was itself read out (`c.soloRun`), the next is fetched while the current one is being read (past
    60 %) and shows `CARRY_SHOW_MS` 0.8 s into the silence after it; a line given up past its middle, after
    `CARRY_LEFT_MS` 12 s of nothing at all; never for a line nobody began to read; a partial of other words lets a
    line fetched for the silence go.
    **No waiting on the pause**: a transcribed sentence of the other party goes out AT ONCE as a PROVISIONAL request
    (`convoSend` → `convoRequest`, the reply kept back from the panel), and the pause `S.convoPause` (default 0.6 s on
    top of ElevenLabs' own 0.8 s silence commit; `convoSchedule` → `convoPauseOver`) only decides whether a further
    sentence folds in (abort, resend both: `convoHeard`) or the request is committed (its reply may take the screen,
    `convoSettle` adds the turn to `convo.history`); words said while a reply is already coming onto the screen wait
    and go as the next turn (`pending`); partial transcripts with new words restart the pause, empty/repeated ones
    (keepalives) do not. The app's own cue — the start — is nobody's words: its request is never provisional and no
    pause is waited out before its line goes up (`provisional: !cont && !isCue(userText)`; words heard while it is on
    its way go as the next turn). Turns: streamed at **`S.convoEffort`, default `high`** (the author, Dec 26: "set
    the thinking mode for role play modes default from low to high" — `DEFAULTS.convoEffort`, `DEFAULTS.v` = 4, and
    `loadSettings` moves a phone that had stored the old default `low` to `high` ONCE, at `v < 4`; `low` chosen in
    Settings afterwards stays; `convoEffortNow()` = that effort or the deepest the model lists below it) with
    `max_tokens` = `convoTokens(effort, c.tokensUp)` (`CONVO_TOKENS`: low 800, medium 2500, high 6000, xhigh 12000,
    max 20000, ≤ 32000) — **thinking counts toward `max_tokens`**, so the old fixed 400 could be used up before the
    first word of a line thought through at high; a reply with no line at all (`stop_reason` `max_tokens`, or empty)
    is a failed turn: the allowance doubles (`c.tokensUp` ≤ 4) and it is asked again (a cue after 3 s, words with
    the next tick, a little later each time, three failures and they are let go — `convoTick` no longer re-sends
    failed words five times a second). The Settings hint says plainly a reply cannot arrive before the model
    produced it and that high takes noticeably longer than low; the status line shows "the first line is coming ·
    3 s" / "replying · 4 s" while a line is being thought through. All through `lineRun` → `claudeFetch` (13d);
    messages = the card photo (cache-marked) + a standing "I am the <role>" + the dialogue + the words heard with a
    bracketed clock note (`convoMessages`: "[Elapsed m:ss of about N minutes.]", "nearly up" from N−1 min, "final
    exchange … end with [End of role play]" from N min, N = `S.convoMinutes`, default 5).
    **Another card or task in the middle of a role play switches by itself** (`snap()` no longer stands down during
    one; the paired quick look runs as for any locked text, `roleKept` keeping a still picture from being looked at
    twice): `decideRole` ends the role play (`endConvo('another card in view' | 'another task in view')`, the dialogue
    saved) and takes the new card (its briefing, its role play) or task (a question, tabs, a writing task) at once —
    only a line being read out AT THAT VERY MOMENT holds it back: `convoReadingNow` = the line is `'reading'` AND a
    word of it was heard within `SWITCH_READ_MS` 1.8 s (`convo.switchTo` / `convo.switchFrame`, the status "Another
    card (Doctor) is in view — it takes over the moment you stop reading", the same under the line) — a line begun
    and broken off no longer keeps the next card waiting for the eight seconds a line begun is otherwise kept. A
    decision that is waiting belongs to its picture: a newer look drops it and forgets the picture
    (`cardWatchForget`), so it is judged afresh when it comes back. "Something else that asks for an answer"
    (`r.other`, the vaguest verdict) ends a RUNNING role play only once it has stayed in view `OTHER_STAY_MS` 2.5 s
    (`otherWait`: a window passed through on the way elsewhere must not end a conversation now that every change is
    seen within a moment); another card, a question with options, tabs, a writing task do at once. "A different
    card" whose role, setting and task read as the locked card's is that card read again (`sameCard`: same role,
    task words ≥ 80 %, setting ≥ 60 % or unknown → `{ same: true }`, "same card (read again)"), so its role play is
    not started over. **The 25-second speech hold does not apply to a speaking task**: a role
    card, and whatever follows one, is asked for and shown at once however much is being said (`frame.atOnce` in
    `decideRole`'s `go`, `finish`, `streamToPanel`, `roleRelookGo`; only "Lens, hold" keeps it back), and a role card
    does not queue behind the answer to an earlier picture (`snapProceed` lets that answer go).
    **The end**: "[End of role play]" in a reply → `c.closing`: the closing line stays to be read (the end is noted
    under it; `CLOSE_WAIT_MS` 9 s to begin reading it) and the role play is over once it was read (`convoTick` →
    `endConvo('finished')`); N+1.5 min; "Lens, next", "Lens, end the role play", a spoken "Lens, …" question, the
    Answers button, Stop or Listen stop end it at once. `endConvo`: once somebody spoke, the dialogue is saved into
    the storyline as a visual note `rp_…` ("Role play — the Patient's lines by Claude; heard: the doctor or nurse ·
    m:ss · card → line 3.2 s (at rest 0.4 · recognised 1.7 · first word 3.0) · head start · fast mode" — what the
    switch into it took, `switchText`, so the phone's real timings can be read from the storyline on Drive — then
    "Heard (the doctor or nurse): … / Patient: …" — no clock notes, no cues, no line that was never said); the card's lock STAYS, so the same card in view changes nothing, "I'm ready" starts another go and a
    different card brings its own. The status line reads `convoStatus()` ("Role play m:ss · Patient · reading 9/15 —
    the line stays | the next line waits until this one is read | the first line is coming · 3 s | replying · 4 s |
    listening | ready — it has started by itself" and then the camera's part — the author asked "is it still
    continuously taking pictures with role play mode?" — "· camera watching — another card switches by itself" |
    "· camera: a change in view — looking" | "· another card in view — it takes over when you stop reading"); the
    picture each watch look took shows in the corner of the viewfinder with the capture flash; the panel shows
    `.convo-who` (the role and the clock, ticking) /
    `.convo-you` ("Heard: …") / `.convo-line` (30 px, the words as `.w` spans, the reply as it streams) /
    `.convo-note` / `.convo-end` / `.convo-brief` (the card's briefing below, in small print, each label on its own
    line, its cue left out); the meta line the turn, the first word's delay, the effort (", fast mode" when the
    line last asked for ran in it), what the switch took ("card → line 3.2 s, head start") and how the card was
    recognised (`frame.roleLook`). `test/readalong.test.js` fixes the read-along (which words read the line, in
    every mode; reflected words; short lines; 400 readings through a noisy engine; the other party's answers never
    taken for a reading; the line's states), `test/convo.test.js` the rules, counterparts, messages, clock, cues,
    the transcript, when the next line follows by itself, which line was never said and the spoken ways in and out;
    `role-cards.e2e.js` part 5 runs a whole role play in which nobody reads the lines out (the start by itself, eager
    send, fold-in, waiting words, the model's close, another card, "Lens, next", "I'm ready" for another go, the
    saved transcript, the camera looking on); `test/role-play.e2e.js` runs the three ways it is used — A two people,
    the lines read out (reading never a turn, the line kept while the next waits, the unread line dropped, the
    Doctor card and a question taken in mid-play with the 25-second hold in force); B alone (the next line by
    itself, fetched ahead, the closing line kept until read); C the lines not read out (reflected words are the
    speaker's own turn); D the switch, timed (13c).
13c. **The card watch: another card is seen within a moment** (the author, Dec 26 evening: "It still recognizes
    different roles during the 'switch period' very slow; make that way way way way 1000% better" and "Is it still
    continuously taking pictures with role play mode? If so, make sure that's still there"). What was slow: the
    switch was noticed by the ten-second tick or by the coarse 48×36 comparison — to which two cards of ONE LAYOUT
    are the same picture (`sameScene`, and no `docSig` when the screen fills the view), so the tick skipped them
    until something else moved; then came a "same or different?" look, the paired look (two full pictures), the
    whole briefing, and only then the first line with its 0.6 s pause. Now, **while a role card is locked**
    (`cardWatchOn`: running, a role lock, Tasks on, not Answers only, a key):
    * `cardWatchTick` (a `setTimeout` chain from `start`, stopped in `stop`) takes a FINE fingerprint of the live
      picture every `CW_MS` 300 ms — every `CW_FAST_MS` 150 ms while it is not at rest — `fineSig()`: the video
      drawn 768 px wide and halved three times to `CW_W` 96 cells across (each halving a plain average of four
      pixels in any browser, so a cell is the mean of 64 samples of its own area; a 96×54 read-back, a few ms).
    * `cardWatchStep(st, sig, now, env)` (pure; `cw` is its state): against the look before and against the
      pictures the quick look has already judged (`st.refs`, ≤ `CW_REFS` 8), after a straight-line fit of the
      exposure (`fineFit`: gain 0.7–1.4 and offset, restless blocks left out — `fitSkip`), BLOCK BY BLOCK (4×3,
      `blockDiff`): a block has moved when more cells than its limit changed by > `CW_T` 9 or its mean difference
      is over its limit, the limits (`blockLimits`) being three / two and a half times the calm end (30th
      percentile) of that block's own last twelve looks, never under `CW_FLOOR` [3 cells, 1.2] — sensor noise,
      moiré and tremor are allowed for where they occur, a video tile is restless for itself alone, a heading that
      changes counts in its block. At rest = every block unmoved for two looks. At rest and unlike every judged
      picture → **`'look'` → `snap('watch')`**: the capture is new whatever the coarse fingerprints say, goes
      straight to the paired quick look (no `looksSame` first under a role lock — the paired look says "the same
      card" itself), 300–450 ms after the picture came to rest. What a look of the watch costs on the phone is
      measured (`cwCost`) and the watch never takes more than a sixth of the time (`next ≥ 6 × cwCost`); Settings →
      diagnostics shows it ("card watch: known · a look every 300 ms, 4.1 ms each · 2 judged pictures · "the same
      card" 1× in a row · 3 quick looks asked for by the watch this session"), and a look that kept the card
      leaves its picture in the Captures folder on Drive ("Capture 7.41.02 PM · looked at — same card", one every
      few seconds at most) — the two things to ask the author for when the switch misbehaves on his phone.
    * `cardWatchSaw(st, frame.fine, lookKind(r), now)` after every quick look: `'new'` (a card, a question, another
      task) → that picture alone is known from here on; `'same'` (the locked card, more of a task, notes) and
      `'none'` → added to the known pictures; `'none'` is looked at again after `CW_RELOOK` 1.5 s and 3.5 s (a card
      first caught out of focus keeps its cell means when it sharpens); `'fail'` teaches nothing (and
      `decideRole` no longer marks a picture whose look FAILED as kept). The picture is known from the moment the
      look answers (`st.match = true`), not from the watch's next look on. `frame.fine` is made at every capture
      while Tasks is on, so the first card's own look already teaches the watch.
    * spacing and cost: ≥ `CW_GAP_MIN` 0.7 s between looks; a change across the picture (`CW_BIG` 4 % of the cells
      unlike ANY judged picture — what another card is) after `CW_GAP_EVENT` 0.9 s with the last `CW_RESERVE` 2
      looks of the bucket kept for it (`CW_BUCKET` 5, one more every `CW_REFILL` 5 s); small changes (a pointer, a
      notification) and slow drift follow `CW_GAPS` 1.5 / 3 / 6 / 10 s once two answers in a row were "the same
      card"; a picture that is never still (a phone held in the hand: `CW_WARY` 6 such answers) 6 s, twice as
      many 10 s — no more often than the tick did; a calm minute (`CW_FORGET`) starts the count over. A still
      picture costs NOTHING: the tick asks the watch first (`cardWatchSays`: `'known'` / `'moving'` → no capture
      at all; `'new'` → fresh; `'off'` — not looking, or not at rest for `CW_MOVING_MAX` 8 s — → the tick decides
      as it always did), and the coarse `watchFrame` stands down while the watch has a say.
    * the paired quick look is lighter and safer: the locked card goes as a smaller copy (`makeSmall`, ≤ 1280 px,
      made once when the card is locked — still legible) with what is known of it in words ("It was read as: ROLE
      … — SETTING … — tasks: …", every task of its briefing: `briefTasks`), SAME now also covers "scrolled,
      zoomed … only a part of that card in view", and "when two cards are in view, go by the one that takes up
      more of the photo"; every quick look goes through
      `quickLook(body)` with `LOOK_TIMEOUT_MS` 9 s (one look runs at a time, so one that never came back left the
      camera blind for the rest of the session).
    * a remembered briefing must be THIS card's (`briefFits(card, text)`: the ROLE line and most of the look's task
      or setting words) — two cards of one layout share a fingerprint, so `recall(…, card)`, `memoryHit(…, fits)`,
      `cacheFind(…, fits)` and `cacheStore` (an entry belongs to its role) keep the patient's briefing from being
      replayed under the doctor's role play.
    `test/watch.test.js` (58 checks on synthetic pages: the fingerprint; another card of the same layout seen where
    the coarse comparison sees one picture; a known picture at rest never looked at — with noise, exposure drift,
    a video tile; a new one looked at 300–450 ms after it rests — also when only its heading differs, also beside
    a moving tile; re-looks; spacing, metering, the wary rules; what the tick is told; `sameCard`, `briefFits`),
    `test/convo.test.js` (the rules before the briefing is in, `convoReadingNow`, the settings move, the
    allowance) and `test/role-play.e2e.js` part D: two cards of one layout — the card at rest costs no look for
    12 s; the other is looked at ~0.4 s after it appears, ONE look with the small copy and the tasks in words, no
    "same or different?"; the panel is the Doctor's ~0.45 s after the card appeared; the first line asked for
    first and the briefing 400 ms after it, the line at high with 6000 tokens, the briefing at low; the line on
    screen 20 ms after it was asked for and 3 s before the (held-back) briefing fills in below it; back to the Patient card in mid-line: it
    waits while words keep coming and takes over 1.9 s after the last one, its briefing from memory (the
    Patient's, not the Doctor's); something else in view for a second changes nothing, staying 2.5 s it is
    answered; a quick look that hangs is given up after 9 s and asked again. (Timings with a stand-in for Claude
    that answers at once: on the phone the quick look's own second or so, and at high effort the model's thinking
    before the first line, come on top — neither could be measured here without the author's key. Since Dec 28
    the two no longer add up — 13d — and every switch is timed on the phone itself.)
13d. **The switch between roles, faster at the SAME effort** (the author, Dec 28, of the build with 13c: "The way it
    is right now is perfect! It would be only more ideal if we could make the switch between roles even way way
    faster while keeping the same effort as right now - is that possible?"). What stood between another card and
    its first line: the watch finding the picture at rest (≈ 0.4 s), the capture, the quick look (a second or so on
    the phone), and THEN the model thinking the line through at high. Nothing here touches the effort: the model,
    `convoEffortNow()`, `convoRules`, `CONVO_TOKENS` are as they were, for every line.
    * **The head start** (`S.convoHead`, default on — a checkbox in Settings; `headStart` { frame, f, at, card }):
      under a role lock, a picture the watch does not know that has come to rest (`frame.novel` = `!cw.match` at
      the watch's look — also a card of the SAME layout as the locked one, which differs from it in a few cells
      only; not the watch's second look at a "nothing to read" picture) is, more often than not, the next card. So
      `snapGo` asks for its FIRST LINE in the same moment as the quick look (`headStartDue` → `headStartGo(frame,
      null, 'look')`, first on the wire) by a request that names no role: `headRules(card)` = "WHICH ROLE. … YOU
      play that role: the one the card is written for … The FIRST line of this reply is exactly "ROLE: " plus that
      role … If the photo shows no role-play card at all, reply with the single line "ROLE: none"" + the turn's
      own `convoRules` with "the character" for the role; `headMessages` = the card's photo and the opening cue
      asking for the ROLE line first (nothing cache-marked: no later request shares its opening); the role play's
      own effort and allowance; fast mode as for any first line. The look then decides as it always did
      (`decideRole` is untouched by it), and `headStartAfter(frame)` settles the head start right after: **a new
      card** → `startConvo` has taken the request over as the role play's first line (`headStartTake`: `f.c = c`,
      `c.inFlight = f`, `f.userText = START_CUE(role)` — it joins the dialogue as the cue by name and the line,
      like any first turn), its thinking a look's length ahead; **anything else** (the same card moved, a desk, a
      question) → aborted (`headStartDrop`). NOTHING of it is shown before the look has said "a new card". The
      reply's ROLE line is taken off as it streams (`headText`: `f.head` { raw, read, ok, role, skip, why }; bold,
      a blank line before it, a full stop are tolerated; a first line of 80 characters with no break is no ROLE
      line) and laid against the role the look read (`roleAgrees`: the same words, case / articles / a qualifier
      aside — "Junior Doctor" is a Doctor, a GP is a doctor — and the same LAST word: "Patient" is not "Patient's
      mother"): a line written for another role, or with no ROLE line, never reaches the screen — the request is
      let go and the line asked for the usual way, by name (`headRoleOk` when the ROLE line arrives after the
      take-over, `headStartTake` when before; the meta line says "head start let go (it read the role as Nurse)").
      **A card that WAITS for a line being read out** (`convo.switchTo`) has its first line fetched DURING the
      wait (`decideRole` → `headStartGo(frame, r.card, 'wait')`, the rules then carrying what the look read: "A
      first look read the role as "Doctor"" and the setting and first task): it is on screen the moment the
      reading stops ("fetched while the line before was read"); a waiting decision that is dropped, or a role play
      that ends while one waits, takes its head start with it. **Metered** (`headBudget`, `headBudgetTake` /
      `headBudgetSaw`, pure): `HS_BUCKET` 3 in hand, one more every `HS_REFILL` 15 s, and one that was USED goes
      back in (cards shown one after the other all get theirs); after `HS_MISSES` 3 in a row
      for nothing (a phone being moved about, a card being scrolled) none until a look has found a new card again
      — with or without a head start — or `HS_REARM` 90 s have passed; a head start for nothing costs the picture
      read once by the model, a few cents. **Not** for the locked card itself back in view as it was photographed
      (`fineLike`, `OPENER_LIKE` 0.6 % of the fine cells — something else had passed in front of it), not for a
      picture whose card's first line is remembered (`openerLike`), not in Answers only, not under "Lens, hold",
      not when switched off. Backstops: `headStartSweep` (from the watch's tick) lets go one that nothing took or
      dropped within `HS_MAX_MS` 15 s; Stop and Start drop it; a head start whose own request failed is simply
      not taken (`f.failed`; if its thinking used up the allowance the usual request gets twice as much).
    * **Fast mode** (Anthropic, Nov 9 2026: `speed: "fast"` on Claude Fable 5.2 in the Messages API, no beta header;
      the same model with a faster inference configuration, "no change to intelligence or capabilities", up to
      2.5× the output tokens per second — the thinking before a line is output — at twice the token prices, $16 /
      $80 per million; it does not shorten the time to the first token of all). `S.convoSpeed`: **`'first'`** (the
      default: the FIRST line of a role play — `first` in `convoRequest`, and every head start), `'all'` (every
      line), `'off'`; a select in Settings; `fastWanted(first)`; `body.speed = 'fast'` is set at those two places
      only and never on the briefing, the usual answers or the quick looks. Fast mode has rate limits of its own
      and is not offered for every model or account, so **a fast request that is turned down** (`FAST_STATUS`
      400/403/404/429/529) **goes again AT ONCE at standard speed** inside `claudeFetch` (`delete body.speed`,
      not a try of the model, and BEFORE `modelRefused` is asked: a refusal of fast mode never steps back from
      Fable 5.2); only when that request then gets through does fast mode rest for the model (`fastDown` →
      `fastNo[model]` { until, why, at }, `fastOpen`, `fastRest`: a limit — 429/529 — for what `retry-after` says,
      else `FAST_REST_MS` a minute, 5 s – 5 min; a refusal until the page is opened again). A passing limit is
      said in Settings and the diagnostics only (no banner over the role play: the line came); a refusal that
      lasts for the open gets one note ("Fast mode is not available for Claude Fable 5.2 with this key (…) — the
      role play's lines run at standard speed. It is tried again the next time the page opens."). After the call `body.speed` says
      whether the attempt that got through was sent fast; the reply's own `usage.speed` has the last word
      (`f.fast`), and a line that ran fast is costed at `FAST_PRICE` 2 × the table's prices, input and output
      (`lineRun`). Requests at different speeds share no prompt cache: with `'first'` the second turn writes the
      role play's cache anew (a few thousand tokens, once per role play). The API version header stays
      `2023-06-01` (optional inputs are added under every version; `2026-10-21` only removes `temperature` and the
      like, which the page never sent). `speedNote()` / `speedLine()` → `#speedNow` in Settings ("fast mode for the
      first line after a card · last used 8:03 AM (Claude Fable 5.2) · head start on", "… resting until 8:04 AM
      (HTTP 429 …) — standard speed meanwhile", "… not available for Claude Fable 5.2 with this key (…), tried
      again on the next open") and the diagnostics.
    * **A card's first line, remembered** (`openers`, ≤ `OPENERS_MAX` 8, the session's; `openerKeep` from
      `convoSettle` for a first line that is whole; `openerFor(list, card, effort, model)` — `sameCard`, and only
      for the model and effort in force now): a card that comes back into view — the patient's card again after
      the doctor's — opens with the line it opened with before, AT ONCE: no request, no head start (`startConvo`:
      the cue and the line go into `history`, `turns` 1, the line `settled`; the meta line says "from memory").
      "I'm ready" asks for a fresh line all the same, which then takes the remembered one's place.
    * **One request code for every line** (`lineRun(f, body)` — `convoRequest` builds a turn's request and hands it
      over; `headStartGo` a head start's): the words collect in `f` and, once `f` belongs to a role play (`f.c`:
      from the start for a turn, from the take-over for a head start), go onto the screen (`lineIn`) and join the
      dialogue (`lineEnd`); `lineFirst` notes the first word; `lineFail` is the failed turn as before (asked
      again, the allowance doubled when the thinking used it up). `mine()` = the role play's request in flight, or
      a head start nobody has let go (`f.gone`).
    * **Timed, on the phone** (so the real numbers can be read without the author's key in hand): `frame.snapAt`,
      `frame.capMs` (what the capture took), `frame.movedAt` (the watch saw the picture lose its rest:
      `cw.unrestSince`), `frame.lookAt` / `frame.lookBack`, `frame.waitedUntil` (a card that waited for a reading:
      timed from the take-over); `convo.t` { t0, rest, cap, back, open, asked, first, shown, head, fast, role };
      `switchDone(c)` when the first line goes up (`convoShow`, or a remembered line) → `switchLog` (the last 6);
      `switchText(t, who)`: "Doctor — card → line 3.2 s (at rest 0.4 · recognised 1.7 · first word 3.0) · head
      start · fast mode" — in the meta line (short form), in the saved role play's first line (so it reaches the
      Drive `.txt`), and in Settings → diagnostics ("role switch: fast mode … · head start on — 4 asked for, 2
      taken over, 2 let go (last: not a new card) · 2 first lines remembered", then the last four switches with
      "capture 180 ms"). **When a switch still drags on his phone, that line says which part it was.**
    What could NOT be measured here (no key): how long Fable 5.2 thinks about a first line at high, at standard
    speed and in fast mode; the quick look's real duration; whether the author's account has fast mode in its
    tier (if not, the first fast request is turned down once, the note says so, and everything runs at standard
    speed). With the test stand-in — a 1.2 s look and a 0.4 s line — the line is on screen ~50 ms after the look's
    verdict instead of 0.4 s after it (`role-play.e2e.js` E1). `test/head.test.js` (64 checks: which lines ask for
    fast mode, its rests, its price; the meter; `roleAgrees` both ways; the head start's rules and message; its
    reply read as it streams — whole, in pieces, bold, "ROLE: none", no ROLE line; remembered lines; `switchText`;
    and the page's wiring: the speed set at two places only, the retry at standard speed before the model is
    questioned, the cost by `usage.speed`, the head start beside the look and settled after it, on screen only
    through `startConvo`) and `test/role-play.e2e.js` parts D–G: D3 the head start beside the look for a card of
    the same layout (one request, no role named, high, fast, the briefing 400 ms after it, not fast), D5 a card
    back in view opening from memory with no request; E1 a 1.2 s look and a 0.4 s line side by side, nothing
    shown while the look is out, the line up with the verdict, the next turn's dialogue (the cue by name, the
    line), standard speed after the first line; E2/E3 head starts for nothing (a desk, another desk, something
    passing through) let go unseen, none for the locked card coming back, three in a row for nothing → pausing
    (the diagnostics say so) → the next thing passing through not asked for → the next real card asked for the
    usual way → on again; E4 a reply naming another role never shown; E5 a card waiting for a reading while head
    starts pause: its line fetched after the look, during the wait, on screen with the take-over; F a fast request
    turned down with 429 and with 400: again at once at standard speed, the same model and effort, Settings says
    so (a note only for the refusal that lasts), the model not stepped back from, fast mode not asked for again
    meanwhile; G both switched off: the line after the look, by name, at standard speed.
14. **The screen in the frame, whatever the angle** (the author's spec: "regardless of how acute the angle … it should
    always read the entire screen"). Every capture (`captureFrame`) finds the bright rectangle of the laptop screen
    (or page) in a 192-px grey copy of the sensor frame — `screenQuad`: Otsu's split between the room and the screen,
    which must be BRIGHT (mean ≥ 90) and far brighter than the room (≥ 45 apart; two shades of a dark desk are not a
    screen); then `screenAt(thr)`: every bright region ≥ 1 % of the frame is a candidate with its four corners (the
    diagonal extremes), `fill` (a rectangle ≈ 1, a round lamp ≈ 1.57), aspect (0.4–3.5) and `cut` (which frame edges
    it runs into), and the screen is the largest region SHAPED like one — a rectangle not cut off — else the largest
    cut on one edge, else the largest of all (a window behind the laptop, bigger and cut off, loses to the screen; a
    lamp never merges). Several splits are tried and the LARGEST clean rectangle among them is the screen: higher
    splits toward the 99th percentile when a lit room puts desk, walls and screen on the bright side together (one
    blob off the frame), and LOWER splits (0.75…0.22 × Otsu's, floor 28; they count only when clean, since the
    room's own grey taken in is a blob off the frame) for a screen seen at a STEEP ANGLE — an LCD dims hard
    off-axis, its face runs from dark at the far side (dimmer than the room) to blown-out at the near side, and at
    Otsu's split only the near part is "bright"; the black bezel keeps the whole screen apart from the room, so the
    low split takes in the dim far part. The look is a 320-cell copy (a real 6 mm bezel is three cells wide, so it
    survives the low splits). The author's own framing (the old frames' 48×36 fingerprints on Drive: a smooth
    gradient, dark top to blown-out bottom, bright area at three frame edges) is exactly this: close, steep, the
    screen overflowing — so the zoom-out / ultra-wide path and this low-split path are what his captures hit. Other
    clean rectangles lying close by (their union box ≤ 3× their joint area: the two panels of a page split by a dark
    bar, the boxes of a dark-themed page) are joined and the joined set's own corners used — one screen, straightened
    — or the `union` box when those corners hold no rectangle. **A screen LARGER than the view** (the author's real
    captures of Oct 15, read back from the Captures folder: the phone ~15 cm from the screen looking up at it, the
    page off the right, the top and the bottom even at 0.5×) is a cut-off bright surface at Otsu's split covering
    ≥ 40 % of the frame (`overflow`); at the higher splits its blown-out centre / moiré is a clean rectangle — and
    the old "largest clean rectangle" rule took THAT for the screen (27–39 % wide), zoomed in on it and sent the
    model a patch of white. Now a clean candidate inside an overflowing surface, under 60 % of its area, passes only
    if `ringDark` holds — the ring one to four cells outside its box is under 0.72× as bright as the inside (a real
    screen has its bezel and the desk round it; a patch has the same surface going on): otherwise the cut-off
    surface stays the answer (`test/screen.test.js` 6d; the real captures run through `run-finder.js` confirm it).
    A cut-off screen is STRAIGHTENED too (`captureFrame` rectifies whatever was found): its corners on the cut
    sides lie on the frame's edge, so the part in view comes out with its own edge upright and the lines of text
    level, the room left out — far more legible than the raw frame — and goes with the cut note ("the right edge of
    the screen may lie outside the photo…"); the meta line says "screen cut off on the right — the part in view
    straightened". The night-time dark-desk tests were not enough: a
    real room has walls, a lamp, a silver laptop body; the realistic scenes (lit room, window behind, far screen with
    a lamp, split page) are in `test/screen.test.js` 6c, and the author's own screenshots were pushed through the real
    finder + GPU rectifier as warped "phone photos" (scratch work, not committed). `screenWhy` says why nothing was
    found — then
    `screenFind` adds a margin and `rectify` STRAIGHTENS it with a homography on the GPU (`glInit`, Heckbert
    square-to-quad, `RECT_MAX` 3200 px long side; an axis-aligned crop without WebGL) at the sensor's resolution.
    What goes to Claude is that straightened screen: the overview at `S.imgSize` plus up to 2×2 overlapping closer
    tiles when it holds more pixels than one picture carries (`tilePlan`: `TILE_MIN` 1900, `TILE_SIDE` 1500, 6 %
    overlap; `frameImages` labels them "The same picture in N closer tiles…"), so small print is read at the pixels
    the camera has. The frame also carries `docSig` (the straightened picture's own fingerprint, stricter than the
    hand-drifting frame's: `docChanged`, so a changed question in an unchanged layout is caught — made ONLY when a
    screen was found and straightened/cropped, since on a raw hand-held frame it would defeat the drift tolerance)
    and `leftSig` (the left 55 %: a tab's panel, see 15; always made). Closer tiles are made only when a screen or
    page was found: a desk, a hand, a blur go as one picture. Other bright pieces (`scattered`, `otherFrac`) stop
    the straightening only when they are of a size with the largest (≥ 25 %: the boxes of a dark-themed page →
    the union crop); a lamp or reflection is simply left out. A picture answered FROM MEMORY becomes a known
    picture too (`showRecalled` sets `lastSentFrame`), so the camera resting on it costs no further look. `screenNote` puts "screen straightened · 2 tiles · 1.8×" / "screen cut off on
    the right" on the meta line. `S.screenRead` (default on) switches it. `test/screen.test.js` fixes the geometry.
14a. **Auto-zoom, LIVE** (`frameLoopTick` every 400 ms while running, `S.autoZoom` default on, `zoomCaps` from the
    track): the live picture is looked at for the screen with the captures' own finder (`screenFind(video, w, h)`)
    and the lens moved ONE STEP at a time by the pure decision `framingMove(sc, cur, caps, base, missing)`
    (unit-tested in `test/framing.test.js`, 400 random runs): IN while the screen is under 80 % of the frame (the
    step ≤ 1.6, toward 90 % fill, CAPPED by the nearest frame edge's headroom from `boxFrac` — the lens zooms about
    the centre, so a screen off to one side would run out of the frame first — never past the edge, and no step
    < 1.06); OUT (× 0.72) while an edge is outside the frame (and "the whole frame is bright" counts as cut on every
    side); a touch out (× 0.9) when it fills the frame to its edges; BACK toward the chosen zoom (`baseZoom`, S.zoom
    default 1 = the main lens) once five looks in a row (2 s) saw nothing screen-like; nothing between 80 and 97 %.
    At the widest and still cut: the ultra-wide lens where the phone lists one apart (`wideLens`, once; the loop
    counts as busy meanwhile and `frameAdjusting` holds a capture until it was tried), else the part in view is
    ANSWERED AT ONCE (`cutAtWidest` → `frameSettled`; no more "three captures first") under a banner that stays
    with the answer (`moveBack`, once per 60 s, `banner.dataset.action = 'framing'`, which `send` leaves alone and
    the loop clears once the whole screen is in view): "From here the screen is larger than the camera's view (cut
    off on the right and top and bottom) — the part in view is read and answered. A hand's width further back, the
    whole screen fits." **The camera stays at 4K 16:9** (`openCamera`: 3840×2160 ideal, nothing larger): asking
    for the sensor's full 4:3 (4032×3024, tried Oct 15 00:40) gave the author's iPhone BLACK frames for seconds at
    a time ("bright side 0, the rest 0" in the Captures of 02:21–02:31, a black picture even sent to the model) and,
    after the camera was taken away and returned, a 192×144 stream — the "camera turns all black" and the blurry
    white preview of his screenshots. **`applyZoom` tries the advanced form first** (`{ advanced: [{ zoom }] }`,
    the one proven to move the zoom and leave the frame size alone), the plain form only if refused. **The camera
    watchdog** (`cameraCheck`) now also reopens the camera when the live picture has been BLACK for 5 s
    (`blackSince`, set by the live loop from the finder's "the frame is black"; 6 s of black, and only 8 s after
    the camera opened) or the stream came back at a TWENTIETH of the pixels this camera gave before in the session
    (`camBestPixels`; a camera that never gave more than 320×240 — a test fake, a cheap webcam — is left alone),
    with the placeholder saying "Camera restarting…"; a black capture is never sent nor remembered (`snap`: "The
    camera shows nothing yet"). The finder tells a black frame (99th percentile < 10) from a frame all of one grey
    (nothing to crop, as before) from a frame all of one bright shade (the screen fills the view) — Otsu cannot
    split a uniform frame, so these go by percentiles, not by its class means (a first cut that used the means
    called every uniform test frame "black" and reopened the camera for ever: `test/screen.test.js` 4 fixes the
    three verdicts). A cut-off region is straightened only when it is screen-shaped and sizable (`straight` and
    coverage ≥ 25 %); a cut-off sliver (a bright bar, a stripe) is not the screen's outline, and the frame goes whole. **The screen FILLING the view**
    (the phone close, or far off to one side looking across the screen at a question at the far end — the author's
    photo of a radical-expression item at the top left of a screen seen from the far right): the finder returns
    "the whole frame is bright (118 – 171): the screen fills the view" (both sides of Otsu's split bright) or a
    region cut on all four sides — either is `fills`: the frame goes as the screen does, with its closer tiles,
    the model told "the screen is larger than the photo — on every side", the meta line "the screen fills the view —
    read as it is · 4 tiles · text close-up". It is no longer "nothing much brighter than the room" (which sent the
    frame as ONE 1568-px picture with the question 230 px wide, unreadable) and no longer makes the loop ease back
    to 1× while the screen overfills the frame. **The text close-up** (`inkBox` / `inkBoxOf`, unit-tested in
    `test/ink.test.js`): on an 800-px grey copy (a question block 4 % of a 4K frame across is still two cells) in
    16×16 cells, ink is what lies WELL below the cell's OWN background (its 85th percentile): 45 or more, and three
    tenths of the ground — local, since the far side of a screen seen from an angle is dim all over and print there
    is dark on grey — and NEUTRAL (chroma ≤ 40: the coloured fringes of a moiré, a picture, a highlight are not
    print); a cell holds print when 1.5–50 % of it is ink on a page-like ground (≥ 50 and ≥ 0.4 × the picture's
    white), the ink is strokes, not blocks (when ≥ 70 % of a cell's ink lies in rows or columns dark from end to end
    it is a bar, a stripe, a block of colour — the role-card test's stripes and checkerboards), AND the page is FLAT:
    at most three tenths of the cell lies between the ink threshold and 15 below the ground. That last rule is what
    tells print from a MOIRÉ — the screen's pixel grid beating with the sensor's, a dense weave of dashes a few of
    which are dark enough to count as ink: measured on the author's own captures (the blank, moiré-banded frames of
    07:06–07:14 on Oct 15, `cell-stats.js` scratch work) a moiré cell has 36–54 % of its pixels in that in-between
    band, a print cell 3–30 % — ink depth, adjacency and chroma alone did not separate them. Touching cells cluster
    and the cluster with the MOST CELLS is the text (a block of lines is extensive; a cursor, a speck is compact);
    (cells one empty row apart join too — the lines of a widely spaced question, a stem and its options, are one
    block; columns apart stay apart; a cluster that never runs two cells wide — a column of specks, a seam — is no
    print at all; and the BARS along the top or the bottom edge — the browser's tab/address/bookmarks bars, the
    dock: a band of print touching an edge, five rows at most — give way to a cluster of its own clear of both
    edges with a third of the cells, and count for nothing when there is no such cluster (from a distance the tab
    bar or the dock outweighed the question, or stood in for it: a "close-up" of icons, `test/ink.test.js` 8);
    `strong` marks a BLOCK of print (≥ 6 cells, some row ≥ 3 cells wide, some
    column ≥ 2 deep — `rowMax`/`colMax`;
    the cells along the edge of a moiré band, half page half weave, make a line or a staircase, never a block;
    density was tried and rejected: real paragraphs fill 10–30 % of their box). Only a strong block goes CLOSE UP —
    its box with a margin, cropped from the picture at the camera's own pixels and sent as one more image ("The
    text in the same picture, close up … read the small print here") whenever the print covers < 55 % of the
    picture — the author's far-right photo yields the question and all five options crisp at 454×655 from a
    2016-px frame; his blank/moiré frames now yield none (they used to send the model a "close-up" of the weave,
    22–53 % of the frame, and the loop zoomed INTO it). On a screen LARGER than the view the close-up is cut from
    the FRAME as the camera saw it (`rawInk`, sharp, never resampled — the straightened part in view may stretch
    the far end threefold and leave it soft; the label says it is not straightened, lines may slope, letters be
    squeezed) and ANY print found goes (a one-line question, a small block at the far end: `strong` not required
    there; a whole screen in view keeps the block rule and the straightened picture); the margin round the box is
    a cell and a half (the last option of the author's GMAT item sat half outside the old three-quarter margin);
    print counts only when it lies ON the screen the finder found (`inkOnScreen`: the box's centre inside
    `boxFrac` — his fingers at the frame's edge and the keyboard below the bezel are "print" to the cell test);
    and every close-up has its CONTRAST EVENED (`evenContrast`: a 6×6 grid, each cell's 3rd and 92nd percentiles
    as its black and white, interpolated between cell centres, every pixel stretched between them on all three
    channels; a cell with under 60 between black and white keeps its white and takes its black 60 below, so blank
    page is not blown up into speckles) — print on the dim far side of a screen seen from an angle, grey on darker
    grey, reaches the model black on white; his 10:53 capture at 0.7× yields the GMAT question and all five
    options crisp from the 1024-px Drive copy alone. **A screen larger than the view is FRAMED BY ITS PRINT**
    (`framingMove`'s `ink` argument, from `inkBox(video)` on the live frame whenever the screen is cut;
    `frameAdjusting` gets the capture's own `screen.ink`): a BLOCK whole in view is closed in on as far as its
    headroom to the nearest frame edge allows (`stepIn`'s cap — the lens zooms about the middle, so the step stops
    where the block would reach an edge; a question in a corner gets what the corner allows and never leaves the
    view; the step a tenth short, × 0.9; no `central` gate any more — the cap is what keeps the block in view),
    not within 8 s of a step out from print (`frameInHoldUntil`, `ink.noIn`); a LARGE block (`FRAME_BIG` 0.4 of
    the frame) running off an edge → ONE step out (× 0.72, why 'text'), then another look; a SMALL block or a line
    at an edge (the question at the top of the view with its page header above, the browser's tab bar) → the lens
    STAYS — a step out would only shrink it and the close-up reads what is in view (the author's 10:53 session:
    the loop used to step out from 0.7×, where the question was a block, to 0.5×, where it was nothing — the
    "zooming out" captures in his Captures folder); a line or a speck whole in view → stays; only with NO print in
    view does a cut-off screen go out, to find some. **The SWEEP** (`seeking`, `inkMissing`, `INK_MISS` 5 looks,
    `SEEK_STEP` 1.2, `SEEK_DWELL` 1.5 s, `SEEK_REST` 60 s; `framingMove`'s `seek` = 'step' | 'hold'): at the
    widest zoom with the screen cut off and no BLOCK of print in sight for five looks — print too small to count
    there (his question: nothing but the tab bar at 0.5×, a block at 0.7×) — the lens sweeps IN toward the chosen
    zoom a fifth at a time, 1.5 s apart, never out meanwhile and no capture after a sweep step; a block found →
    the framing takes over (and a settle brings the capture); nothing by the chosen zoom → out as usual and no
    sweep for a minute. A sweep counts as a move in progress for `frameAdjusting` (captures held ≤ 6 s). Only
    with a range below the chosen zoom (an iPhone's 0.5×; the e2e fakes' 1–5 never sweep). The overlay draws the
    print's box (thin dashed white) and the readout (`cutReadout`) says "screen
    larger than the view — reading the text", or "text off at the top left — point at it to zoom in" when the
    block is off-centre (its centre more than a quarter of the frame from the middle — what no step in can frame)
    and not already large in the view (`inkAside`: the author's real case — the question at
    the far top-left of the frame from 10 cm away is ~4 % of the frame and only aiming at it lets the zoom, up to
    10×, enlarge it), "text runs off the left — zooming out", or "screen fills the view · no print in view — aim at
    the question" (a blank part of the screen, or text too small and far to count; dark-mode pages are not found
    by this detector, a known limit), "text small at the top left — point at it" for a line of print, "no print
    in view — looking closer" during a sweep. `test/screen.e2e.js` part 9: the screen filling the view with a
    question block at the top left — answered at once, the lens unmoved, the frame + tiles + close-up (the
    close-up the block alone), the note, the meta line, the readout "text off at the top left"; part 10 (a range
    0.5–10 on the `wideRange` flag; scenes 'blank' and 'corner', the block scaled about the middle by the zoom): a
    blank screen larger than the view → out to the widest; the block appearing, too small to count → the sweep
    (0.62…), the block counted, the framing in to ~0.85, the capture with the evened close-up and its answer. Moves are 450 ms apart (`FRAME_HOLD`), at most eight per ten seconds
    (`frameBudget`); a tapped chip holds the loop for 20 s (`frameHoldUntil`). Two stable looks after a move =
    SETTLED (`frameSettled`): the capture is taken at once (`snap('zoom')`, `zoomBumped` so it is new whatever the
    fingerprints say) and the tick rescheduled — the answer comes ~2–3 s after a screen appears, not at the next
    tick. **Capture time** (`autoZoom` from `snap`, when the lens can zoom) only asks the loop (`frameAdjusting`):
    a capture while the lens is moving or a move is due is dropped ("Zooming to fit the screen" / "cut off … zooming
    out"), deferred six seconds at most, then it goes as it is; a lens with no zoom range keeps the capture-time
    handling of a cut-off screen (the ultra-wide lens, then the banner). Every step goes through `zoomStep`: a lens
    that refuses or ignores two moves — the reported zoom unchanged AND the picture unchanged 350 ms later — sets
    `zoomDead` and the loop stands down for the session with a status line. (`applyZoom`: the advanced form
    first, the plain `{ zoom }` constraint as the fallback — see above.) **On the
    viewfinder** (`overlayDraw`, a canvas over the "cover"-scaled video): the found quad outlined — green when it
    fits, amber when cut off (dashed round the whole frame when overfull), dashed white while zooming in — and a
    readout beside the frame counter (`#zoomLive`: "2.4× · screen fits" / "screen cut off: right" / "zooming to
    fit" / "no screen in view"). A move makes exactly ONE capture new (`zoomBumped`, consumed by `snap`) — never the
    retry flag. The lens borrowed by `wideLens` is given back at Stop (`mainDevice`); `start` resets the state
    (`frameLoopStart`), Stop clears the overlay. **The lens**: iPhone Safari hands `facingMode: environment` the
    MULTI-LENS device itself (WebKit's `cameraCaptureDeviceTypes` ranks Triple > Dual Wide > … for the back) and
    reports its zoom IN THE CAMERA APP'S TERMS — `AVVideoCaptureSource::cameraZoomScaleFactor` is 2 for the Triple
    and Dual Wide cameras, so min = 0.5 (the ultra-wide), 1 = the main lens, max = min(videoMaxZoomFactor / 2, 10):
    **0.5×–10× is the whole range a browser gets; "15×" was never available**. `bestLens` still takes a labelled
    multi-lens device when the plain back camera opened (rank Triple > Dual Wide > Dual by label, kept only if the
    range is > 1.2× wider; `lensTried`, `lensAuto`, dropped at Stop); `wideLens` stands down for such a lens.
    `zoomScale` = 0.5 ONLY for the ultra-wide camera chosen on its own (label /ultra/ and not triple/dual, min ≥
    0.95): that one reports its widest as raw 1.0 — a range starting below 1 is already in Camera-app terms (the
    old rule halved the multi-lens camera's values, so a real iPhone showed "0.25×–5×", the chips applied the wrong
    lens and the app started on the ultra-wide). **Captures to Drive** (`keepCapture`, `S.keepCaptures` default
    on): every analysed capture — sent, answered from memory, dropped for zooming or cut off — goes up AS THE
    CAMERA SAW IT (`frame.rawB64`, the whole frame at 1024 px, q 0.62, made in `captureFrame` only when Drive is
    connected) into a "Captures" folder inside Lens Loop (`captureFolder`, `S.driveCaptures`), named "Capture
    11.45.14 PM · 2.5× · sent.jpg" with the finder's verdict, the zoom range, the frame size and the loop state in
    the description (`appProperties.lensloop = 'capture'`); a sent picture always goes, dropped ones one per 4 s,
    two uploads in flight at most, nothing kept on the phone. **Diagnostics**: the Settings sheet shows
    `diagText()` — the camera label, its zoom range and the zoom now, the live framing state and its last look,
    whether the GPU straightening ran, and the last 12 captures (`diagLog`) with what the finder saw. **Lighting
    evened** (`S.flattenLight`, default on): after the GPU straightening, `gainMapOf` measures each cell of a 32×24
    grid at its PAGE WHITE (the brightest of 16 sub-cells), and when the brightest cells are ≥ 1.3× the dimmest, a
    second GPU pass multiplies by a smoothly interpolated gain map (each cell lifted to the 90th-percentile level,
    ≤ 3.5×, never darkened); the meta line says "screen straightened, lighting evened". **Photos to Drive**: the
    IndexedDB is opened at version 4 (a phone at 3 never got the `frames` store). `test/screen.e2e.js` runs the
    whole thing against a 2560×1440 canvas camera whose tracks report a zoom range (1–5, the fake's convention) and
    an ultra-wide device: 1 the live zoom-in (1.6 then 2.49 within ~3 s, the readout, the green outline), 1b the
    stepped return to 1× and a desk answered from memory, 2 the angled screen, 3 cut off → the wide lens, 4 a stuck
    lens, 5 a role card locked and the desk still costing nothing after a move, 6 the multi-lens device, 7 the
    captures on an in-memory Drive (the folder, the names, the description, the size), 8 a screen larger than the
    view with no wider lens: the part in view straightened and answered within a second, the model told, the meta
    line and the banner.
14b. **A capture every 10 s at all times** (`INTERVAL` = 10, applied on every open like the model and the effort;
    the Settings field is read-only and says so) — a change in the picture still brings one sooner.
14c. **Answers only** (the author, Oct 19: "a mode button which I can toggle to 'Answer question' on or off … with
    it on it only gives me answers to questions"): the **Answers** button in the control row (`#answersBtn`,
    `.btn.mode`, lit in the accent colour and reading "Answers only" when on; `setAnswersOnly`, `S.answersOnly`
    saved on the phone, also a checkbox in Settings under the prompt). On: every request carries
    `ANSWERS_ONLY_RULES` as a system block after the rules (answer questions, problems, exercises, multiple-choice
    items — the ANSWER line plus at most two short lines of reasoning; anything else is exactly "nothing to read")
    and `ANSWERS_ONLY_PROMPT` in place of the editable prompt; the quick look still runs, but a role card, case
    notes or writing instructions it sees are LEFT ALONE without a request (`decideRole`: `nothingFrame`, the
    status "Answers only — a role card in view is left alone", the meta "answers only: a role card left alone"),
    while a question with options and a question over tabs are questions; no ROLE:/TASK: lock is taken from an
    answer; the snap cache keeps the mode an entry was made in (a desk described is no answer for the mode) and a
    Drive note that is no verdict is not replayed in it. Switching, either way, lets locked lines and collected
    pages go and gives the picture in view a fresh look (as switching Tasks does). Off: everything as before.
    `test/answers.e2e.js`: off, the desk described; on, the rules and prompt in the request, the desk's "nothing to
    read" keeping the text, a question answered, a role card left alone with no request, the setting surviving a
    reload; off again, the card's briefing.
15. **A question over tabbed sources** (the author's spec: the sources in tabs — "Mall Information / Building Plan /
    Companies" — the question beside them; wait until every tab was tapped; several questions over the same tabs
    handled without re-tapping). The quick look's single and paired verdicts gain `TABS | <names in order; separated
    by ;> | <selected tab> | <first eight words of the question, or none>` (`tabsLine`, `tabsOf`, `parseRoleLook`).
    `tabsSeen` keeps ONE `tabSet` { key = the normalised names, frames: name → the newest capture of that tab,
    question { text, frame, answered } } (`TABS_MAX_AGE` 20 min): a tab is collected as the user taps it (kept as it
    was unless its panel moved — `panelMoved` on `leftSig` — so the bundle's bytes stay the same from question to
    question; a tab whose panel looks like OTHER contents — `panelChanged` — starts the set afresh), a tab is not a
    document page (`forgetFrame`), the status line and `taskNote` say "Tabs: Mall Information ✓ · Building Plan ·
    Companies — tap Building Plan, Companies (or say "Lens, answer")", the screen keeps what it had. Once the
    question is in view AND every named tab is in hand → `tabsAnswer`: ONE request (`send` with `frame.tabs`) that
    opens with "SOURCE TABS — … Each tab as the user showed it:" and every tab's pictures labelled `Tab "…":` in
    order, the LAST picture of the bundle cache-marked, then the current view named with its tab, no document
    scaffolding, the prompt saying to use all the tabs; the answer is `frame.fresh` (never memory) and
    `frame.choice` (shown big in the panel — several parts "1: Yes | 2: No | 3: Yes" each big, in order:
    `verdictOne`/`verdictOf` parts), locked as `roleLock.kind === 'tabs'` (the desk, the same question, another of
    its tabs change nothing; the paired look's SAME/OTHER/TABS verdicts decide). A further question beside the SAME
    tabs is answered AT ONCE with the tabs in hand — the bundle byte-identical, so the prompt cache serves it.
    **Items in a set open with the same stem word for word** ("For each of the following situations, select Yes…"),
    so the quick look gives the question as its first eight words, then " / " and the first six words of its first
    statement/option/row, and `sameQuestion` requires BOTH halves to match (≥ 60 % of the words each) when both
    looks gave a statement, ≥ 75 % of the first words otherwise — `test/tabs.test.js` fixes this and the TABS
    verdict's forms. "Lens, answer" (`parseCommand` kind
    `answer`) answers with the tabs in hand, the request naming the tab not shown. `test/tabs.e2e.js` runs desk →
    tab 1 + question → tab 2 → tab 3 (one request) → desk (kept) → question 2 (at once, same bytes) → a new set →
    "Lens, answer".
13. **Tasks: role-play cards and writing tasks** — automatic, nothing to switch on (`S.roleAuto`, default on;
    `S.sceneCharacter` = optional voice notes). The author's spec: a SPEAKING role-play card (a SETTING, a role —
    DOCTOR, PATIENT, CARER… — and a TASK list) brings its briefing and its live role play, which starts by itself (13b;
    the role answer's text, `roleLock.text`, is the briefing); a WRITING task ("Writing Task: write a letter of referral…", with case notes on
    the pages before) gets the finished piece itself (`SYSTEM_RULES` rule (2): format and length as asked, facts from
    the case notes among the earlier frames; reply header `TASK: <name>`, `splitAnswer(...).task`); and either stays
    on screen EXACTLY AS IT IS until a DIFFERENT task appears, whatever else the camera sees. The lock has a `kind`
    (`'role'` | `'task'`); a task lock keeps `seen` = the pages the text was written from (`req.seenFrames`), which
    `snap()` counts among the known pictures, so showing the case notes again costs nothing. **A writing task spans
    pages, so it is collect-then-write**: the quick look answers `NOTES | <subject>` for a page of case notes
    (collected by `collectPage` — `rememberFrame` + `roleMaterial`, no full request, the screen unchanged, the status
    line and recording strip say "case notes collected (n pages)" via `taskNote`) and `WRITE | <what>` for the page
    with the instructions (→ `frame.write`, `frame.fresh` so memory is bypassed, the usual request with the pages
    among the earlier frames and a line saying it is a writing task). The paired look for a task lock answers SAME /
    MORE (another page of the same task → gathered, and the piece written again ONCE after `ROLE_MORE_SETTLE_MS` = 6 s
    without a further page: `roleMoreGo`, `frame.writeMore`, never once per page) / `TASK | <what>` (a different
    writing task) / `NOTES | …` (another subject's notes: collected, the lock stays) / NEW | … (a role card) / OTHER /
    NONE. The quick look and the rules say outright that a writing task and its case notes are NOT a role-play card
    (that misread sent a referral task down the speaking path). Stop, "Lens, next", a spoken question and the
    setting clear the collected pages too (`clearMaterial`).
    Every new picture first gets a quick look by `PAGE_CHECK_MODEL` (`roleCardCheck`: `CARD | role | setting | task`
    or `NONE`; with lines locked it compares the new picture with the locked card: `SAME` / `NEW | …` / `NONE`), then
    `decideRole`: a (new) card → a focused request (`frame.role` → `send` with `scene`: ONE card, no earlier frames, no
    "FRAMES:" line, `buildSystem(prefer, true)` = only `SCENE_SYSTEM_RULES` + voice notes, the role named in the
    prompt) and `roleLock` from the moment it is asked, its role play started in the same moment (13b); `OTHER` with a
    lock (a question, a problem, a multiple-choice item — a different task) → the lock lets go and the usual answer
    follows (a role play running is ended first — for the vague "something else" only once it has stayed in view
    2.5 s: 13b — and a speaking task or what follows one never waits for the speech hold: 13b); `SAME`/`NONE` with a
    lock → nothing changes, no full request (the card watch, 13c, knows the picture from then on — and `roleKept`
    keeps a still desk from being looked at on every tick where the watch has no say; a picture judged NONE under a
    role lock gets its two re-looks from the watch); `NONE` without a lock → the usual answer, and
    `roleRelook` looks at that picture twice more, ≥4 s apart (a card first caught out of focus). The prompts forbid
    describing or reading the card back. **The full model is a detector too**: `SYSTEM_RULES` ends with the role-card
    rule, so a usual request whose answer carries a `ROLE: <role>` second line (`splitAnswer(...).role`; header lines
    STORYLINE/FRAMES/ROLE in any order) is promoted in `finish` to a role answer and locked — the quick look missing a
    card never leaves it described. The verdict rides on the frame (`frame.roleLook`: `card:X`, `card:X (by the
    answer)`, `no role card seen`, `same card`, `look failed`) and shows at the end of the answer's meta line, so a
    screenshot says which path ran. Memory and the snap cache are keyed by "role card or not" (`req.scene` →
    `note.scene`, `cacheFind(sig, isRole)`, `recall(sig, q, isRole, docSig, card)`): a card's earlier description is
    never replayed as its role lines, and a remembered briefing only for the card it was written for (`briefFits`,
    13c); a visual note from before this rule (no `note.rv`) is not replayed on the usual path either
    while Role-play cards is on — that picture is answered afresh once and remembered anew. The lock lets go on
    Stop, "Lens, next", a spoken "Lens, …" question, or switching the setting. `parseRoleLook` reads the quick
    look's verdict as JSON, `CARD | … | … | …` or prose ("role: Patient"), never as "role-play".

## Tests (run before every push)

- `node --check` on the script body, then `node test/live-prompt.test.js` (prompt assembly, no browser) and
  `node test/role-parse.test.js` (the role-card verdict read however a model writes it), `node test/verdict.test.js`
  (which answers are shown big in the panel, which go to the feed), `node test/convo.test.js` (the live role
  play's rules, who plays whom, the clock, the app's cues, when the next line follows by itself, which line was
  never said, "I'm ready" for another go / "Lens, next"), `node test/readalong.test.js` (the read-along behind the
  role play's lines: which words read the line on screen and which are the other party's, reflected words, short
  lines, 400 readings through a noisy engine, when a line is begun, read to its end or given up), `node test/screen.test.js` (the screen
  finder's geometry: corners however the screen is turned, cut edges, a window behind, a lamp beside a far screen,
  a lit room, a page split by a dark bar, two shades of desk, the homography, the tiles), `node test/framing.test.js`
  (the live auto-zoom's one step: in, capped by the nearest edge; out; back; a screen larger than the view framed by
  its print — a block closed in on as far as its headroom allows, a speck or a line not, a fresh step-out not, a
  large block at an edge out, a small one or a line at an edge kept; the sweep's steps, waits and end; and 400
  random runs that settle without ever leaving the frame), `node test/ink.test.js` (the text close-up: the question
  block boxed, a cursor left out, print on a dim grey ground found, print at an edge said so, none for a whole page
  of print or no page, stripes/bars/a checkerboard not print, a moiré band no block of print and print beside it the
  print alone, a one-cell strip no block) `node test/tabs.test.js` (the TABS verdict in every form, the
  selected tab, the same question vs another with the same stem) and `node test/model.test.js` (always the newest
  model of the line: versions read from ids, the newest Fable picked out of Anthropic's list in every shape, the
  order of fallbacks, the effort, the prices, and that Fable 5.2 at max is built in and every request goes through
  `claudeFetch`, the quick looks through `quickLook`) and `node test/watch.test.js` (the card watch: the fine
  fingerprint, another card of the same layout seen where the coarse comparison sees one picture, a known picture
  at rest never looked at, a new one looked at within half a second of resting, re-looks, spacing and metering,
  what the tick is told, the same card read twice, a remembered briefing that must be this card's) and `node
  test/head.test.js` (the switch between roles, faster at the same effort: which lines ask for fast mode and how
  long it rests when turned down, the head start's meter, the role its reply names against the role the look
  read, its rules, its reply read as it streams, a card's first line remembered, a switch timed in a line, and the
  page's wiring — the speed at two places only, a fast request turned down sent again at standard speed before
  the model is questioned, the head start beside the look and on screen only through `startConvo`); `node
  test/convo.test.js` also fixes the role play's settings (high by default, the one-time move from the stored
  `low`) and its allowance of tokens; `node test/verdict.test.js` also fixes which
  replies are NO answer (a blur-describing title) and which are (an option about blurred vision).
- `node test/session.e2e.js`, `node test/drive-renewal.e2e.js`, `node test/fresh-build.e2e.js`,
  `node test/memory-voice.e2e.js`, `node test/drive-helper.e2e.js`, `node test/drive-expired-open.e2e.js` (the app
  opened hours later: a silent renewal, retries on a backoff, a dead token in Google's real shape, and the banner only
  when a tap is truly needed), `node test/drive-vanished.e2e.js` (files deleted from Drive behind the app's back,
  against an in-memory Drive), `node test/role-cards.e2e.js` (desk → a role card caught blurred then legible → desk →
  the same card → a different card → desk, against a controlled camera: the card's briefing appears with its role
  play started by itself, stays locked, changes only for a different card; writing tasks over pages; and part 5, a
  whole live role play by voice in which the lines are answered, not read out), `node test/role-play.e2e.js` (the
  role play as it is used: two people with the lines read out — reading never a turn, a line kept until it is read
  while the next one waits, another card and a question taken in mid-play by themselves; alone — the next line by
  itself; the lines not read out — everything said a turn, reflected words included; and the switch, timed — two
  cards of one layout: no look at rest, the other card looked at within half a second in one quick look, the new
  role on screen as soon as it is recognised, first line and briefing asked for together at high and low effort,
  the line up before the briefing, a card in mid-line waiting only while words keep coming, something else taken
  only when it stays, a hanging look given up; the head start — the first line asked for beside a 1.2-second look
  and on screen with its verdict, head starts for nothing let go unseen and metered, a reply for another role
  never shown, a waiting card's line fetched during the wait, a card back in view opening from memory; fast mode
  turned down with 429 and with 400 — the same request again at once at standard speed; and both switched off),
  `node test/screen.e2e.js` (a 2560×1440 canvas camera with a zoom range and an ultra-wide device: the desk as it
  is, a small screen zoomed in on live — step by step within seconds, the readout and the outline — an angled screen
  straightened with two tiles, a cut-off screen and the wide lens, a stuck lens, a role card locked and a zoom move
  costing nothing after, a phone with a multi-lens device taken for its wider range, the captures mirrored to an
  in-memory Drive, a screen larger than the view answered at once from the part in view, the screen filling the view
  answered with tiles and the text close-up), `node test/answers.e2e.js` (the Answers button: off as usual, on
  answers only — rules, prompt, a desk kept, a question answered, a role card left alone, the setting kept across a
  reload), `node test/hold.e2e.js` (a verdict kept ten seconds whatever the
  picture does, the consistency note, a blur-titled reply and "nothing to read" keeping it, a different question
  answered at once), `node test/tabs.e2e.js` (a question over three tabs: collected tab by tab, one request with the
  bundle, a second question at once from the same bytes, "Lens, answer"), `node test/model.e2e.js` (the model list asked on
  open, Fable 5.2 at max, a Fable 6 taken by itself, the list unreachable, a newer model that refuses stepped back
  from at once, a key without the built-in model, a model without max, the list arriving mid-session, a typed
  model), `node test/latency.e2e.js` (audio cadence and
  highlight reaction time), `node test/document.e2e.js` (a document page by page, the desk, a new subject) and
  `node test/hour-session.e2e.js` (an hour of dictation compressed into half a
  minute through the real ElevenLabs engine path with the socket mocked: draft, prompt, audio parts, saved
  storyline, questions before and after a reload) (headless Chromium via Playwright,
  `npm i -D playwright` if missing): a real session with a fake camera, fake dictation and a fake Claude
  endpoint; checks request bodies, cache marks, retries and the Drive renewal frame.
