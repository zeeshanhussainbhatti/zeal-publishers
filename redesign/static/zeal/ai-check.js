/* Zeal Publishers - the AI Book Check (Job 8). Spec: strategy/TOOL_AI_BOOK_CHECK.md.
 * Content: the #aic-data island (portal/ai_use_content.py, verbatim and dated). Logic:
 * ai-check-engine.js. Flow: 4 parts + where -> the free KDP answer -> phone gate (POST /inbound,
 * form_type=ai_use_check) -> the full report with amber traces from each answer to the words in
 * the rule that decide it, and the dated record (print to PDF). */
(function () {
  "use strict";
  var doc = document, $ = function (id) { return doc.getElementById(id); };
  var island = $("aic-data");
  if (!island || !window.ZealAICheck) return;
  var D = JSON.parse(island.textContent), C = D.config, P = D.page;
  var E = window.ZealAICheck.create(C);
  var RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NS = "http://www.w3.org/2000/svg";
  var STEPS = C.parts.length + 1;   // the four parts, then "where"

  var KEY = "zeal_aic_v1", LKEY = "zeal_aic_lead";
  var S = { answers: { where: [] }, step: 0, gated: false };
  var lead = null, R = null;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* fine */ } }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.answers) S = s; } catch (e) { /* ignore */ }
    try { lead = JSON.parse(sessionStorage.getItem(LKEY) || "null"); } catch (e) { lead = null; }
    if (!Array.isArray(S.answers.where)) S.answers.where = [];
  }
  function scrollTo(node) {
    var y = node.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, y), behavior: RM ? "auto" : "smooth" });
  }
  function today() { return new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); }

  /* ---------------- the questions ---------------- */
  var tool = $("aic-tool"), stage = $("aic-stage"), stepsBar = $("aic-steps"), live = $("aic-live");
  for (var s = 0; s < STEPS; s++) stepsBar.appendChild(doc.createElement("i"));
  C.parts.forEach(function (p) {
    var li = doc.createElement("li"); li.className = "is-empty"; li.setAttribute("data-part", p.id);
    li.innerHTML = "<b></b><span>…</span>"; li.firstChild.textContent = p.label; live.appendChild(li);
  });
  function paintLive(partId) {
    C.parts.forEach(function (p) {
      var li = live.querySelector('[data-part="' + p.id + '"]'), o = E.opt(p.id, S.answers[p.id]);
      li.classList.toggle("is-empty", !o);
      var sp = li.querySelector("span"), txt = o ? o.record : "…";
      if (sp.textContent !== txt) {
        sp.textContent = txt;
        if (o && p.id === partId && !RM) { li.classList.remove("is-ink"); void li.offsetWidth; li.classList.add("is-ink"); }
      }
    });
  }
  function paintSteps() {
    var items = stepsBar.children;
    for (var i = 0; i < items.length; i++) { items[i].classList.toggle("is-done", i < S.step); items[i].classList.toggle("is-now", i === S.step); }
    $("aic-count").textContent = "Question " + (S.step + 1) + " of " + STEPS;
  }
  function render(dir) {
    var old = stage.querySelector(".aic-card-q:not(.is-leave):not(.is-leave-back)");
    if (old) {
      if (RM) old.remove();
      else { old.classList.add(dir < 0 ? "is-leave-back" : "is-leave"); setTimeout(function () { old.remove(); }, 280); }
    }
    var multi = S.step === C.parts.length;
    var q = multi ? { label: "Where you publish", q: C.where.q, hint: C.where.hint, options: C.where.options } : C.parts[S.step];
    var card = doc.createElement("div"); card.className = "aic-card-q";
    var qid = "aic-q-" + S.step;
    card.innerHTML = '<p class="aic-card-q__k"></p><h2 class="aic-card-q__q" tabindex="-1" id="' + qid + '"></h2><p class="aic-card-q__hint"></p>' +
      '<div class="aic-opts" role="' + (multi ? "group" : "radiogroup") + '" aria-labelledby="' + qid + '"></div>';
    card.querySelector(".aic-card-q__k").textContent = q.label;
    card.querySelector(".aic-card-q__q").textContent = q.q;
    card.querySelector(".aic-card-q__hint").textContent = q.hint || "";
    var box = card.querySelector(".aic-opts");
    q.options.forEach(function (o, i) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "aic-opt" + (multi ? " aic-opt--multi" : "");
      b.setAttribute("role", multi ? "checkbox" : "radio");
      var on = multi ? S.answers.where.indexOf(o.key) >= 0 : S.answers[q.id] === o.key;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.innerHTML = '<span class="aic-opt__mark" aria-hidden="true"></span><span></span>';
      b.lastChild.textContent = o.label;
      b.addEventListener("click", function () { pick(i); });
      box.appendChild(b);
    });
    if (multi) {
      var go = doc.createElement("button");
      go.type = "button"; go.className = "z-btn aic-next"; go.innerHTML = "<span>See my answer</span>";
      go.addEventListener("click", finishQuestions);
      card.appendChild(go);
    }
    if (!RM && dir) card.classList.add(dir < 0 ? "is-enter-back" : "is-enter");
    stage.appendChild(card);
    paintSteps();
    if (dir) card.querySelector(".aic-card-q__q").focus({ preventScroll: true });
  }
  var busy = false;
  function pick(i) {
    if (busy) return;
    var card = stage.querySelector(".aic-card-q:not(.is-leave):not(.is-leave-back)");
    var btns = card ? card.querySelectorAll(".aic-opt") : [];
    if (S.step === C.parts.length) {
      var k = C.where.options[i].key, at = S.answers.where.indexOf(k);
      if (at >= 0) S.answers.where.splice(at, 1); else S.answers.where.push(k);
      if (btns[i]) btns[i].setAttribute("aria-checked", at >= 0 ? "false" : "true");
      save(); return;
    }
    var part = C.parts[S.step];
    S.answers[part.id] = part.options[i].key; save();
    Array.prototype.forEach.call(btns, function (b, n) { b.setAttribute("aria-checked", n === i ? "true" : "false"); });
    paintLive(part.id);
    busy = true;
    setTimeout(function () { busy = false; S.step++; save(); render(1); }, RM ? 0 : 280);
  }
  function back() {
    if (S.step === 0) { scrollTo($("aic-h1")); return; }
    S.step--; save(); render(-1);
  }
  $("aic-back").addEventListener("click", back);
  function openTool() {
    tool.hidden = false; $("aic-verdict").hidden = true; $("aic-report").hidden = true;
    render(0); paintLive(null); scrollTo(tool);
  }
  $("aic-start").addEventListener("click", function () {
    if (S.gated || E.complete(S.answers)) { /* a finished check: start a fresh one */ S = { answers: { where: [] }, step: 0, gated: false }; save(); }
    openTool();
  });

  doc.addEventListener("keydown", function (ev) {
    if (tool.hidden || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var tag = (ev.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    var r = tool.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    var n = parseInt(ev.key, 10), opts = stage.querySelectorAll(".aic-card-q:not(.is-leave):not(.is-leave-back) .aic-opt");
    if (n >= 1 && n <= opts.length) { ev.preventDefault(); pick(n - 1); return; }
    if (ev.key === "Backspace") { ev.preventDefault(); back(); return; }
    if (ev.key === "Enter" && S.step === C.parts.length && doc.activeElement && !doc.activeElement.classList.contains("aic-opt")) { ev.preventDefault(); finishQuestions(); }
  });

  /* ---------------- the free answer ---------------- */
  function finishQuestions() {
    if (!S.answers.where.length) S.answers.where = ["unsure"];
    if (!E.complete(S.answers)) { S.step = 0; render(-1); return; }
    S.step = STEPS; save();
    showVerdict(true);
  }
  function showVerdict(animate) {
    R = E.evaluate(S.answers);
    tool.hidden = true; $("aic-verdict").hidden = false;
    var card = doc.querySelector(".aic-vcard");
    $("aic-v-h").textContent = R.headline;
    $("aic-v-p").textContent = R.headline_line;
    var chips = $("aic-chips"); chips.innerHTML = "";
    R.parts.forEach(function (x, i) {
      var li = doc.createElement("li"); li.className = "aic-chip aic-chip--" + x.kdp;
      li.innerHTML = '<span class="aic-chip__part"></span><span class="aic-chip__st"></span>';
      li.firstChild.textContent = x.label; li.lastChild.textContent = x.status;
      if (animate && !RM) li.style.animationDelay = (0.25 + i * 0.12) + "s";
      chips.appendChild(li);
    });
    card.classList.remove("is-in"); if (animate && !RM) { void card.offsetWidth; card.classList.add("is-in"); }
    $("aic-gate").hidden = !!S.gated;
    scrollTo($("aic-verdict")); $("aic-v-h").focus({ preventScroll: true });
  }

  /* ---------------- the gate ---------------- */
  function attribution(payload) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (payload[k] == null) payload[k] = f[k]; }
    return payload;
  }
  var form = $("aic-form"), errEl = $("aic-err"), goBtn = $("aic-go");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("aic-name").value.trim(), email = $("aic-email").value.trim();
    var digits = $("aic-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    var st = form.querySelector('input[name="stage"]:checked');
    if (!name) { errEl.textContent = "Please add your name."; $("aic-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("aic-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("aic-email").focus(); return; }
    if (!st) { errEl.textContent = "Please pick when you plan to publish."; form.querySelector('input[name="stage"]').focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    S.answers.stage = st.value; save();
    R = E.evaluate(S.answers);
    var phone = $("aic-cc").value + digits;
    var payload = attribution({ name: name, phone: phone, email: email, page: "ai-book-check", form_type: "ai_use_check",
      magnet: "AI Book Check", message: E.summary(S.answers, R) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); return; }
        lead = { name: name, email: email, cc: $("aic-cc").value, digits: digits, phone: phone };
        try { sessionStorage.setItem(LKEY, JSON.stringify(lead)); } catch (e) { /* ignore */ }
        S.gated = true; save();
        $("aic-gate").hidden = true;
        showReport(true);
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  /* ---------------- the full report ---------------- */
  function quoteNode(key, tagName) {
    var q = C.quotes[key], el = doc.createElement(tagName || "blockquote");
    // quotes inside the quote become single curly quotes (the source's words are unchanged)
    var text = q.text.replace(/[“"]([^”"]+)[”"]/g, "‘$1’");
    var at = text.indexOf(q.hl);
    el.appendChild(doc.createTextNode("“" + text.slice(0, at)));
    var m = doc.createElement("mark"); m.textContent = q.hl; el.appendChild(m);
    el.appendChild(doc.createTextNode(text.slice(at + q.hl.length) + "”"));
    var cite = doc.createElement("cite"); cite.textContent = C.sources[q.src].name; el.appendChild(cite);
    return el;
  }
  function wire(row) {
    var svg = row.querySelector(".aic-row__wire"), path = svg.firstChild;
    var ans = row.querySelector(".aic-row__ans"), mark = row.querySelector(".aic-row__rule mark");
    var rb = row.getBoundingClientRect(), a = ans.getBoundingClientRect(), m = mark.getBoundingClientRect();
    var side = a.right < m.left;   // two columns: wire from the answer's right edge to the mark's left
    var x1 = side ? a.right - rb.left : a.left - rb.left + 24, y1 = side ? a.top - rb.top + a.height / 2 : a.bottom - rb.top;
    var x2 = m.left - rb.left - 4, y2 = m.top - rb.top + m.height / 2;
    var d = side ? "M" + x1 + " " + y1 + " C " + (x1 + 40) + " " + y1 + ", " + (x2 - 40) + " " + y2 + ", " + x2 + " " + y2
                 : "M" + x1 + " " + y1 + " C " + x1 + " " + (y1 + 30) + ", " + (x2 - 30) + " " + y2 + ", " + x2 + " " + y2;
    path.setAttribute("d", d);
    var len = Math.ceil(path.getTotalLength ? path.getTotalLength() : 400);
    path.style.setProperty("--len", len);
  }
  function buildTrace() {
    var box = $("aic-trace"); box.innerHTML = "";
    R.trace.forEach(function (t) {
      var row = doc.createElement("div"); row.className = "aic-row";
      var svg = doc.createElementNS(NS, "svg"); svg.setAttribute("class", "aic-row__wire"); svg.setAttribute("aria-hidden", "true");
      svg.appendChild(doc.createElementNS(NS, "path")); row.appendChild(svg);
      var ans = doc.createElement("div"); ans.className = "aic-row__ans";
      ans.innerHTML = "<b></b><span></span>"; ans.firstChild.textContent = t.part; ans.lastChild.textContent = t.answer;
      row.appendChild(ans);
      var q = quoteNode(t.quote); q.className = "aic-row__rule"; row.appendChild(q);
      box.appendChild(row);
    });
    var rows = Array.prototype.slice.call(box.children);
    rows.forEach(wire);
    if (RM || !("IntersectionObserver" in window)) { rows.forEach(function (r) { r.classList.add("is-in"); }); return; }
    var n = 0;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) {
        if (!x.isIntersecting) return;
        io.unobserve(x.target);
        var row = x.target; setTimeout(function () { row.classList.add("is-in"); }, (n++ % 4) * 220);
      });
    }, { threshold: 0.5 });
    rows.forEach(function (r) { io.observe(r); });
  }
  var rewire = null;
  window.addEventListener("resize", function () {
    clearTimeout(rewire);
    rewire = setTimeout(function () { Array.prototype.forEach.call(doc.querySelectorAll(".aic-row"), wire); }, 150);
  });

  function fillCards() {
    $("aic-guild-h").textContent = R.guild_line + (R.cover_note ? " " + C.guild_cover_note : "");
    var gq = $("aic-guild-q"); gq.innerHTML = "";
    var textOpt = E.opt("text", S.answers.text);
    var gkeys = textOpt.quotes.filter(function (k) { return k.indexOf("guild_") === 0; });
    if (!gkeys.length && R.guild !== "unknown") gkeys = ["guild_def"];
    if (R.cover_note) gkeys.push("guild_cover");
    gkeys.forEach(function (k) { gq.appendChild(quoteNode(k)); });

    $("aic-usco-h").textContent = R.usco_line;
    var uq = $("aic-usco-q"); uq.innerHTML = "";
    var ukeys = { pure: ["usco_pure", "usco_disclose", "usco_exclude"], disclose: ["usco_disclose", "usco_exclude"],
                  assist: ["usco_assist"], unknown: ["usco_disclose"], clear: [], na: [] }[R.usco] || [];
    ukeys.forEach(function (k) { uq.appendChild(quoteNode(k)); });

    var notes = $("aic-notes"); notes.innerHTML = "";
    R.notes.forEach(function (t) { var li = doc.createElement("li"); li.textContent = t; notes.appendChild(li); });
    $("aic-notes-wrap").hidden = !R.notes.length;
  }
  function fillRecord(animate) {
    var list = $("aic-record-list"); list.innerHTML = "";
    R.record.forEach(function (r) {
      var dt = doc.createElement("dt"), dd = doc.createElement("dd");
      dt.textContent = r.label; dd.textContent = r.line; list.appendChild(dt); list.appendChild(dd);
    });
    var date = today();
    $("aic-stamp-date").textContent = date;
    $("aic-record-fine").textContent = "Recorded with the AI Book Check by " + P.brand + " on " + date + ". This is the author’s own account of how the book was made. It is not legal advice and not a certification. Rules quoted as read on " + C.verified_label + ".";
    if (lead && !$("aic-r-author").value) $("aic-r-author").value = lead.name;
    var rec = $("aic-record");
    rec.classList.remove("is-stamping");
    if (animate && !RM && "IntersectionObserver" in window) {
      var sio = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { sio.disconnect(); rec.classList.add("is-stamping"); } }, { threshold: 0.6 });
      sio.observe(rec);
    }
  }
  function fillCta() {
    var n = C.next[R.next];
    $("aic-cta-h").textContent = n.h; $("aic-cta-p").textContent = n.p; $("aic-cta-label").textContent = n.cta;
    $("aic-cta-go").setAttribute("href", n.href);
    $("aic-callnow").hidden = !lead;
  }
  function showReport(animate) {
    if (!R) R = E.evaluate(S.answers);
    $("aic-report").hidden = false;
    fillCards(); fillRecord(animate); fillCta(); buildTrace();
    scrollTo($("aic-report")); $("aic-r-h").focus({ preventScroll: true });
  }

  $("aic-cta-go").addEventListener("click", function () {
    if ((this.getAttribute("href") || "").indexOf("/contact") !== 0) return;
    try {
      sessionStorage.setItem("zeal_prefill", JSON.stringify({
        name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "AI Book Check: " + R.headline + (R.flagged.length ? " (" + R.flagged.join(", ").toLowerCase() + ")" : "") + "."
      }));
    } catch (e) { /* the booking still works without the prefill */ }
  });
  var callBtn = $("aic-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var payload = attribution({ name: lead.name, phone: lead.phone, email: lead.email, page: "ai-book-check",
      form_type: "call_now", magnet: "AI Book Check", message: "CALL ME NOW | " + E.summary(S.answers, R) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var done = $("aic-callnow-done");
        if (!d || !d.ok) { done.hidden = false; done.textContent = (d && d.error) || "That didn’t go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = P.callback_confirmation.replace("{phone}", lead.cc + " " + lead.digits);
        done.hidden = false; callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { var done = $("aic-callnow-done"); done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });
  $("aic-print").addEventListener("click", function () {
    doc.body.classList.add("aic-print-record");
    var off = function () { doc.body.classList.remove("aic-print-record"); window.removeEventListener("afterprint", off); };
    window.addEventListener("afterprint", off);
    window.print();
    setTimeout(off, 1500);
  });
  $("aic-retake").addEventListener("click", function () {
    S = { answers: { where: [] }, step: 0, gated: false }; save(); R = null;
    $("aic-report").hidden = true; $("aic-verdict").hidden = true;
    goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
    openTool();
  });

  /* ---------------- coming back ---------------- */
  load();
  var resume = $("aic-resume");
  var mk = function (label, fn) { var b = doc.createElement("button"); b.type = "button"; b.className = "aic-linkbtn"; b.textContent = label; b.addEventListener("click", fn); return b; };
  if (S.gated && E.complete(S.answers) && S.answers.stage) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Your last check is saved on this device. "));
    resume.appendChild(mk("See the full report", function () { showVerdict(false); showReport(false); }));
    resume.appendChild(doc.createTextNode("."));
  } else if (S.step > 0 && S.step < STEPS) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Welcome back. You were on question " + (S.step + 1) + " of " + STEPS + ". "));
    resume.appendChild(mk("Pick up where I left off", function () { tool.hidden = false; render(1); paintLive(null); scrollTo(tool); }));
    resume.appendChild(doc.createTextNode("."));
  } else if (S.step >= STEPS && E.complete(S.answers)) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Your answers are saved. "));
    resume.appendChild(mk("See my answer", function () { showVerdict(false); }));
    resume.appendChild(doc.createTextNode("."));
  }
})();
