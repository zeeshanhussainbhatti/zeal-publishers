/* Zeal live chat widget (Job 19). Loaded on idle or the first tap by public/_chat.html, never render-blocking.
 *
 * Safety: nothing the model or the visitor writes is ever parsed as HTML. AI replies arrive as blocks
 * ({t:"p"|"ul"} of text runs and links) built server-side by portal/live_chat.py; here they are drawn with
 * textContent/createElement only, and a link is drawn only if it points at one of our own paths.
 * Accessibility: role=dialog + aria-modal, focus trap, Esc closes and returns focus, role=log aria-live for new
 * messages, 44px targets, reduced motion respected. Phones get a full-height sheet sized to the visual viewport.
 * Analytics: "zeal:chat" events (chat_open, chat_message, chat_lead) that gtag-events.js forwards; never any text.
 * Voice (Job 22): only when /chat/api/open returns cfg.voice (LIVE_VOICE=1) does this load chat-voice.js, which talks
 * to the panel through ZealChat._v below. Without it nothing here changes.
 * People (Job 24): only when /chat/api/open returns cfg.humans (LIVE_CHAT_HUMANS=1). Then the open panel polls
 * /chat/api/poll every 2.5 s (slower when hidden, stopped when closed unless a person is in the chat), shows
 * "Talk to a person" while someone on the team is online, and draws a person's messages (their first name + "Zeal team",
 * text only) and the join/leave lines. While a person holds the chat the header names them instead of "AI assistant".
 * Without cfg.humans none of that code runs.
 */
(function () {
  "use strict";
  if (window.ZealChat) return;
  var d = document, w = window, html = d.documentElement;
  var API = "/chat/api/";
  var RM = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SAFE_HREF = /^\/(?!\/)[A-Za-z0-9\-\/]*$/;

  var cfg = null, sid = store("zc_sid"), root, panel, title, log, form, input, sendBtn, count, hp, opener;
  var started = false, busy = false, typingEl = null, card = null, cardDone = false, dismissed = false, locked = false;
  var lastRole = "", ctaShown = false, nudgeEl = null, cardN = 0, anchor = null, lastAI = null;
  var VER = (function (s) { var m = s && /[?&]v=([^&]+)/.exec(s.src); return m ? m[1] : ""; })(d.currentScript);
  var hooks = { on: {}, pending: false }, voiceLoading = false;
  var head, subAI, subMore, hum = null, hAfter = 0, hTimer = null, held = null, ask = "", team = false;
  var hbar = null, hbtn = null, hstat = null, limitLocked = false, closedNow = false, names = [], hOn = null;
  function emit(name, arg) {
    try { var f = hooks.on[name]; return f ? f(arg) : undefined; } catch (e) { return undefined; }
  }

  function store(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { /* private mode: the chat still works, it just won't follow you to the next page */ }
    return null;
  }
  function track(name) {
    try { d.dispatchEvent(new CustomEvent("zeal:chat", { detail: { event: name } })); } catch (e) {}
  }
  function isPhone() { return w.matchMedia("(max-width: 759px)").matches; }
  function shown(n) { return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden"; }
  function el(tag, cls, text) {
    var n = d.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var ICONS = {
    close: "M5 5l10 10M15 5L5 15",
    send: "M10 16V4M5 9l5-5 5 5",
    phone: "M6.6 2.8H4.4c-.9 0-1.6.8-1.5 1.7.6 6.6 5.9 11.9 12.5 12.5.9.1 1.7-.6 1.7-1.5v-2.2c0-.6-.4-1.2-1-1.3l-2.6-.7c-.5-.1-1 0-1.4.4l-1 1A11 11 0 0 1 6.4 8.1l1-1c.4-.4.5-.9.4-1.4l-.7-2.6c-.1-.6-.7-1-1.3-1Z",
    check: "m5 10.5 3.2 3.2L15 6.8",
    lock: "M6.8 9V6.5a3.2 3.2 0 0 1 6.4 0V9M5.5 9h9a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 16v-5.5A1.5 1.5 0 0 1 5.5 9Z",
    person: "M10 9.4a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6ZM3.6 17.4a6.4 6.4 0 0 1 12.8 0"
  };
  function icon(name) {
    var s = d.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 20 20"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", name === "check" ? "2.4" : "1.8"); s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    var p = d.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", ICONS[name]); s.appendChild(p);
    return s;
  }
  function post(path, body) {
    return fetch(API + path, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().then(function (j) { j.status = r.status; return j; }, function () { return { ok: false, status: r.status }; });
    });
  }
  function attr() {
    try { return w.ZealAttr ? w.ZealAttr.fields() : {}; } catch (e) { return {}; }
  }

  /* ---------------------------------------------------------------- the shell */
  function build() {
    root = el("div", "zc");
    panel = el("section", "zc-panel");
    panel.id = "zc-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "zc-title");
    panel.setAttribute("aria-describedby", "zc-sub");
    panel.tabIndex = -1;
    panel.hidden = true;

    head = el("header", "zc-head");
    var mark = el("span", "zc-mark");
    var img = el("img"); img.src = "/static/brand/quill.svg"; img.alt = ""; img.width = 14; img.height = 20;
    mark.appendChild(img);
    var txt = el("div", "zc-head__txt");
    title = el("h2", "zc-title", "Zeal Assistant");
    title.id = "zc-title"; title.tabIndex = -1;
    var sub = el("p", "zc-sub"); sub.id = "zc-sub";
    sub.appendChild(el("span", "zc-sub__dot"));
    sub.appendChild(el("span", "", "AI assistant")); subAI = sub.lastChild;
    sub.appendChild(el("span", "zc-sub__more", "· A consultant follows up.")); subMore = sub.lastChild;
    txt.appendChild(title); txt.appendChild(sub);
    var x = el("button", "zc-iconbtn"); x.type = "button"; x.setAttribute("aria-label", "Close chat");
    x.appendChild(icon("close"));
    x.addEventListener("click", close);
    head.appendChild(mark); head.appendChild(txt); head.appendChild(x);

    log = el("div", "zc-log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-relevant", "additions");
    log.setAttribute("aria-label", "Conversation");
    log.tabIndex = 0;

    form = el("form", "zc-compose");
    form.noValidate = true;
    var field = el("div", "zc-field");
    var lab = el("label", "z-sr-only", "Your message"); lab.htmlFor = "zc-input";
    input = el("textarea", "zc-input");
    input.id = "zc-input"; input.rows = 1; input.placeholder = "Ask about your book…";
    input.setAttribute("enterkeyhint", "send"); input.setAttribute("autocomplete", "off");
    count = el("span", "zc-count"); count.hidden = true; count.setAttribute("aria-live", "polite");
    hp = el("input", "zc-hp"); hp.type = "text"; hp.name = "website"; hp.tabIndex = -1;
    hp.setAttribute("autocomplete", "off"); hp.setAttribute("aria-hidden", "true");
    field.appendChild(lab); field.appendChild(input); field.appendChild(count); field.appendChild(hp);
    sendBtn = el("button", "zc-send"); sendBtn.type = "submit"; sendBtn.setAttribute("aria-label", "Send message");
    sendBtn.appendChild(icon("send"));
    form.appendChild(field); form.appendChild(sendBtn);
    var fine = el("p", "zc-fine", "Answers can be wrong; a consultant confirms the details. ");
    var pa = el("a", "", "Privacy"); pa.href = "/privacy";
    fine.appendChild(pa);

    panel.appendChild(head); panel.appendChild(log); panel.appendChild(form); panel.appendChild(fine);
    root.appendChild(panel);
    d.body.appendChild(root);

    form.addEventListener("submit", function (e) { e.preventDefault(); send(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); }
    });
    input.addEventListener("input", sizeInput);
    panel.addEventListener("keydown", trap);
    if (w.visualViewport) {
      w.visualViewport.addEventListener("resize", fit);
      w.visualViewport.addEventListener("scroll", fit);
    }
    w.addEventListener("resize", fit);
    syncSend();
  }

  function sizeInput() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight + 3, 128) + "px";
    var max = (cfg && cfg.max_len) || 1000, n = input.value.length;
    count.hidden = n < max * 0.8;
    count.textContent = n + " / " + max;
    syncSend();
  }
  function syncSend() { sendBtn.disabled = busy || locked || !input.value.trim(); }

  /* phones: the sheet follows the visual viewport, so the keyboard never hides the composer */
  function fit() {
    if (!panel) return;
    if (!isPhone() || !w.visualViewport || panel.hidden) { panel.style.height = ""; panel.style.top = ""; return; }
    panel.style.height = w.visualViewport.height + "px";
    panel.style.top = w.visualViewport.offsetTop + "px";
  }

  function focusables() {
    return Array.prototype.filter.call(panel.querySelectorAll(
      "a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([tabindex='-1']), select:not([disabled]), [tabindex='0']"),
      function (n) { return shown(n) || n === d.activeElement; });
  }
  function trap(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key !== "Tab") return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1], a = d.activeElement;
    if (e.shiftKey && (a === first || a === panel || a === title)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------------------------------------------------------------- open / close */
  function open(btn) {
    if (btn && btn.nodeType === 1) opener = btn;
    else if (!opener) opener = d.activeElement;
    if (!root) build();
    if (nudgeEl) { nudgeEl.remove(); nudgeEl = null; }
    panel.hidden = false;
    html.classList.add("zc-open");
    if (isPhone()) html.classList.add("zc-lock");
    fit();
    requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add("is-open"); }); });
    (isPhone() || locked ? title : input).focus({ preventScroll: true });
    track("chat_open");
    if (!started) { started = true; start(); } else { scrollEnd(); }
    if (hum) { seenLauncher(); hSchedule(0); }
    if (btn && btn.nodeType === 1 && btn.hasAttribute("data-chat-voice")) {    // "Talk to our AI" was tapped
      if (hooks.on.open) emit("open", btn); else hooks.pending = true;
    }
  }
  function close() {
    if (!root || panel.hidden) return;
    emit("close");
    root.classList.remove("is-open");
    html.classList.remove("zc-open", "zc-lock");
    setTimeout(function () { if (!root.classList.contains("is-open")) panel.hidden = true; if (hum) hSchedule(); }, RM ? 0 : 260);
    // back to whatever opened it; if that's gone (the phone bar slid away), to any visible launcher
    var back = opener && d.contains(opener) && shown(opener) ? opener
      : Array.prototype.filter.call(d.querySelectorAll("[data-chat-open]"), shown)[0];
    if (back) back.focus({ preventScroll: true });
  }

  function start() {
    if (locked && !cfg) {                          // a retry after "can't connect": start clean
      log.textContent = ""; locked = false; input.disabled = false; input.placeholder = "Ask about your book…"; lastRole = "";
    }
    showTyping(true);
    post("open", { sid: sid }).then(function (j) {
      showTyping(false);
      if (!j || !j.ok) { noService(); return; }
      cfg = j;
      if (j.sid) { sid = j.sid; } else if (sid) { sid = null; store("zc_sid", null); }
      if (!j.messages.length) {
        addAI(j.opening);
        chips(j.chips);
      } else {
        j.messages.forEach(function (m) {
          if (m.role === "assistant") addAI(m.blocks);
          else if (m.role === "agent") addAgent(m);
          else if (m.role === "system") sysLine(m.text);
          else addMe(m.text);
        });
        cardDone = !!j.lead;
      }
      if (j.humans) humansInit(j.humans, j.closed);
      if (j.closed && !held) lockLimit("This chat has reached its limit. " + (cardDone ? "" : "Leave your number above."));
      sizeInput();
      scrollEnd(true);
      if (j.voice) loadVoice();
    }, function () { showTyping(false); noService(); });
  }

  /* Can't reach us at all: say so, with the phone number and the contact form. Nothing is lost. */
  function noService() {
    var tel = d.querySelector('a[href^="tel:"]');
    var m = el("div", "zc-msg zc-msg--ai"), b = el("div", "zc-bubble"), p = el("p");
    p.appendChild(d.createTextNode("I can't connect right now. You can call us"));
    if (tel) {
      p.appendChild(d.createTextNode(" on "));
      var a = el("a", "", tel.getAttribute("href").replace("tel:", ""));
      a.href = tel.getAttribute("href"); p.appendChild(a);
    }
    p.appendChild(d.createTextNode(", or send your details through the "));
    var c = el("a", "", "contact form"); c.href = "/contact?src=chat"; p.appendChild(c);
    p.appendChild(d.createTextNode(". A publishing consultant will contact you within 24 hours."));
    b.appendChild(p); m.appendChild(b); log.appendChild(m);
    lock("The assistant is offline.");
    started = false;           // try again next time the panel opens
  }

  /* ---------------------------------------------------------------- messages */
  function runs(parent, rs) {
    (rs || []).forEach(function (r) {
      if (r && r.t === "a" && SAFE_HREF.test(r.href || "")) {
        var a = el("a", "", r.v || r.href); a.href = r.href; parent.appendChild(a);
      } else if (r) {
        parent.appendChild(d.createTextNode(r.v || ""));
      }
    });
  }
  function draw(box, blocks) {
    (blocks || []).forEach(function (bl) {
      if (bl.t === "ul") {
        var ul = el("ul");
        (bl.items || []).forEach(function (it) { var li = el("li"); runs(li, it); ul.appendChild(li); });
        box.appendChild(ul);
      } else {
        var p = el("p"); runs(p, bl.c); box.appendChild(p);
      }
    });
  }
  function addAI(blocks, live) {
    var m = el("div", "zc-msg zc-msg--ai");
    if (lastRole !== "ai") m.appendChild(el("p", "zc-who", "Zeal Assistant"));
    var b = el("div", "zc-bubble"); draw(b, blocks); m.appendChild(b);
    if (live) anchor = m;        // whatever follows (a card), the answer's first line stays in view
    append(m); lastRole = "ai"; lastAI = m;
    return m;
  }
  function addMe(text, spoken) {
    var m = el("div", "zc-msg zc-msg--me" + (spoken ? " zc-msg--spoken" : ""));
    var who = el("p", "z-sr-only", spoken ? "You said, by voice:" : "You said:"); m.appendChild(who);
    m.appendChild(el("div", "zc-bubble", text));
    anchor = null;
    append(m); lastRole = "me";
    return m;
  }
  function note(text) { append(el("p", "zc-note", text)); }
  function addAgent(m) {                // a person from the team (Job 24): their first name, text only
    var box = el("div", "zc-msg zc-msg--agent"), who = m.name + " · " + (m.team || "Zeal team");
    if (lastRole !== "agent:" + m.name) {
      var w = el("p", "zc-who zc-who--agent"); w.appendChild(icon("person")); w.appendChild(el("span", "", who)); box.appendChild(w);
    } else { box.appendChild(el("p", "z-sr-only", who + ":")); }
    box.appendChild(el("div", "zc-bubble", m.text));
    anchor = null; append(box); lastRole = "agent:" + m.name;
    return box;
  }
  function sysLine(text) { append(el("p", "zc-sys", text)); lastRole = "sys"; }
  function append(node) {
    if (typingEl && typingEl.parentNode === log) log.insertBefore(node, typingEl); else log.appendChild(node);
    scrollEnd();
  }
  function scrollEnd(instant) {
    requestAnimationFrame(function () {
      var top = log.scrollHeight;
      if (anchor && log.contains(anchor)) {
        top = Math.min(top, anchor.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 12);
      }
      if (instant || RM) log.scrollTop = top;
      else log.scrollTo({ top: top, behavior: "smooth" });
    });
  }
  function showTyping(on) {
    if (on && !typingEl) {
      typingEl = el("div", "zc-msg zc-msg--ai zc-typing");
      var b = el("div", "zc-bubble");
      b.appendChild(el("i")); b.appendChild(el("i")); b.appendChild(el("i"));
      b.appendChild(el("span", "z-sr-only", "The assistant is writing a reply"));
      typingEl.appendChild(b);
      log.appendChild(typingEl); scrollEnd();
    } else if (!on && typingEl) {
      typingEl.remove(); typingEl = null;
    }
  }
  function chips(list) {
    var box = el("div", "zc-chips");
    box.setAttribute("role", "group"); box.setAttribute("aria-label", "Suggested questions");
    (list || []).forEach(function (c) {
      var b = el("button", "zc-chip", c); b.type = "button";
      b.addEventListener("click", function () { send(c); });
      box.appendChild(b);
    });
    append(box);
  }
  function lockLimit(why) { limitLocked = true; lock(why); }
  function lock(why) {
    locked = true;
    input.disabled = true;
    input.placeholder = why || "This chat is closed.";
    syncSend();
  }

  /* ---------------------------------------------------------------- sending */
  function send(text) {
    text = (text || "").trim();
    if (!text || busy || locked || !cfg) return;
    var max = cfg.max_len || 1000;
    if (text.length > max) { note("That's a long one. Please keep a message under " + max + " characters."); return; }
    var ch = log.querySelector(".zc-chips"); if (ch) ch.remove();
    addMe(text);
    input.value = ""; sizeInput();
    busy = true; syncSend(); if (!held) showTyping(true);
    var t0 = Date.now();
    post("message", { sid: sid, text: text, page: location.pathname, attr: attr(), website: hp.value })
      .then(function (j) {
        setTimeout(function () { reply(j); }, Math.max(0, 500 - (Date.now() - t0)));
      }, function () {
        busy = false; showTyping(false); syncSend();
        if (cfg && cfg.offline) addAI(cfg.offline, true);
        offerCard(true);
      });
  }
  function reply(j) {
    busy = false; showTyping(false); syncSend();
    if (j && j.sid) { sid = j.sid; store("zc_sid", sid); }
    if (!j || (!j.reply && !j.ok)) {
      note((j && j.error) || "That didn't go through. Please try again.");
      return;
    }
    if (j.state === "human") {                 // a person holds the chat: they answer, the AI stays quiet
      track("chat_message");
      if (j.held) setHeld(j.held);
      if (j.offer_lead) offerCard(false, j.prefill);
      if (!isPhone() && !locked && !emit("active")) input.focus({ preventScroll: true });
      if (hum) hSchedule(0);
      return;
    }
    if (j.reply) addAI(j.reply.blocks, true);
    track("chat_message");
    if (j.state === "limited" || j.closed) {
      closedNow = true;
      lockLimit("This chat has reached its limit." + (cardDone ? "" : " Leave your number above."));
      offerCard(true);
    } else if (j.state === "unavailable" || j.state === "fallback") {
      offerCard(true, j.prefill);
    } else if (j.offer_lead) {
      offerCard(false, j.prefill);
    }
    if (!isPhone() && !locked && !emit("active")) input.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- the lead card */
  function offerCard(force, prefill) {
    if (cardDone || !cfg) return;
    if (card && log.contains(card)) {           // one card at a time; fill a number they typed
      if (prefill && prefill.phone) fillPhone(card, prefill.phone);
      // and bring it back under the latest exchange (it stayed where it was first offered, above newer messages),
      // unless they're typing in it: moving a focused field would drop their focus.
      if (!card.contains(document.activeElement)) append(card);
      return;
    }
    if (dismissed && !force) {
      if (!ctaShown) { ctaShown = true; addCta(); }
      return;
    }
    card = buildCard(prefill);
    append(card);
  }
  function addCta() {
    var b = el("button", "zc-cta"); b.type = "button";
    b.appendChild(icon("phone")); b.appendChild(el("span", "", "Leave my number"));
    b.addEventListener("click", function () {
      b.remove(); ctaShown = false; dismissed = false; offerCard(true);
      var f = card && card.querySelector("input"); if (f) f.focus();
    });
    append(b);
  }
  function fillPhone(f, phone) {
    var tel = f.querySelector("input[type=tel]"), sel = f.querySelector("select");
    if (!tel || tel.value) return;
    var digits = phone.replace(/\D/g, "");
    if (phone.charAt(0) === "+") {
      for (var i = 0; i < sel.options.length; i++) {
        var code = sel.options[i].value.replace("+", "");
        if (digits.indexOf(code) === 0 && digits.length - code.length >= 7) { sel.selectedIndex = i; digits = digits.slice(code.length); break; }
      }
    }
    tel.value = digits;
  }
  function field(id, label, opt, inputEl) {
    var f = el("div", "zc-f"), l = el("label", "", label);
    l.htmlFor = id;
    if (opt) l.appendChild(el("span", "", " (optional)"));
    inputEl.id = id;
    f.appendChild(l);
    return f;
  }
  function buildCard(prefill) {
    var n = ++cardN, fid = "zc-c" + n;
    var f = el("form", "zc-card"); f.noValidate = true;
    f.setAttribute("aria-labelledby", fid + "-h");
    var head = el("div", "zc-card__head"), ic = el("span", "zc-card__ic");
    ic.appendChild(icon("phone"));
    var ht = el("div"), h = el("h3", "zc-card__h", "Talk it through with a consultant");
    h.id = fid + "-h";
    ht.appendChild(h);
    ht.appendChild(el("p", "zc-card__p", "Free, with no obligation. " + cfg.handoff));
    head.appendChild(ic); head.appendChild(ht);
    f.appendChild(head);

    var name = el("input", "zc-in"); name.name = "name"; name.autocomplete = "name"; name.maxLength = 80; name.required = true;
    var fn = field(fid + "-name", "Your name", false, name); fn.appendChild(name); f.appendChild(fn);

    var sel = el("select", "zc-in"); sel.name = "phone_cc"; sel.setAttribute("aria-label", "Country code");
    (cfg.phone_codes || [["+1", "US +1"]]).forEach(function (pc, i) {
      var o = el("option", "", pc[1]); o.value = pc[0]; if (i === 0) o.selected = true; sel.appendChild(o);
    });
    var tel = el("input", "zc-in"); tel.type = "tel"; tel.name = "phone"; tel.inputMode = "tel";
    tel.autocomplete = "tel-national"; tel.required = true; tel.maxLength = 25;
    var fp = field(fid + "-phone", "Phone number", false, tel);
    var row = el("div", "zc-phone"); row.appendChild(sel); row.appendChild(tel); fp.appendChild(row); f.appendChild(fp);

    var em = el("input", "zc-in"); em.type = "email"; em.name = "email"; em.autocomplete = "email"; em.maxLength = 200;
    var fe = field(fid + "-email", "Email", true, em); fe.appendChild(em); f.appendChild(fe);

    var cons = el("p", "zc-consent"); cons.id = fid + "-consent";
    cons.appendChild(icon("lock")); cons.appendChild(el("span", "", cfg.consent));
    tel.setAttribute("aria-describedby", cons.id);
    f.appendChild(cons);
    var err = el("p", "zc-err"); err.setAttribute("role", "alert"); f.appendChild(err);
    var act = el("div", "zc-act");
    var go = el("button", "zc-btn", "Send my details"); go.type = "submit";
    var later = el("button", "zc-link", "Not now"); later.type = "button";
    act.appendChild(go); act.appendChild(later); f.appendChild(act);
    if (prefill && prefill.phone) fillPhone(f, prefill.phone);

    later.addEventListener("click", function () {
      dismissed = true; f.remove(); card = null;
      if (!isPhone()) input.focus({ preventScroll: true }); else title.focus({ preventScroll: true });
      if (locked) { ctaShown = true; addCta(); }
    });
    [name, tel, em].forEach(function (x) { x.addEventListener("input", function () { x.removeAttribute("aria-invalid"); }); });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      err.textContent = "";
      var bad = null;
      if (!name.value.trim()) bad = [name, "Please add your name."];
      else if (tel.value.replace(/\D/g, "").length < 7) bad = [tel, "Please enter a phone number we can reach you on."];
      else if (em.value.trim() && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(em.value.trim())) bad = [em, "That email address doesn't look right."];
      if (bad) { bad[0].setAttribute("aria-invalid", "true"); err.textContent = bad[1]; bad[0].focus(); return; }
      go.disabled = true; go.textContent = "Sending…";
      post("lead", { sid: sid, name: name.value.trim(), phone_cc: sel.value, phone: tel.value.trim(), email: em.value.trim(),
                     page: location.pathname, attr: attr(), website: hp.value })
        .then(function (j) {
          if (j && j.ok) {
            if (j.sid) { sid = j.sid; store("zc_sid", sid); }
            cardDone = true;
            var done = el("div", "zc-done"); done.setAttribute("role", "status");
            var di = el("span", "zc-done__ic"); di.appendChild(icon("check"));
            done.appendChild(di); done.appendChild(el("span", "", j.message || cfg.thanks));
            f.replaceWith(done); card = null;
            track("chat_lead");
            if (!emit("lead") && !isPhone() && !locked) input.focus({ preventScroll: true });
            scrollEnd();
          } else {
            go.disabled = false; go.textContent = "Send my details";
            err.textContent = (j && j.error) || "That didn't go through. Please try again.";
            var target = { name: name, phone: tel, email: em }[j && j.field];
            if (target) { target.setAttribute("aria-invalid", "true"); target.focus(); }
          }
        }, function () {
          go.disabled = false; go.textContent = "Send my details";
          err.textContent = "We couldn't send that. Check your connection and try again, or call us on " + (cfg.phone_display || "our number") + ".";
        });
    });
    return f;
  }

  /* ---------------------------------------------------------------- people (Job 24), only with cfg.humans */
  function humansInit(h, closed) {
    hum = h; hAfter = h.after || 0; team = !!h.team; names = h.names || []; ask = h.ask || ""; closedNow = !!closed;
    hbar = el("div", "zc-human"); hbar.hidden = true;
    hbtn = el("button", "zc-hbtn"); hbtn.type = "button";
    hbtn.appendChild(icon("person")); hbtn.appendChild(el("span", "zc-hbtn__t", h.label || "Talk to a person"));
    var on = el("span", "zc-hbtn__on"); on.appendChild(el("i")); hOn = el("span", "", "Team online"); on.appendChild(hOn); hbtn.appendChild(on);
    hstat = el("p", "zc-hstat"); hstat.setAttribute("role", "status"); hstat.hidden = true;
    hstat.appendChild(el("i")); hstat.appendChild(el("span", "", "Waiting for a team member to join…"));
    hbar.appendChild(hbtn); hbar.appendChild(hstat);
    panel.insertBefore(hbar, form);
    hbtn.addEventListener("click", askPerson);
    d.addEventListener("visibilitychange", function () { hSchedule(d.hidden ? null : 0); });
    setHeld(h.held || null);
    paintHuman();
    hSchedule(0);
  }
  function paintHuman() {
    if (!hbar) return;
    var waiting = ask === "waiting" && !held;
    hbar.hidden = !!held || !(team || waiting);
    hbtn.hidden = waiting; hstat.hidden = !waiting;
    if (hOn) hOn.textContent = names.length === 1 ? names[0] + " is online" : "Team online";
    // Once per visit, when someone is online and nobody holds the chat: say so plainly in the conversation.
    if (team && !held && !waiting && !store("zc_team_noted") && log && log.childNodes.length) {
      store("zc_team_noted", "1");
      sysLine((names.length === 1 ? names[0] + " from the Zeal team is" : "Someone from the Zeal team is")
        + " online now. Tap “Talk to a person” below to chat with them.");
    }
  }
  function askPerson() {
    if (!hum || held || ask === "waiting" || !cfg) return;
    hbtn.disabled = true;
    post("human", { sid: sid, page: location.pathname, attr: attr(), website: hp.value }).then(function (j) {
      hbtn.disabled = false;
      if (j && j.sid) { sid = j.sid; store("zc_sid", sid); }
      if (!j || !j.ok) { note((j && j.error) || "That didn't go through. Please try again."); return; }
      var ch = log.querySelector(".zc-chips"); if (ch) ch.remove();
      if (j.state === "waiting") {
        if (j.id && j.id > hAfter) { sysLine(j.note); hAfter = j.id; }
        ask = "waiting";
      } else if (j.state === "nobody") {
        team = false; addAI(j.reply.blocks, true); if (j.offer_lead) offerCard(true);
      } else if (j.state === "held") {
        setHeld(j.held);
      }
      paintHuman(); hSchedule(0);
    }, function () { hbtn.disabled = false; note("That didn't go through. Please try again."); });
  }
  function setHeld(h) {
    var was = held ? held.name : null, now = h ? h.name : null;
    held = h || null;
    if (was === now) return;
    if (held) {
      title.textContent = held.name + " · " + (held.team || "Zeal team");
      subAI.textContent = "Team member"; subMore.hidden = true; head.classList.add("is-human");
      if (ask === "waiting") ask = "joined";
      if (limitLocked) { limitLocked = false; locked = false; input.disabled = false; input.placeholder = "Ask about your book…"; syncSend(); }
      emit("human");                            // voice ends gracefully; the person answers in text
    } else {
      title.textContent = "Zeal Assistant";
      subAI.textContent = "AI assistant"; subMore.hidden = false; head.classList.remove("is-human");
      if (closedNow && !locked) lockLimit("This chat has reached its limit." + (cardDone ? "" : " Leave your number above."));
    }
    paintHuman();
  }
  function hPoll() {
    hTimer = null;
    if (!hum || !cfg) return;
    post("poll", { sid: sid, after: hAfter }).then(function (j) {
      if (!j || !j.ok) { hSchedule(j && j.status === 429 ? 15000 : 8000); return; }
      team = !!j.team; names = j.names || names;
      (j.messages || []).forEach(function (m) {
        if (!m || m.id <= hAfter) return;
        hAfter = m.id;
        if (m.role === "agent") addAgent(m);
        else if (m.role === "system") sysLine(m.text);
        else if (m.role === "assistant") addAI(m.blocks, true);
        if (panel.hidden && m.role !== "system") newLauncher();
      });
      hAfter = Math.max(hAfter, j.after || 0);
      if (typeof j.closed === "boolean") closedNow = j.closed;
      if (typeof j.ask === "string") ask = j.ask;
      setHeld(j.held || null);
      if (j.offer_lead) offerCard(true);
      paintHuman();
      hSchedule();
    }, function () { hSchedule(8000); });
  }
  function hSchedule(ms) {
    clearTimeout(hTimer); hTimer = null;
    if (!hum) return;
    if (ms == null) {
      var openNow = panel && !panel.hidden;
      ms = d.hidden ? 15000 : openNow ? (hum.poll_ms || 2500) : (held || ask === "waiting") ? 10000 : -1;
    }
    if (ms >= 0) hTimer = setTimeout(hPoll, ms);   // closed panel, nobody in the chat, nothing asked: no polling
  }
  function newLauncher() {
    d.querySelectorAll("[data-chat-label]").forEach(function (n) { n.textContent = "New message"; });
  }
  function seenLauncher() {
    d.querySelectorAll("[data-chat-label]").forEach(function (n) { if (n.textContent === "New message") n.textContent = "Continue the chat"; });
  }

  /* ---------------------------------------------------------------- the optional nudge */
  function nudge() {
    var launch = d.querySelector(".zc-launch[data-chat-nudge]");
    if (!launch || isPhone() || store("zc_nudge") || store("zc_sid")) return;
    setTimeout(function () {
      if (started || html.classList.contains("zc-open") || store("zc_nudge")) return;
      nudgeEl = el("div", "zc-nudge");
      var o = el("button", "zc-nudge__open"); o.type = "button";
      o.appendChild(el("b", "", "Questions about your book?"));
      o.appendChild(d.createTextNode("Ask Zeal's assistant. It answers in seconds."));
      var x = el("button", "zc-nudge__x"); x.type = "button"; x.setAttribute("aria-label", "Dismiss"); x.appendChild(icon("close"));
      o.addEventListener("click", function () { store("zc_nudge", "1"); open(launch); });
      x.addEventListener("click", function () { store("zc_nudge", "1"); nudgeEl.remove(); nudgeEl = null; launch.focus(); });
      nudgeEl.appendChild(o); nudgeEl.appendChild(x);
      d.body.appendChild(nudgeEl);
    }, 20000);
  }

  /* ---------------------------------------------------------------- voice (Job 22), only with cfg.voice */
  function loadVoice() {
    var n = navigator, A = w.AudioContext || w.webkitAudioContext;
    if (voiceLoading || !cfg || !cfg.voice || !w.isSecureContext || !A || !n.mediaDevices || !n.mediaDevices.getUserMedia) return;
    voiceLoading = true;
    var l = el("link"); l.rel = "stylesheet"; l.href = "/static/zeal/chat-voice.css?v=" + VER;
    l.onload = function () { var s = el("script"); s.src = "/static/zeal/chat-voice.js?v=" + VER; s.async = true; d.body.appendChild(s); };
    d.head.appendChild(l);
  }
  var voiceApi = {
    hooks: hooks, cfg: function () { return cfg; }, sid: function () { return sid; }, post: post, el: el, icon: icon,
    icons: ICONS, attr: attr, store: store, isPhone: isPhone, track: track,
    els: function () { return { root: root, panel: panel, title: title, log: log, form: form, input: input, send: sendBtn, hp: hp }; },
    addAI: addAI, addMe: addMe, note: note, reply: reply, offerCard: offerCard, showTyping: showTyping, scrollEnd: scrollEnd,
    lastAI: function () { return lastAI; }, hasCard: function () { return !!(card && log.contains(card)); },
    card: function () { return card && log.contains(card) ? card : null; },
    busy: function () { return busy; }, setBusy: function (b) { busy = !!b; syncSend(); },
    locked: function () { return locked; }, cardDone: function () { return cardDone; },
    held: function () { return !!held; }
  };

  w.ZealChat = { open: open, close: close, _v: voiceApi };
  nudge();
  if (w.__zcOpen) { var b = w.__zcOpen; w.__zcOpen = null; open(b); }
})();
