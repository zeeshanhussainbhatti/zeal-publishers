/* Zeal Publishers - the Audiobook Cost & Path Planner (Job 9). Spec: strategy/TOOL_AUDIOBOOK_PLANNER.md.
 * Facts and copy: the #ab-data island (portal/audiobook_content.py, official pages, dated). Logic:
 * audiobook-engine.js. Flow: live length + cost -> 6 questions -> best fit (free) -> phone gate
 * (POST /inbound, form_type=audiobook_planner) -> the full plan. No invented sales or earnings. */
(function () {
  "use strict";
  var doc = document, $ = function (id) { return doc.getElementById(id); };
  var island = $("ab-data");
  if (!island || !window.ZealAudiobook) return;
  var D = JSON.parse(island.textContent), C = D.config, P = D.page;
  var E = window.ZealAudiobook.create(C);
  var RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NQ = C.questions.length;
  var STATUS = { fits: "Fits", cond: "Fits if…", no: "Doesn't fit" };

  var KEY = "zeal_ab_v1", LKEY = "zeal_ab_lead";
  var S = { answers: {}, step: 0, gated: false, words: 60000, rate: 250 };
  var lead = null, R = null;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* fine */ } }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.answers) S = s; } catch (e) { /* ignore */ }
    try { lead = JSON.parse(sessionStorage.getItem(LKEY) || "null"); } catch (e) { lead = null; }
  }
  function scrollTo(node) {
    var y = node.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, y), behavior: RM ? "auto" : "smooth" });
  }
  function seeded(n, seed) {   // stable bar heights, so the waveform never jumps between renders
    var a = seed, out = [];
    for (var i = 0; i < n; i++) { a = (a * 1103515245 + 12345) & 0x7fffffff; out.push(0.25 + 0.75 * ((a % 1000) / 1000)); }
    return out;
  }
  function bars(el, n, seed, delays) {
    seeded(n, seed).forEach(function (h, i) {
      var b = doc.createElement("i"); b.style.setProperty("--h", h.toFixed(2));
      if (delays) b.style.setProperty("--d", (-(i * 0.07) % 1.6).toFixed(2) + "s");
      el.appendChild(b);
    });
  }
  function complete() { return C.questions.every(function (q) { return !!S.answers[q.id]; }); }

  /* ---------------- countdown (switches itself off after 2026) ---------------- */
  var left = E.daysLeft(new Date());
  if (left !== null) { $("ab-days").textContent = left; $("ab-countdown").hidden = false; }

  /* ---------------- hero wave + the live calculator ---------------- */
  bars($("ab-hero-wave"), 44, 7, true);
  var track = $("ab-track"), TRACK_N = 60, MAX_H = 250000 / C.words_per_hour;
  bars(track, TRACK_N, 31, false);
  var words = $("ab-words"), rate = $("ab-rate");
  function fill(r) { r.style.setProperty("--p", (100 * (r.value - r.min) / (r.max - r.min)).toFixed(1) + "%"); }
  var shownHours = null;
  function tween(node, from, to, fmt) {
    if (RM || from === null) { node.textContent = fmt(to); return; }
    var t0 = performance.now();
    (function tick(t) { var p = Math.min(1, (t - t0) / 260); node.textContent = fmt(from + (to - from) * p); if (p < 1) requestAnimationFrame(tick); })(t0);
  }
  function calc() {
    S.words = +words.value; S.rate = +rate.value; save();
    fill(words); fill(rate);
    $("ab-words-out").textContent = S.words.toLocaleString("en-US") + " words";
    $("ab-rate-out").textContent = "$" + S.rate;
    var h = E.hours(S.words), c = E.cost(h, S.rate);
    tween($("ab-hours"), shownHours, h, function (v) { return v.toFixed(1); });
    shownHours = h;
    $("ab-cost").textContent = E.money(c);
    var on = Math.max(1, Math.round(TRACK_N * h / MAX_H));
    Array.prototype.forEach.call(track.children, function (b, i) { b.classList.toggle("is-on", i < on); });
  }
  words.addEventListener("input", calc); rate.addEventListener("input", calc);

  /* ---------------- the questions ---------------- */
  var tool = $("ab-tool"), stage = $("ab-stage"), stepsBar = $("ab-steps");
  for (var s = 0; s < NQ; s++) stepsBar.appendChild(doc.createElement("i"));
  function render(dir) {
    var old = stage.querySelector(".ab-card:not(.is-leave):not(.is-leave-back)");
    if (old) {
      if (RM) old.remove();
      else { old.classList.add(dir < 0 ? "is-leave-back" : "is-leave"); setTimeout(function () { old.remove(); }, 280); }
    }
    var q = C.questions[S.step], qid = "ab-q-" + S.step;
    var card = doc.createElement("div"); card.className = "ab-card";
    card.innerHTML = '<h2 class="ab-card__q" tabindex="-1" id="' + qid + '"></h2><div class="ab-opts" role="radiogroup" aria-labelledby="' + qid + '"></div>';
    card.querySelector(".ab-card__q").textContent = q.q;
    var box = card.querySelector(".ab-opts");
    q.options.forEach(function (o, i) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "ab-opt"; b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", S.answers[q.id] === o.key ? "true" : "false");
      b.innerHTML = '<span class="ab-opt__key" aria-hidden="true">' + (i + 1) + "</span><span></span>";
      b.lastChild.textContent = o.label;
      b.addEventListener("click", function () { pick(i); });
      box.appendChild(b);
    });
    if (!RM && dir) card.classList.add(dir < 0 ? "is-enter-back" : "is-enter");
    stage.appendChild(card);
    var items = stepsBar.children;
    for (var i = 0; i < items.length; i++) { items[i].classList.toggle("is-done", i < S.step); items[i].classList.toggle("is-now", i === S.step); }
    $("ab-count").textContent = "Question " + (S.step + 1) + " of " + NQ;
    if (dir) card.querySelector(".ab-card__q").focus({ preventScroll: true });
  }
  var busy = false;
  function pick(i) {
    if (busy) return;
    var q = C.questions[S.step];
    S.answers[q.id] = q.options[i].key; save();
    var card = stage.querySelector(".ab-card:not(.is-leave):not(.is-leave-back)");
    if (card) Array.prototype.forEach.call(card.querySelectorAll(".ab-opt"), function (b, n) { b.setAttribute("aria-checked", n === i ? "true" : "false"); });
    busy = true;
    setTimeout(function () {
      busy = false;
      if (S.step < NQ - 1) { S.step++; save(); render(1); }
      else { S.step = NQ; save(); showVerdict(true); }
    }, RM ? 0 : 280);
  }
  function back() { if (S.step === 0) { scrollTo($("ab-calc")); return; } S.step--; save(); render(-1); }
  $("ab-back").addEventListener("click", back);
  function openTool() { tool.hidden = false; $("ab-verdict").hidden = true; $("ab-report").hidden = true; render(0); scrollTo(tool); }
  $("ab-start").addEventListener("click", function () {
    if (S.gated || complete()) { S.answers = {}; S.step = 0; S.gated = false; save(); }
    openTool();
  });
  doc.addEventListener("keydown", function (ev) {
    if (tool.hidden || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var tag = (ev.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    var r = tool.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    var n = parseInt(ev.key, 10), opts = stage.querySelectorAll(".ab-card:not(.is-leave):not(.is-leave-back) .ab-opt");
    if (n >= 1 && n <= opts.length) { ev.preventDefault(); pick(n - 1); return; }
    if (ev.key === "Backspace") { ev.preventDefault(); back(); }
  });

  /* ---------------- the free answer ---------------- */
  function legacyBox(el, full) {
    el.innerHTML = ""; el.hidden = true;
    if (R.legacy === "legacy") {
      var h = doc.createElement("h3"); h.textContent = C.legacy_action.h; el.appendChild(h);
      var p = doc.createElement("p"); p.textContent = C.legacy_action.p; el.appendChild(p);
      if (full) {
        var ol = doc.createElement("ol");
        C.enroll_steps.forEach(function (t) { var li = doc.createElement("li"); li.textContent = t; ol.appendChild(li); });
        el.appendChild(ol);
      }
      el.hidden = false;
    } else if (R.legacy === "new" || R.legacy === "unsure") {
      var p2 = doc.createElement("p"); p2.textContent = R.legacy === "new" ? C.new_model_note : C.unsure_note; el.appendChild(p2);
      el.hidden = false;
    }
  }
  function showVerdict(animate) {
    R = E.evaluate(S.answers, S.words, S.rate);
    tool.hidden = true; $("ab-verdict").hidden = false;
    var card = doc.querySelector(".ab-vcard"), best = R.best ? C.paths[R.best] : null;
    if (R.legacy === "legacy") {   // an existing title on the old model: the deadline comes first
      $("ab-v-k").textContent = "Your next step";
      $("ab-v-h").textContent = C.legacy_action.h;
      $("ab-v-p").textContent = C.legacy_action.p.replace(/ It takes three steps:$/, "") + " For a new production, here is how each path fits:";
    } else {
      $("ab-v-k").textContent = "Your best fit";
      $("ab-v-h").textContent = best ? best.name : "No path fits every answer";
      $("ab-v-p").textContent = best ? best.who + (R.paths[0].status === "cond" ? " It fits, with a condition you'll see in your plan." : "")
                                     : "Something has to give: budget, exclusivity or voice. Your full plan shows exactly what each path needs.";
    }
    var chips = $("ab-chips"); chips.innerHTML = "";
    R.paths.forEach(function (p, i) {
      var li = doc.createElement("li"); li.className = "ab-chip ab-chip--" + p.status + (p.key === R.best ? " ab-chip--best" : "");
      li.innerHTML = '<span class="ab-chip__name"></span><span class="ab-chip__st"></span>';
      li.firstChild.textContent = p.short; li.lastChild.textContent = STATUS[p.status];
      if (animate && !RM) li.style.animationDelay = (0.2 + i * 0.1) + "s";
      chips.appendChild(li);
    });
    legacyBox($("ab-legacy-free"), false);
    if (R.legacy === "legacy") $("ab-legacy-free").hidden = true;   // already the headline
    card.classList.remove("is-in"); if (animate && !RM) { void card.offsetWidth; card.classList.add("is-in"); }
    $("ab-gate").hidden = !!S.gated;
    scrollTo($("ab-verdict")); $("ab-v-h").focus({ preventScroll: true });
  }

  /* ---------------- the gate ---------------- */
  function attribution(payload) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (payload[k] == null) payload[k] = f[k]; }
    return payload;
  }
  var form = $("ab-form"), errEl = $("ab-err"), goBtn = $("ab-go");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("ab-name").value.trim(), email = $("ab-email").value.trim();
    var digits = $("ab-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    var st = form.querySelector('input[name="stage"]:checked');
    if (!name) { errEl.textContent = "Please add your name."; $("ab-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("ab-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("ab-email").focus(); return; }
    if (!st) { errEl.textContent = "Please pick when you want the audiobook out."; form.querySelector('input[name="stage"]').focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    S.answers.stage = st.value; save();
    R = E.evaluate(S.answers, S.words, S.rate);
    var phone = $("ab-cc").value + digits;
    var payload = attribution({ name: name, phone: phone, email: email, page: "audiobook-cost-calculator",
      form_type: "audiobook_planner", magnet: "Audiobook Cost & Path Planner", message: E.summary(S.answers, R, S.words, S.rate) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); return; }
        lead = { name: name, email: email, cc: $("ab-cc").value, digits: digits, phone: phone };
        try { sessionStorage.setItem(LKEY, JSON.stringify(lead)); } catch (e) { /* ignore */ }
        S.gated = true; save();
        $("ab-gate").hidden = true;
        showReport(true);
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  /* ---------------- the full plan ---------------- */
  function quote(key) {
    var q = C.quotes[key], src = C.sources[q.src];
    var bq = doc.createElement("blockquote"); bq.textContent = "“" + q.text.replace(/'/g, "’") + "”";
    var cite = doc.createElement("cite"), a = doc.createElement("a");
    a.href = src.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = src.name; cite.appendChild(a); bq.appendChild(cite);
    return bq;
  }
  function pathCard(p, i) {
    var el = doc.createElement("article");
    el.className = "ab-path ab-path--" + p.status + (p.key === R.best ? " ab-path--best" : "");
    el.innerHTML = '<div class="ab-path__top"><div><h3 class="ab-path__name"></h3><p class="ab-path__short"></p></div><span class="ab-path__st"></span></div>' +
      '<div class="ab-path__wave" aria-hidden="true"></div><p class="ab-path__who"></p><dl></dl>';
    el.querySelector(".ab-path__name").textContent = p.name;
    el.querySelector(".ab-path__short").textContent = p.short;
    el.querySelector(".ab-path__st").textContent = STATUS[p.status];
    if (p.key === R.best) { var b = doc.createElement("span"); b.className = "ab-path__best"; b.textContent = "Best fit"; el.appendChild(b); }
    var wave = el.querySelector(".ab-path__wave");
    seeded(36, 11 + i * 7).forEach(function (h, n) { var w = doc.createElement("i"); w.style.setProperty("--h", h.toFixed(2)); w.style.setProperty("--d", (n * 0.025).toFixed(3) + "s"); wave.appendChild(w); });
    el.querySelector(".ab-path__who").textContent = p.who;
    var dl = el.querySelector("dl");
    [["Royalty", p.royalty], ["Upfront", p.upfront], ["Kindle+", (function (t) { return t.charAt(0).toUpperCase() + t.slice(1); })(p.kplus.replace(/^Kindle\+: /, ""))]].forEach(function (row) {
      var dt = doc.createElement("dt"), dd = doc.createElement("dd"); dt.textContent = row[0]; dd.textContent = row[1]; dl.appendChild(dt); dl.appendChild(dd);
    });
    if (p.reasons.length) {
      var ul = doc.createElement("ul"); ul.className = "ab-path__why";
      p.reasons.forEach(function (t) { var li = doc.createElement("li"); li.textContent = t; ul.appendChild(li); });
      el.appendChild(ul);
    }
    p.quotes.forEach(function (k) { el.appendChild(quote(k)); });
    return el;
  }
  function showReport(animate) {
    if (!R) R = E.evaluate(S.answers, S.words, S.rate);
    $("ab-report").hidden = false;
    $("ab-sum").textContent = S.words.toLocaleString("en-US") + " words · about " + R.hours + " finished hours · " +
      R.cost_text + " to pay a narrator at $" + S.rate + " per finished hour.";
    legacyBox($("ab-legacy"), true);
    var box = $("ab-paths"); box.innerHTML = "";
    R.paths.forEach(function (p, i) { box.appendChild(pathCard(p, i)); });
    var cards = Array.prototype.slice.call(box.children);
    if (RM || !("IntersectionObserver" in window)) cards.forEach(function (c) { c.classList.add("is-play"); });
    else {
      var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); x.target.classList.add("is-play"); } }); }, { threshold: 0.4 });
      cards.forEach(function (c) { io.observe(c); });
    }
    var showK = S.answers.select !== "none" && (R.best === "p4p_ex" || ["legacy", "new", "unsure"].indexOf(R.legacy || "") >= 0);
    $("ab-kplus").hidden = !showK;
    if (showK) {
      var ul = $("ab-kplus-list"); ul.innerHTML = "";
      C.kplus_checklist.forEach(function (t) { var li = doc.createElement("li"); li.textContent = t; ul.appendChild(li); });
      $("ab-kplus-fine").textContent = "KDP: “" + C.quotes.kplus_pay.text + "” “" + C.quotes.kplus_us.text + "”";
    }
    var c = C.cta[R.cta];
    $("ab-cta-h").textContent = c.h; $("ab-cta-p").textContent = c.p; $("ab-cta-label").textContent = c.cta;
    $("ab-cta-go").setAttribute("href", c.href);
    $("ab-callnow").hidden = !lead;
    scrollTo($("ab-report")); $("ab-r-h").focus({ preventScroll: true });
  }
  $("ab-cta-go").addEventListener("click", function () {
    if ((this.getAttribute("href") || "").indexOf("/contact") !== 0) return;
    try {
      sessionStorage.setItem("zeal_prefill", JSON.stringify({
        name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "Audiobook planner: " + S.words + " words, about " + R.hours + " hours. Best fit: " + (R.best_name || "none") + "."
      }));
    } catch (e) { /* the booking still works without the prefill */ }
  });
  var callBtn = $("ab-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var payload = attribution({ name: lead.name, phone: lead.phone, email: lead.email, page: "audiobook-cost-calculator",
      form_type: "call_now", magnet: "Audiobook Cost & Path Planner", message: "CALL ME NOW | " + E.summary(S.answers, R, S.words, S.rate) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var done = $("ab-callnow-done");
        if (!d || !d.ok) { done.hidden = false; done.textContent = (d && d.error) || "That didn’t go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = P.callback_confirmation.replace("{phone}", lead.cc + " " + lead.digits);
        done.hidden = false; callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { var done = $("ab-callnow-done"); done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });
  $("ab-retake").addEventListener("click", function () {
    S.answers = {}; S.step = 0; S.gated = false; save(); R = null;
    $("ab-report").hidden = true; $("ab-verdict").hidden = true;
    goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
    openTool();
  });

  /* ---------------- coming back ---------------- */
  load();
  words.value = S.words || 60000; rate.value = S.rate || 250; calc();
  var resume = $("ab-resume");
  var mk = function (label, fn) { var b = doc.createElement("button"); b.type = "button"; b.className = "ab-linkbtn"; b.textContent = label; b.addEventListener("click", fn); return b; };
  if (S.gated && complete() && S.answers.stage) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Your last plan is saved on this device. "));
    resume.appendChild(mk("See it", function () { showVerdict(false); showReport(false); }));
    resume.appendChild(doc.createTextNode("."));
  } else if (S.step > 0 && S.step < NQ) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Welcome back. You were on question " + (S.step + 1) + " of " + NQ + ". "));
    resume.appendChild(mk("Pick up where I left off", function () { tool.hidden = false; render(1); scrollTo(tool); }));
    resume.appendChild(doc.createTextNode("."));
  } else if (S.step >= NQ && complete()) {
    resume.hidden = false;
    resume.appendChild(doc.createTextNode("Your answers are saved. "));
    resume.appendChild(mk("See my best path", function () { showVerdict(false); }));
    resume.appendChild(doc.createTextNode("."));
  }
})();
