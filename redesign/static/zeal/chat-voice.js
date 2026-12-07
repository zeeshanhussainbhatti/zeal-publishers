/* Talk to our AI (Fable Job 22, phase 1: safe voice). chat.js loads this only when /chat/api/open returns cfg.voice
 * (LIVE_VOICE=1 + LIVE_CHAT=1) and the browser can record (secure context, getUserMedia, Web Audio).
 *
 * The flow: a tap unlocks audio inside that tap (iOS plays nothing a tap didn't start) -> the hello is shown and
 * spoken -> the mic opens (the browser asks permission the first time) -> the visitor talks; recording stops on a
 * pause, on "Done" or at 30 s -> a 16 kHz mono WAV goes to /chat/api/voice/turn, where the server transcribes it and
 * runs the chat's own answer() and gate -> the transcript and the reply appear as chat messages (the captions) -> the
 * reply is fetched part by part from /chat/api/voice/speak and played -> if the lead card is on screen the voice says
 * so and waits for the visitor to fill it in and press Send; otherwise it listens again.
 *
 * Safety: the browser never sends text to be spoken, only a reference to a reply the server approved; everything
 * spoken is on screen; nothing is parsed as HTML (textContent / createElement only). Privacy: the mic is open only
 * while the bar says "Listening"; a recording is sent once and dropped. Accessibility: every control is a real button
 * with a visible label, state changes are announced politely, the ink-drop visual is decorative (aria-hidden) and
 * with reduced motion it stays still.
 */
(function () {
  "use strict";
  var Z = window.ZealChat;
  if (!Z || !Z._v || Z._v.voiceOn) return;
  var api = Z._v, d = document, w = window, nav = navigator;
  var HELD = "Someone from the Zeal team is in the chat now, so let's carry on in text.";
  var vc = (api.cfg() || {}).voice;
  if (!vc) return;
  api.voiceOn = true;
  var E = api.els(), el = api.el;
  var RM = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MAX = vc.max_seconds || 30, RATE = 16000, PAUSE = 1.3, WAIT = 8;

  var TEXT = {
    idle: ["Ready when you are", "Tap Talk and ask about your book.", "Voice is ready. Press Talk to speak."],
    mic: ["Opening the microphone…", "Your browser may ask for permission first.", ""],
    listening: ["Listening…", "Speak now. I'll stop when you pause, or tap Done.", "Listening. Speak now."],
    thinking: ["Thinking…", "Writing down your words, then an answer.", "Thinking."],
    speaking: ["Speaking…", "Every word is in the conversation above. Tap Stop to interrupt.",
               "Speaking. The reply is shown in the conversation."]
  };
  var HINT_CARD = "Fill in the form above when you're ready, or tap Talk to keep talking.";
  var HINT_LOCKED = "This chat has reached its limit.";
  var HINT_NONE = "I didn't hear anything. Tap Talk when you're ready.";
  var DENIED = "Your browser didn't allow the microphone, so voice can't start. You can allow it in your browser's " +
               "settings for this site, or keep typing here.";
  var NO_MIC = "I couldn't find a microphone on this device, so let's keep typing.";

  api.icons.mic = "M10 2.6a2.6 2.6 0 0 0-2.6 2.6v4.6a2.6 2.6 0 0 0 5.2 0V5.2A2.6 2.6 0 0 0 10 2.6ZM5 9.6a5 5 0 0 0 10 0M10 14.6v2.8";
  api.icons.stop = "M6.6 5.6h6.8a1 1 0 0 1 1 1v6.8a1 1 0 0 1-1 1H6.6a1 1 0 0 1-1-1V6.6a1 1 0 0 1 1-1Z";
  api.icons.speaker = "M3.6 7.8h2.7L10 4.7v10.6l-3.7-3.1H3.6ZM13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.4a6.5 6.5 0 0 1 0 9.2";
  api.icons.muted = "M3.6 7.8h2.7L10 4.7v10.6l-3.7-3.1H3.6ZM13.4 7.7l3.8 4.6M17.2 7.7l-3.8 4.6";
  api.icons.keys = "M3.2 5.6h13.6a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 13.2V6.8a1.2 1.2 0 0 1 1.2-1.2ZM5.4 8.4h.1M8.1 8.4h.1M10.8 8.4h.1M13.5 8.4h.1M6.4 11.4h7.2";

  var mode = false, state = "off", muted = api.store("zc_vmute") === "1", unheard = 0, ticket = 0, speakTicket = 0;
  var ac = null, out = null, tbuf = null, rec = null, speaking = null, level = 0, lvl = 0, raf = 0, lastCard = null;
  var micBtn, bar, ink, mainBtn, mainTxt, mainIc, muteBtn, muteTxt, typeBtn, stateEl, hintEl, timeEl, capEl, srEl;

  /* ---------------------------------------------------------------- audio, unlocked inside a tap */
  function audio() {
    if (!ac) {
      ac = w.__zcAC || null;
      if (!ac) {
        try { ac = new (w.AudioContext || w.webkitAudioContext)(); } catch (e) { ac = null; }
        w.__zcAC = ac;
      }
    }
    if (ac && ac.state === "suspended" && ac.resume) {
      try { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    return ac;
  }
  function unlock() {                        // call synchronously in a click handler
    var c = audio();
    if (!c) return;
    try {
      var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
      s.buffer = b; s.connect(c.destination); s.start(0);
    } catch (e) {}
  }
  function session(type) {                   // Safari 17+: route sound sensibly while recording / playing
    try { if (nav.audioSession) nav.audioSession.type = type; } catch (e) {}
  }
  function outNode() {
    var c = audio();
    if (!out || out.context !== c) {
      out = c.createAnalyser(); out.fftSize = 512; out.connect(c.destination);
      tbuf = new Uint8Array(out.fftSize);
    }
    return out;
  }

  /* ---------------------------------------------------------------- the controls */
  function button(cls, iconName, label) {
    var b = el("button", cls); b.type = "button";
    var ic = el("span", "zc-vic"); ic.appendChild(api.icon(iconName)); b.appendChild(ic);
    var t = el("span", "zc-vlab", label); b.appendChild(t);
    b._ic = ic; b._t = t;
    return b;
  }
  function setIcon(b, name) { b._ic.textContent = ""; b._ic.appendChild(api.icon(name)); }

  function build() {
    micBtn = el("button", "zc-mic"); micBtn.type = "button";
    micBtn.setAttribute("aria-label", "Talk to our assistant"); micBtn.title = "Talk to our assistant";
    micBtn.appendChild(api.icon("mic"));
    micBtn.addEventListener("click", function () { unlock(); startVoice(); });
    E.form.insertBefore(micBtn, E.send);

    bar = el("div", "zc-voice"); bar.hidden = true;
    bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Talk to our assistant");
    var stage = el("div", "zc-voice__stage");
    ink = el("div", "zc-ink"); ink.setAttribute("aria-hidden", "true");
    [0.55, 0.9, 0, 1, 0.65].forEach(function (k, i) {
      if (i === 2) {
        var q = el("span", "zc-ink__quill"), img = el("img");
        img.src = "/static/brand/quill.svg"; img.alt = ""; img.width = 12; img.height = 18;
        q.appendChild(img); ink.appendChild(q);
      } else {
        var drop = el("i"); drop.style.setProperty("--k", k); drop.style.setProperty("--i", i); ink.appendChild(drop);
      }
    });
    var txt = el("div", "zc-voice__txt");
    var top = el("p", "zc-voice__top");
    stateEl = el("span", "zc-voice__state"); timeEl = el("span", "zc-voice__time"); timeEl.setAttribute("aria-hidden", "true");
    top.appendChild(stateEl); top.appendChild(timeEl);
    hintEl = el("p", "zc-voice__hint");
    capEl = el("p", "zc-voice__cap"); capEl.setAttribute("aria-hidden", "true");    // the log already holds these words
    txt.appendChild(top); txt.appendChild(hintEl); txt.appendChild(capEl);
    stage.appendChild(ink); stage.appendChild(txt);

    var ctrls = el("div", "zc-voice__ctrls");
    muteBtn = button("zc-vbtn", muted ? "muted" : "speaker", "Mute");      // one name; aria-pressed says if it's on
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    muteBtn.setAttribute("aria-label", "Mute the assistant's voice");
    mainBtn = button("zc-vmain", "mic", "Talk"); mainTxt = mainBtn._t; mainIc = mainBtn._ic;
    typeBtn = button("zc-vbtn", "keys", "Type");
    typeBtn.setAttribute("aria-label", "Type instead of talking");
    ctrls.appendChild(muteBtn); ctrls.appendChild(mainBtn); ctrls.appendChild(typeBtn);

    var fine = el("p", "zc-voice__fine", vc.note + " ");
    var pa = el("a", "", "Privacy"); pa.href = "/privacy"; fine.appendChild(pa);
    srEl = el("p", "z-sr-only"); srEl.setAttribute("aria-live", "polite");
    bar.appendChild(stage); bar.appendChild(ctrls); bar.appendChild(fine); bar.appendChild(srEl);
    E.form.parentNode.insertBefore(bar, E.form.nextSibling);

    mainBtn.addEventListener("click", function () { unlock(); main(); });
    muteBtn.addEventListener("click", toggleMute);
    typeBtn.addEventListener("click", function () { exitVoice(true); });
    invite();
  }

  /* the opening's invitation, inside the quick replies (so it goes when they do) */
  function invite() {
    var chips = E.log.querySelector(".zc-chips");
    if (!chips || chips.querySelector(".zc-vinvite")) return;
    var b = el("button", "zc-vinvite"); b.type = "button";
    var ic = el("span", "zc-vinvite__ic"); ic.appendChild(api.icon("mic")); b.appendChild(ic);
    var t = el("span", "zc-vinvite__t");
    t.appendChild(el("b", "", "Talk to our assistant"));
    t.appendChild(el("span", "", "Ask out loud and hear the answer"));
    b.appendChild(t);
    b.addEventListener("click", function () { unlock(); startVoice(); });
    chips.appendChild(b);
  }

  /* ---------------------------------------------------------------- states */
  function setState(s, hint) {
    state = s;
    bar.setAttribute("data-state", s);
    var t = TEXT[s] || TEXT.idle, locked = api.locked();
    if (s === "idle" && locked) hint = HINT_LOCKED;
    stateEl.textContent = t[0];
    hintEl.textContent = hint || t[1];
    timeEl.textContent = "";
    var look = { idle: ["mic", "Talk"], mic: ["mic", "Talk"], listening: ["check", "Done"], thinking: ["mic", "Wait"],
                 speaking: ["stop", "Stop"] }[s] || ["mic", "Talk"];
    setIcon(mainBtn, look[0]); mainTxt.textContent = look[1];
    mainBtn.disabled = s === "mic" || s === "thinking" || (s === "idle" && locked);
    mainBtn.setAttribute("aria-label", { idle: "Talk: start speaking", listening: "Done: send what I said",
                                         speaking: "Stop speaking", mic: "Talk", thinking: "Wait: thinking" }[s] || "Talk");
    if (t[2] || hint) srEl.textContent = hint && s === "idle" ? hint : t[2];
    if (!RM && (s === "listening" || s === "speaking")) meterOn(); else meterOff();
  }
  function idle(hint) { if (mode) setState("idle", hint); }
  function main() {
    if (state === "idle") listen();
    else if (state === "listening") finish("done");
    else if (state === "speaking") { stopSpeaking(); idle(); }
  }
  function toggleMute() {
    muted = !muted;
    api.store("zc_vmute", muted ? "1" : null);
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    setIcon(muteBtn, muted ? "muted" : "speaker");
    if (muted && state === "speaking") { stopSpeaking(); idle(); }
  }
  function caption(text) { capEl.textContent = text || ""; capEl.hidden = !text; }

  /* ---------------------------------------------------------------- start and stop the voice */
  function startVoice() {
    if (mode) { if (state === "idle") listen(); return; }
    if (api.locked()) return;
    if (api.held && api.held()) { api.note(HELD); return; }     // a person is in the chat (Job 24): type to them
    mode = true; unheard = 0;
    var ch = E.log.querySelector(".zc-chips"); if (ch) ch.remove();
    E.form.hidden = true; bar.hidden = false;
    E.root.classList.add("zc-voicing");
    caption("");
    setState("idle");
    mainBtn.focus({ preventScroll: true });
    api.track("voice_start");
    if (!api.store("zc_vhello")) {                 // once per visit: the hello says it is an AI, aloud and on screen
      api.store("zc_vhello", "1");
      var fresh = !E.log.querySelector(".zc-msg--me"), first = E.log.querySelector(".zc-msg--ai");
      var kind = fresh ? "hello" : "hello_again", words = fresh ? vc.hello : vc.lines.hello_again, m;
      if (fresh && first) {                        // a new chat: the spoken hello takes the place of the typed opening
        m = first;
        var bub = m.querySelector(".zc-bubble");
        bub.textContent = "";
        bub.appendChild(el("p", "", words));
      } else {
        m = line(words);
      }
      if (muted) listen(); else speak("f:" + kind, [words], m, function () { listen(); });
    } else {
      listen();
    }
  }
  function exitVoice(focus) {
    if (!mode) return;
    halt();
    mode = false; state = "off";
    bar.hidden = true; E.form.hidden = false;
    E.root.classList.remove("zc-voicing");
    if (focus && !api.locked()) E.input.focus({ preventScroll: true });
    else if (bar.contains(d.activeElement) || d.activeElement === d.body) E.title.focus({ preventScroll: true });
  }
  function halt() {                              // drop the recording, stop the voice, close the mic
    ticket++;
    if (rec) stopRecorder();
    stopSpeaking();
    meterOff();
  }

  /* ---------------------------------------------------------------- listening */
  function listen(hint) {
    if (!mode) return;
    if (api.locked() || api.busy()) { idle(hint); return; }
    setState("mic");
    var my = ++ticket;
    session("play-and-record");
    nav.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true,
                                             channelCount: 1 } })
      .then(function (stream) {
        if (my !== ticket || !mode || state !== "mic") { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        record(stream);
      }, function (e) {
        if (my !== ticket || !mode) return;
        var n = e && e.name;
        api.note(n === "NotFoundError" || n === "OverconstrainedError" ? NO_MIC
                 : n === "NotAllowedError" || n === "SecurityError" ? DENIED : vc.off);
        exitVoice(!api.isPhone());
      });
  }
  function record(stream) {
    var c = audio();
    if (!c) { stream.getTracks().forEach(function (t) { t.stop(); }); api.note(vc.off); exitVoice(!api.isPhone()); return; }
    rec = { stream: stream, chunks: [], n: 0, rate: c.sampleRate, heard: false, loud: 0, quiet: 0, floor: 1, frames: 0 };
    rec.src = c.createMediaStreamSource(stream);
    rec.proc = c.createScriptProcessor(4096, 1, 1);
    rec.sink = c.createGain(); rec.sink.gain.value = 0;     // keeps the processor running, sends nothing to the speaker
    rec.src.connect(rec.proc); rec.proc.connect(rec.sink); rec.sink.connect(c.destination);
    rec.proc.onaudioprocess = function (e) { if (rec) hear(e.inputBuffer.getChannelData(0)); };
    rec.timer = setInterval(tick, 250);
    setState("listening");
    tick();
  }
  function hear(x) {
    var r = rec, copy = new Float32Array(x.length), sum = 0, i;
    copy.set(x); r.chunks.push(copy); r.n += x.length; r.frames++;
    for (i = 0; i < x.length; i++) sum += x[i] * x[i];
    var rms = Math.sqrt(sum / x.length), dt = x.length / r.rate, secs = r.n / r.rate;
    level = Math.min(1, rms * 9);
    if (r.frames <= 3) { r.floor = Math.min(r.floor, rms); return; }      // the room's own noise, roughly
    var thr = Math.max(0.012, Math.min(0.04, r.floor * 2.6));
    if (rms > thr) { r.loud += dt; r.quiet = 0; if (r.loud >= 0.12) r.heard = true; }
    else { r.loud = 0; r.floor = r.floor * 0.95 + rms * 0.05; if (r.heard) r.quiet += dt; }
    if (r.heard && r.quiet >= PAUSE) finish("pause");
    else if (secs >= MAX) finish("max");
    else if (!r.heard && secs >= WAIT) finish("nospeech");
  }
  function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60); }
  function tick() {
    if (!rec) return;
    var s = rec.n / rec.rate;
    timeEl.textContent = fmt(s) + " / " + fmt(MAX);
    timeEl.classList.toggle("is-ending", s >= MAX - 5);
  }
  function stopRecorder() {
    var r = rec; rec = null; level = 0;
    if (!r) return null;
    clearInterval(r.timer);
    try { r.proc.onaudioprocess = null; r.src.disconnect(); r.proc.disconnect(); r.sink.disconnect(); } catch (e) {}
    r.stream.getTracks().forEach(function (t) { t.stop(); });      // the browser's mic indicator goes off here
    return r;
  }
  function finish(why) {
    var r = stopRecorder();
    if (!r) return;
    timeEl.textContent = "";
    if (why === "nospeech") { idle(HINT_NONE); return; }
    if (r.n / r.rate < 0.4) { idle(); return; }
    var wav = toWav(r.chunks, r.n, r.rate);
    r.chunks = null;
    turn(wav);
  }

  /* 16 kHz mono 16-bit WAV: what the server accepts, and a format every transcription model reads */
  function toWav(chunks, n, rate) {
    var flat = new Float32Array(n), off = 0, i, j;
    chunks.forEach(function (c) { flat.set(c, off); off += c.length; });
    var ratio = rate / RATE, len = Math.floor(n / ratio), buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf);
    function str(o, s) { for (var k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); }
    str(0, "RIFF"); v.setUint32(4, 36 + len * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
    v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data");
    v.setUint32(40, len * 2, true);
    for (i = 0; i < len; i++) {
      var a = Math.floor(i * ratio), b = Math.min(n, Math.floor((i + 1) * ratio)), s = 0;
      for (j = a; j < b; j++) s += flat[j];
      var x = b > a ? s / (b - a) : (flat[a] || 0);
      x = Math.max(-1, Math.min(1, x));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  }
  function base64(blob) {
    return new Promise(function (ok, no) {
      var fr = new FileReader();
      fr.onload = function () { var s = String(fr.result); ok(s.slice(s.indexOf(",") + 1)); };
      fr.onerror = no;
      fr.readAsDataURL(blob);
    });
  }

  /* ---------------------------------------------------------------- one turn: words -> the chat's own answer */
  function turn(wav) {
    setState("thinking");
    var me = api.addMe("", true);                 // "they were heard": the words fill in when the server has them
    me.classList.add("is-pending");
    var pb = me.querySelector(".zc-bubble");
    for (var k = 0; k < 3; k++) pb.appendChild(el("i"));
    pb.appendChild(el("span", "z-sr-only", "Sending what you said"));
    api.setBusy(true);
    base64(wav).then(function (data) {
      return api.post("voice/turn", { sid: api.sid(), audio: data, page: location.pathname, attr: api.attr(),
                                      website: E.hp.value });
    }).then(function (j) { done(j, me); }, function () { done(null, me); });
  }
  function line(text, before) {                   // a fixed spoken line, on screen too (not stored: UI guidance)
    var m = el("div", "zc-msg zc-msg--ai zc-msg--line"), b = el("div", "zc-bubble"), p = el("p", "", text);
    b.appendChild(p); m.appendChild(b);
    if (before && before.parentNode) before.parentNode.insertBefore(m, before);
    else { E.log.appendChild(m); api.scrollEnd(); }
    return m;
  }
  function done(j, me) {
    var pb = me.querySelector(".zc-bubble");
    if (j && j.transcript) { pb.textContent = j.transcript; me.classList.remove("is-pending"); }
    else me.remove();
    if (j && j.state === "human") {               // a person joined while they spoke (Job 24): text from here
      api.setBusy(false); exitVoice(!api.isPhone()); api.reply(j); api.note(HELD);
      return;
    }
    if (!j || (!j.reply && j.state !== "unheard")) {
      api.setBusy(false);
      api.note((j && j.error) || vc.error);
      if (!j || j.state === "voice_off" || j.state === "voice_error" || j.state === "bad_audio") exitVoice(!api.isPhone());
      else idle();
      return;
    }
    if (j.state === "unheard") {
      api.setBusy(false);
      unheard++;
      var u = line(vc.lines.unheard);
      var again = function () { if (unheard < 2) listen(); else idle(); };
      if (mode && !muted) speak("f:unheard", [vc.lines.unheard], u, again); else if (mode) again();
      return;
    }
    unheard = 0;
    api.reply(j);                                 // drawn exactly as a typed reply: bubble, lead card, limits
    api.track("voice_turn");
    if (!mode) return;
    var v = j.voice, bubble = api.lastAI();
    if (v && v.ref && v.parts && v.parts.length && !muted) speak(v.ref, v.parts, bubble, after);
    else after();

    function after() {
      if (!mode) return;
      var card = api.card(), kind = v && v.after;
      if (kind === "card_prefill" && !(card && holds(card, (j.prefill || {}).phone))) kind = "card";   // only if it's true
      var say = kind && vc.lines[kind];
      if (say && card && (kind === "card_prefill" || card !== lastCard)) {
        lastCard = card;
        if (card !== E.log.lastElementChild) E.log.appendChild(card);    // bring the form down to where they are
        var m = line(say, card);
        card.scrollIntoView({ block: "nearest", behavior: RM ? "auto" : "smooth" });
        if (!muted) { speak("f:" + kind, [say], m, rest); return; }
      }
      rest();
    }
    function rest() {
      if (!mode) return;
      if (api.locked()) idle(HINT_LOCKED);
      else if (api.hasCard()) idle(HINT_CARD);
      else if (muted) idle();
      else listen();
    }
  }

  function holds(card, phone) {                   // does the form's number field hold the number we heard?
    var tel = card.querySelector("input[type=tel]"), got = tel ? tel.value.replace(/\D/g, "") : "";
    var heard = String(phone || "").replace(/\D/g, "");
    return got.length >= 7 && heard.slice(-got.length) === got;
  }

  /* ---------------------------------------------------------------- speaking, part by part */
  function speak(ref, parts, bubble, next) {
    var my = ++speakTicket, i = 0, ctrl = w.AbortController ? new AbortController() : null;
    speaking = { ctrl: ctrl, src: null, bubble: bubble };
    setState("speaking");
    if (bubble) bubble.classList.add("is-speaking");
    var pending = fetchPart(ref, 0, ctrl);
    function step() {
      var cur = pending;
      pending = i + 1 < parts.length ? fetchPart(ref, i + 1, ctrl) : null;   // the next part loads while this one plays
      caption(parts[i]);
      cur.then(function (buf) { return play(buf, my); }).then(function () {
        if (my !== speakTicket) return;
        i++;
        if (i < parts.length) step(); else end(null);
      }, function (err) { if (my === speakTicket) end(err || {}); });
    }
    function end(err) {
      if (bubble) bubble.classList.remove("is-speaking");
      caption(""); speaking = null;
      if (err && (err.state === "voice_off" || err.state === "voice_error")) {
        api.note(vc.off); exitVoice(!api.isPhone()); return;   // captions stay; typing takes over
      }
      next();                                      // a part that couldn't play is still on screen: carry on
    }
    step();
  }
  function fetchPart(ref, part, ctrl) {
    var p = fetch("/chat/api/voice/speak", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sid: api.sid(), ref: ref, part: part }), signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (r.ok && (r.headers.get("content-type") || "").indexOf("audio/wav") === 0) return r.arrayBuffer().then(decode);
      return r.json().then(function (j) { throw j || {}; }, function () { throw { status: r.status }; });
    });
    p.catch(function () {});                      // handled where it is used; this only silences the prefetch
    return p;
  }
  function decode(ab) {
    var v = new DataView(ab), off = 12, rate = 24000, at = 0, size = 0;
    while (off + 8 <= v.byteLength) {
      var id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
      var n = v.getUint32(off + 4, true);
      if (id === "fmt ") rate = v.getUint32(off + 12, true);
      if (id === "data") { at = off + 8; size = Math.min(n, v.byteLength - at); break; }
      off += 8 + n + (n & 1);
    }
    if (!at) throw { state: "bad" };
    var c = audio(), len = size >> 1, buf = c.createBuffer(1, Math.max(1, len), rate), ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = v.getInt16(at + i * 2, true) / 32768;
    return buf;
  }
  function play(buf, my) {
    return new Promise(function (ok, no) {
      if (my !== speakTicket) { ok(); return; }
      var c = audio();
      function go() {
        if (my !== speakTicket) { ok(); return; }
        if (c.state !== "running") { no({ state: "locked" }); return; }
        var s = c.createBufferSource();
        s.buffer = buf; s.connect(outNode());
        s.onended = function () { if (speaking && speaking.src === s) speaking.src = null; ok(); };
        if (speaking) speaking.src = s;
        session("playback");
        s.start(0);
      }
      if (c.state === "running" || !c.resume) go();
      else c.resume().then(go, function () { no({ state: "locked" }); });
    });
  }
  function stopSpeaking() {
    speakTicket++;
    var s = speaking; speaking = null;
    caption("");
    if (!s) return;
    if (s.bubble) s.bubble.classList.remove("is-speaking");
    try { if (s.ctrl) s.ctrl.abort(); } catch (e) {}
    try { if (s.src) { s.src.onended = null; s.src.stop(0); } } catch (e) {}
  }

  /* ---------------------------------------------------------------- the ink drops follow the voice (decorative) */
  function meterOn() { if (!raf) raf = w.requestAnimationFrame(meter); }
  function meterOff() { if (raf) w.cancelAnimationFrame(raf); raf = 0; lvl = 0; if (ink) ink.style.setProperty("--lvl", "0"); }
  function meter() {
    var target = 0;
    if (state === "listening") target = level;
    else if (state === "speaking" && out && tbuf) {
      out.getByteTimeDomainData(tbuf);
      var sum = 0;
      for (var i = 0; i < tbuf.length; i++) { var x = (tbuf[i] - 128) / 128; sum += x * x; }
      target = Math.min(1, Math.sqrt(sum / tbuf.length) * 5);
    }
    lvl += (target - lvl) * (target > lvl ? 0.3 : 0.08);           // quick to swell, slow to settle: calm
    ink.style.setProperty("--lvl", lvl.toFixed(3));
    raf = w.requestAnimationFrame(meter);
  }

  /* ---------------------------------------------------------------- hooks from chat.js */
  api.hooks.on.open = function () { unlock(); startVoice(); };
  api.hooks.on.close = function () { exitVoice(false); };
  api.hooks.on.active = function () { return mode; };
  api.hooks.on.human = function () {             // a person joined (Job 24): end voice gracefully, carry on in text
    if (!mode) return;
    exitVoice(!api.isPhone()); api.note(HELD);
  };
  api.hooks.on.lead = function () {               // they pressed Send on the card: say thank you, then wait
    if (!mode) return false;
    lastCard = null;
    var ok = E.log.querySelectorAll(".zc-done");
    if (ok.length) ok[ok.length - 1].scrollIntoView({ block: "nearest", behavior: RM ? "auto" : "smooth" });
    if (muted) idle(); else speak("f:thanks", [vc.lines.thanks], null, function () { idle(); });
    return true;
  };
  d.addEventListener("visibilitychange", function () {
    if (!d.hidden || !mode) return;              // a hidden tab never keeps the mic open or talks to nobody
    if (rec || state === "mic") { ticket++; stopRecorder(); idle(); }
    else if (state === "speaking") { stopSpeaking(); idle(); }
  });

  build();
  if (api.hooks.pending) { api.hooks.pending = false; startVoice(); }
})();
