/* Zeal Publishers - the Authority Readiness Score (Job 7). Spec: strategy/TOOL_AUTHORITY_SCORE.md.
 * Rules: authority-score-engine.js (twin of portal/authority_score.py). Content: the #as-data island
 * (portal/authority_score_content.py). Flow: role (hero) -> 12 scored + 3 qualifying questions ->
 * phone gate (POST /inbound, form_type=authority_score) -> the reveal -> result and tier call to
 * action. The reveal animates the real numbers; nothing pretends to "analyse". A shared result page
 * (#as-shared) only draws its compass. */
(function () {
  "use strict";
  var doc = document, $ = function (id) { return doc.getElementById(id); };
  var RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var IO = "IntersectionObserver" in window;
  var NS = "http://www.w3.org/2000/svg";
  var START = -150, SWEEP = 300, SEG = 60, GAP = 7, RING_R = 100;

  /* ---------------- the compass (shared by every page state) ---------------- */
  function el(name, attrs, parent) {
    var n = doc.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function polar(a, r) { var t = (a - 90) * Math.PI / 180; return [120 + r * Math.cos(t), 120 + r * Math.sin(t)]; }
  function angleFor(total) { return START + SWEEP * total / 100; }

  function drawFrame(svg) {
    if (!svg || svg.getAttribute("data-drawn")) return;
    svg.setAttribute("data-drawn", "1");
    var ticks = svg.querySelector("[data-ticks]"), ring = svg.querySelector("[data-ring]");
    for (var v = 0; v <= 100; v += 5) {
      var major = v % 25 === 0, a = angleFor(v), p1 = polar(a, major ? 80 : 85), p2 = polar(a, 90);
      el("line", { x1: p1[0].toFixed(2), y1: p1[1].toFixed(2), x2: p2[0].toFixed(2), y2: p2[1].toFixed(2),
        "class": "as-compass__tick" + (major ? " as-compass__tick--major" : "") }, ticks);
      if (major) {
        var pl = polar(a, 69);
        var t = el("text", { x: pl[0].toFixed(2), y: (pl[1] + 3.5).toFixed(2), "text-anchor": "middle", "class": "as-compass__lbl" }, ticks);
        t.textContent = v;
      }
    }
    for (var i = 0; i < 5; i++) {
      var rot = (START + SEG * i + GAP / 2 - 90).toFixed(2);
      el("circle", { cx: 120, cy: 120, r: RING_R, pathLength: 360, "class": "as-compass__track",
        "stroke-dasharray": (SEG - GAP) + " 360", transform: "rotate(" + rot + " 120 120)" }, ring);
      el("circle", { cx: 120, cy: 120, r: RING_R, pathLength: 360, "class": "as-compass__seg", "data-seg": i,
        "stroke-dasharray": "0 360", opacity: 0, transform: "rotate(" + rot + " 120 120)" }, ring);
    }
  }
  function setSeg(svg, i, frac, weak) {
    var s = svg.querySelector('[data-seg="' + i + '"]');
    if (!s) return;
    s.setAttribute("opacity", frac > 0 ? 1 : 0);
    s.setAttribute("stroke-dasharray", (Math.max(0.01, (SEG - GAP) * frac)).toFixed(2) + " 360");
    s.classList.toggle("is-weak", !!weak);
  }
  function setNeedle(svg, deg) { var n = svg.querySelector("[data-needle]"); if (n) n.style.transform = "rotate(" + deg.toFixed(2) + "deg)"; }
  function setNum(svg, text) { var n = svg.querySelector("[data-num]"); if (n) n.textContent = text; }
  function fillCompass(svg, dims, keys, weakest, total) {
    keys.forEach(function (k, i) { setSeg(svg, i, dims[k] / 20, k === weakest); });
    setNeedle(svg, angleFor(total)); setNum(svg, String(total));
  }

  /* A shared result page: draw the compass in its final state and stop. */
  var sharedIsland = $("as-shared");
  if (sharedIsland) {
    var SH = JSON.parse(sharedIsland.textContent), svgS = $("as-res-compass");
    drawFrame(svgS);
    var shKeys = SH.config.dimensions.map(function (d) { return d.key; });
    fillCompass(svgS, SH.result.dims, shKeys, SH.result.weakest, SH.result.total);
    return;
  }

  var island = $("as-data");
  if (!island || !window.ZealAuthority) return;
  var D = JSON.parse(island.textContent), C = D.config, P = D.page;
  var E = window.ZealAuthority.create(C);
  var KEYS = E.dims, NQ = C.questions.length, NQ_ALL = NQ + C.qualify.length;
  var DIM_LABEL = {}; C.dimensions.forEach(function (d) { DIM_LABEL[d.key] = d.label; });
  var SCORED_INDEX = {}; var si = 0;
  C.roles.forEach(function (r, i) { if (!r.route) SCORED_INDEX[i] = si++; });

  /* ---------------- state (device-only; the tool works without storage) ---------------- */
  var KEY = "zeal_as_v1", LKEY = "zeal_as_lead";
  var S = { role: null, answers: [], qualify: {}, step: 0, gated: false };
  var lead = null;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode: fine */ } }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && typeof s.role === "number" && Array.isArray(s.answers)) S = s;
    } catch (e) { /* ignore */ }
    try { lead = JSON.parse(sessionStorage.getItem(LKEY) || "null"); } catch (e) { lead = null; }
  }
  function complete() { return S.answers.length === NQ && C.qualify.every(function (q) { return typeof S.qualify[q.id] === "number"; }); }

  /* ---------------- hero: the needle idles; the role picker starts the score ---------------- */
  var heroSvg = $("as-hero-compass");
  drawFrame(heroSvg);
  [0.85, 0.6, 0.75, 0.9, 0.55].forEach(function (f, i) { setSeg(heroSvg, i, f, false); });

  function startRole(idx) {
    var r = C.roles[idx];
    doc.querySelectorAll(".as-role").forEach(function (b) { b.classList.toggle("is-picked", +b.getAttribute("data-role") === idx); });
    if (r.route) {
      $("as-route-note").textContent = r.route_note || "";
      $("as-route-go").setAttribute("href", r.route);
      $("as-route").hidden = false; $("as-tool").hidden = true;
      return;
    }
    $("as-route").hidden = true;
    var fresh = S.role !== SCORED_INDEX[idx] || S.gated;
    if (fresh) S = { role: SCORED_INDEX[idx], answers: [], qualify: {}, step: 0, gated: false };
    save(); openTool();
  }
  doc.querySelectorAll(".as-role").forEach(function (b) {
    b.addEventListener("click", function () { startRole(+b.getAttribute("data-role")); });
  });

  /* ---------------- the questions ---------------- */
  var tool = $("as-tool"), stage = $("as-stage"), dots = $("as-dots"), marker = $("as-marker");
  for (var d = 0; d <= NQ_ALL; d++) dots.appendChild(doc.createElement("i"));

  function stepInfo(n) {
    if (n < NQ) { var q = C.questions[n]; return { q: q.q, opts: q.options, k: DIM_LABEL[q.dim], val: S.answers[n] }; }
    var qq = C.qualify[n - NQ];
    return { q: qq.q, opts: qq.options, k: n === NQ ? "Three quick ones so we can tailor your plan" : "A quick one", val: S.qualify[qq.id] };
  }
  function scrollTo(node) {
    var y = node.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, y), behavior: RM ? "auto" : "smooth" });
  }
  function openTool() {
    tool.hidden = false; $("as-gate").hidden = true; $("as-result").hidden = true;
    renderStep(0); scrollTo(tool);
  }
  function paintTrail() {
    var done = 1 + S.step, items = dots.children;
    for (var i = 0; i < items.length; i++) items[i].classList.toggle("is-done", i < done);
    marker.style.left = (100 * (S.step + 1) / NQ_ALL) + "%";
    var a = S.answers.slice(0, Math.min(S.step, NQ)), avg = a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 1.5;
    marker.querySelector("svg").style.transform = "rotate(" + (-70 + 140 * avg / 3).toFixed(1) + "deg)";
    $("as-count").textContent = "Question " + (S.step + 1) + " of " + NQ_ALL;
  }
  function renderStep(dir) {
    var info = stepInfo(S.step), old = stage.querySelector(".as-card:not(.is-leave):not(.is-leave-back)");
    if (old) {
      if (RM) old.remove();
      else { old.classList.add(dir < 0 ? "is-leave-back" : "is-leave"); setTimeout(function () { old.remove(); }, 300); }
    }
    var card = doc.createElement("div"); card.className = "as-card";
    var qid = "as-q-" + S.step;
    card.innerHTML = '<p class="as-card__k"></p><h2 class="as-card__q" tabindex="-1" id="' + qid + '"></h2>' +
      '<div class="as-opts" role="radiogroup" aria-labelledby="' + qid + '"></div>';
    card.querySelector(".as-card__k").textContent = info.k;
    card.querySelector(".as-card__q").textContent = info.q;
    var box = card.querySelector(".as-opts");
    info.opts.forEach(function (t, i) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "as-opt"; b.setAttribute("role", "radio");
      var on = info.val === i;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = (on || (info.val == null && i === 0)) ? 0 : -1;
      b.innerHTML = '<span class="as-opt__key" aria-hidden="true">' + (i + 1) + "</span><span></span>";
      b.lastChild.textContent = t;
      b.addEventListener("click", function () { choose(i); });
      box.appendChild(b);
    });
    if (!RM && dir !== 0) card.classList.add(dir < 0 ? "is-enter-back" : "is-enter");
    stage.appendChild(card);
    $("as-back").disabled = false;
    paintTrail();
    if (dir !== 0 || doc.activeElement === doc.body) card.querySelector(".as-card__q").focus({ preventScroll: true });
  }
  var busy = false;
  function choose(i) {
    if (busy) return;
    if (S.step < NQ) S.answers[S.step] = i;
    else S.qualify[C.qualify[S.step - NQ].id] = i;
    save();
    var card = stage.querySelector(".as-card:not(.is-leave):not(.is-leave-back)");
    if (card) {
      card.querySelectorAll(".as-opt").forEach(function (b, k) {
        b.setAttribute("aria-checked", k === i ? "true" : "false"); b.tabIndex = k === i ? 0 : -1;
        if (k === i && !RM) b.classList.add("is-pressed");
      });
    }
    busy = true;
    setTimeout(function () { busy = false; advance(); }, RM ? 0 : 260);
  }
  function advance() {
    if (S.step < NQ_ALL - 1) { S.step++; save(); renderStep(1); }
    else { S.step = NQ_ALL; save(); showGate(); }
  }
  function back() {
    if (S.step === 0) { scrollTo($("as-start")); var p = doc.querySelector(".as-role.is-picked") || doc.querySelector(".as-role"); if (p) p.focus({ preventScroll: true }); return; }
    S.step--; save(); renderStep(-1);
  }
  $("as-back").addEventListener("click", back);

  doc.addEventListener("keydown", function (ev) {
    if (tool.hidden || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var tag = (ev.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    var r = tool.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    var n = parseInt(ev.key, 10), info = stepInfo(S.step);
    if (n >= 1 && n <= info.opts.length) { ev.preventDefault(); choose(n - 1); return; }
    if (ev.key === "Backspace") { ev.preventDefault(); back(); return; }
    var opts = Array.prototype.slice.call(stage.querySelectorAll(".as-card:not(.is-leave):not(.is-leave-back) .as-opt"));
    var at = opts.indexOf(doc.activeElement);
    if (at >= 0 && /^(ArrowDown|ArrowRight|ArrowUp|ArrowLeft)$/.test(ev.key)) {
      ev.preventDefault();
      var to = (at + (/Down|Right/.test(ev.key) ? 1 : -1) + opts.length) % opts.length;
      opts.forEach(function (b, k) { b.tabIndex = k === to ? 0 : -1; }); opts[to].focus();
    }
  });

  /* ---------------- the gate ---------------- */
  var gate = $("as-gate"), gateSvg = $("as-gate-compass");
  drawFrame(gateSvg);
  [0.7, 0.45, 0.8, 0.6, 0.9].forEach(function (f, i) { setSeg(gateSvg, i, f, false); });
  function showGate() {
    tool.hidden = true; gate.hidden = false; gate.classList.remove("is-clearing");
    scrollTo(gate); $("as-gate-title").focus({ preventScroll: true });
  }
  $("as-gate-back").addEventListener("click", function () { gate.hidden = true; tool.hidden = false; S.step = NQ_ALL - 1; save(); renderStep(-1); scrollTo(tool); });

  function attribution(payload) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (payload[k] == null) payload[k] = f[k]; }
    return payload;
  }
  function qText(id) { var q = C.qualify.filter(function (x) { return x.id === id; })[0]; return q && typeof S.qualify[id] === "number" ? q.options[S.qualify[id]] : "n/a"; }
  function summary(R) {
    var ab = { proof: "P", audience: "A", stage: "S", revenue: "R", content: "C" };
    return ["Authority " + R.total + "/100 " + R.tier_name, R.archetype_name, R.role_label,
      KEYS.map(function (k) { return (ab[k] || k) + R.dims[k]; }).join(" "),
      "rev " + qText("revenue_band"), "out " + qText("timeline"), "inv " + qText("investment"),
      P.result_base + E.encode(S.role, S.answers)].join(" | ");
  }

  var form = $("as-form"), errEl = $("as-err"), goBtn = $("as-go");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("as-name").value.trim(), email = $("as-email").value.trim();
    var digits = $("as-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    if (!name) { errEl.textContent = "Please add your name."; $("as-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("as-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("as-email").focus(); return; }
    if (!complete()) { errEl.textContent = "A few answers are missing. Tap “Change an answer” to finish them."; return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    var R = E.result(S.role, S.answers), hot = E.isHot(R.total, S.qualify), phone = $("as-cc").value + digits;
    var payload = attribution({ name: name, phone: phone, email: email, page: "authority-score",
      form_type: "authority_score", magnet: "Authority Readiness Score", segment: "E",
      message: (hot ? "HOT: " : "") + summary(R) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); return; }
        lead = { name: name, email: email, cc: $("as-cc").value, digits: digits, phone: phone };
        try { sessionStorage.setItem(LKEY, JSON.stringify(lead)); } catch (e) { /* ignore */ }
        S.gated = true; save();
        gate.classList.add("is-clearing");
        setTimeout(function () { reveal(true); }, RM ? 0 : 800);
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  /* ---------------- the result ---------------- */
  var resSvg = $("as-res-compass"), timers = [], raf = 0, R = null;
  drawFrame(resSvg);

  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function countUp(node, to, ms) {
    if (RM || ms <= 0) { node.textContent = to; return; }
    var t0 = performance.now();
    (function tick(t) {
      var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      node.textContent = Math.round(to * e);
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function spring(from, to, onFrame, onDone) {
    var x = from, v = 0, k = 140, c = 13, last = performance.now();
    (function step(t) {
      var dt = Math.min(0.032, (t - last) / 1000); last = t;
      var a = -k * (x - to) - c * v; v += a * dt; x += v * dt;
      onFrame(x);
      if (Math.abs(v) < 0.4 && Math.abs(x - to) < 0.15) { onFrame(to); if (onDone) onDone(); return; }
      raf = requestAnimationFrame(step);
    })(last);
  }

  function buildResult() {
    R = E.result(S.role, S.answers);
    $("as-res-role").textContent = R.role_label + " · Authority Readiness Score";
    $("as-res-sr").textContent = "Your score: " + R.total + " out of 100. " + R.tier_name + ". Your archetype: " + R.archetype_name + ".";
    $("as-tier-name").textContent = R.tier_name;
    $("as-tier-line").textContent = R.tier_line;
    $("as-arch-name").textContent = R.archetype_name;
    $("as-arch-line").textContent = R.archetype_line;

    var legend = $("as-legend"); legend.innerHTML = "";
    KEYS.forEach(function (k) { var li = doc.createElement("li"); li.innerHTML = "<b>0</b><span></span>"; li.lastChild.textContent = DIM_LABEL[k]; legend.appendChild(li); });

    var bars = $("as-bars"); bars.innerHTML = "";
    C.dimensions.forEach(function (dm) {
      var k = dm.key, li = doc.createElement("li");
      li.className = "as-bar" + (k === R.weakest ? " is-weak" : "");
      li.innerHTML = '<div class="as-bar__head"><span><span class="as-bar__label"></span></span><span class="as-bar__num">' + R.dims[k] + '<small>/20</small></span></div>' +
        '<span class="as-bar__track" aria-hidden="true"><span class="as-bar__fill" style="--w:' + (R.dims[k] * 5) + '%"></span></span><p class="as-bar__read"></p>';
      li.querySelector(".as-bar__label").textContent = dm.label;
      if (k === R.weakest) { var tag = doc.createElement("span"); tag.className = "as-bar__tag"; tag.textContent = "Your quick win"; li.querySelector(".as-bar__head > span").appendChild(tag); }
      li.querySelector(".as-bar__read").textContent = R.reads[k];
      bars.appendChild(li);
    });

    var steps = $("as-steps"); steps.innerHTML = "";
    var heads = ["First", "Your quick win", "The book"];
    R.steps.forEach(function (t, i) { var li = doc.createElement("li"); li.innerHTML = "<small></small><span></span>"; li.firstChild.textContent = heads[i]; li.lastChild.textContent = t; steps.appendChild(li); });

    buildCta(); buildShare();
  }

  function buildCta() {
    var call = $("as-callnow"), book = $("as-book"), plan = $("as-planner"), box = call.parentNode;
    var copy = {
      ready: ["You’re ready", "Let’s talk timing.", "Your proof and plan are in place. A 15-minute call is enough to set a timeline and see what the book would take."],
      plan: ["Next step", "Turn your plan into a book.", "A free 15-minute call: we’ll look at your quick win and how the book can work on it while it’s being written."],
      base: ["Next step", "Talk it through, free.", "A book can still be part of your plan. A short call helps you decide what to build first. No obligation."]
    }[R.tier];
    $("as-cta-k").textContent = copy[0]; $("as-cta-h").textContent = copy[1]; $("as-cta-p").textContent = copy[2];
    book.querySelector("span").textContent = R.tier === "base" ? "Talk it through (free call)" : "Book a 15-minute call";
    call.querySelector("span").textContent = R.tier === "ready" ? "Call me in the next 5 minutes" : "Rather we call you now?";
    var order = R.tier === "ready" ? [call, book] : (R.tier === "plan" ? [book, call] : [book, plan]);
    [call, book, plan].forEach(function (b) { b.hidden = order.indexOf(b) < 0; b.classList.remove("z-btn--cream"); });
    order.forEach(function (b, i) { box.appendChild(b); if (i > 0) b.classList.add("z-btn--cream"); });
    if (!lead) call.hidden = true;   // reloaded without the session's contact details: the booking link still works
  }

  $("as-book").addEventListener("click", function () {
    try {
      sessionStorage.setItem("zeal_prefill", JSON.stringify({
        name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "Authority Readiness Score: " + R.total + "/100 (" + R.tier_name + "), " + R.archetype_name +
               ". Quick win: " + DIM_LABEL[R.weakest].toLowerCase() + "."
      }));
    } catch (e) { /* storage blocked: the booking still works without the prefill */ }
  });
  var callBtn = $("as-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var payload = attribution({ name: lead.name, phone: lead.phone, email: lead.email, page: "authority-score",
      form_type: "call_now", magnet: "Authority Readiness Score", segment: "E", message: "CALL ME NOW | " + summary(R) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var done = $("as-callnow-done");
        if (!d || !d.ok) { done.hidden = false; done.textContent = (d && d.error) || "That didn’t go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = P.callback_confirmation.replace("{phone}", lead.cc + " " + lead.digits);
        done.hidden = false; callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { var done = $("as-callnow-done"); done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });

  /* ---------------- share: link, LinkedIn, images ---------------- */
  function shareUrl() { return location.origin + P.result_base + E.encode(S.role, S.answers); }
  function shareText() { return "I scored " + R.total + "/100 on the Authority Readiness Score: " + R.archetype_name + ". Should you write a book yet? " + shareUrl(); }
  function say(t) { $("as-share-done").textContent = t; }
  function buildShare() {
    $("as-linkedin").href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(shareUrl());
    if (navigator.share) $("as-copy").querySelector("span").textContent = "Share my result";
  }
  $("as-copy").addEventListener("click", function () {
    if (navigator.share) { navigator.share({ title: "Authority Readiness Score", text: shareText(), url: shareUrl() }).catch(function () {}); return; }
    var t = shareText();
    var fallback = function () {
      var ta = doc.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      doc.body.appendChild(ta); ta.select();
      try { doc.execCommand("copy"); say("Copied. Paste it anywhere."); } catch (e) { say(t); }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { say("Copied. Paste it anywhere."); }, fallback);
    else fallback();
  });

  function wrap(ctx, text, x, y, maxW, lh) {
    var words = text.split(" "), line = "", lines = [];
    words.forEach(function (w) { var test = line ? line + " " + w : w; if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; });
    if (line) lines.push(line);
    lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * lh); });
    return y + lines.length * lh;
  }
  function canvasCompass(ctx, cx, cy, rad) {
    var k = rad / 120;
    function arc(a0, a1, r, w, color) {
      ctx.beginPath(); ctx.lineWidth = w * k; ctx.lineCap = "round"; ctx.strokeStyle = color;
      ctx.arc(cx, cy, r * k, (a0 - 90) * Math.PI / 180, (a1 - 90) * Math.PI / 180); ctx.stroke();
    }
    var g = ctx.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad);
    g.addColorStop(0, "#F8C35A"); g.addColorStop(.5, "#C98410"); g.addColorStop(1, "#F3B141");
    ctx.beginPath(); ctx.fillStyle = g; ctx.arc(cx, cy, 117 * k, 0, Math.PI * 2); ctx.fill();
    var f = ctx.createRadialGradient(cx - 18 * k, cy - 30 * k, 4 * k, cx, cy, 120 * k);
    f.addColorStop(0, "#0E6A49"); f.addColorStop(.6, "#064530"); f.addColorStop(1, "#032619");
    ctx.beginPath(); ctx.fillStyle = f; ctx.arc(cx, cy, 112 * k, 0, Math.PI * 2); ctx.fill();
    KEYS.forEach(function (key, i) {
      var a0 = START + SEG * i + GAP / 2, len = SEG - GAP;
      arc(a0, a0 + len, RING_R, 10, "rgba(250,249,245,.14)");
      var fr = R.dims[key] / 20;
      if (fr > 0) arc(a0, a0 + Math.max(.5, len * fr), RING_R, 10, key === R.weakest ? "#F8C35A" : "#EF9A10");
    });
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(angleFor(R.total) * Math.PI / 180);
    ctx.beginPath(); ctx.fillStyle = "#EF9A10"; ctx.moveTo(0, -70 * k); ctx.lineTo(9 * k, 0); ctx.lineTo(-9 * k, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.fillStyle = "#C9D6CD"; ctx.moveTo(-9 * k, 0); ctx.lineTo(9 * k, 0); ctx.lineTo(0, 56 * k); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.fillStyle = "#FAF9F5"; ctx.arc(cx, cy, 9 * k, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.fillStyle = "#EF9A10"; ctx.arc(cx, cy, 4 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#FAF9F5"; ctx.font = "600 " + Math.round(30 * k) + "px Lora, Georgia, serif"; ctx.textAlign = "center";
    ctx.fillText(String(R.total), cx, cy + 89 * k); ctx.textAlign = "left";
  }
  function drawCard(w, h) {
    var c = doc.createElement("canvas"); c.width = w; c.height = h;
    var ctx = c.getContext("2d"), tall = h > w, pad = tall ? 90 : 70;
    ctx.fillStyle = "#FAF9F5"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#064530"; ctx.fillRect(0, 0, w, tall ? 1000 : h); if (!tall) { ctx.fillStyle = "#FAF9F5"; ctx.fillRect(600, 0, w - 600, h); }
    var cx = tall ? w / 2 : 300, cy = tall ? 520 : h / 2, rad = tall ? 340 : 215;
    canvasCompass(ctx, cx, cy, rad);
    var x = tall ? pad : 660, y = tall ? 1110 : 120, maxW = tall ? w - pad * 2 : w - 700;
    ctx.fillStyle = "#8C5300"; ctx.font = "700 " + (tall ? 30 : 22) + "px Hind, system-ui, sans-serif";
    ctx.fillText("AUTHORITY READINESS SCORE", x, y);
    ctx.fillStyle = "#064530"; ctx.font = "600 " + (tall ? 120 : 88) + "px Lora, Georgia, serif";
    y += tall ? 140 : 100; ctx.fillText(R.total + "/100", x, y);
    ctx.font = "500 " + (tall ? 72 : 46) + "px Lora, Georgia, serif"; y += tall ? 100 : 66;
    y = wrap(ctx, R.archetype_name, x, y, maxW, tall ? 84 : 54);
    ctx.fillStyle = "#EF9A10"; var tw = ctx.measureText(R.tier_name).width;
    ctx.font = "700 " + (tall ? 30 : 22) + "px Hind, system-ui, sans-serif"; tw = ctx.measureText(R.tier_name.toUpperCase()).width;
    ctx.fillRect(x, y - (tall ? 6 : 4), tw + (tall ? 48 : 36), tall ? 56 : 42);
    ctx.fillStyle = "#021D13"; ctx.fillText(R.tier_name.toUpperCase(), x + (tall ? 24 : 18), y + (tall ? 32 : 25));
    y += tall ? 110 : 80;
    ctx.fillStyle = "#282828"; ctx.font = "400 " + (tall ? 36 : 24) + "px Hind, system-ui, sans-serif";
    y = wrap(ctx, R.archetype_line, x, y, maxW, tall ? 50 : 34);
    ctx.fillStyle = "#5F5A52"; ctx.font = "600 " + (tall ? 30 : 20) + "px Hind, system-ui, sans-serif";
    ctx.fillText(P.host + "/authority-score", x, h - (tall ? 90 : 50));
    return c;
  }
  function saveImage(w, h, name) {
    var go = function () {
      var c = drawCard(w, h);
      c.toBlob(function (b) {
        if (!b) { say("Your browser couldn’t make the image."); return; }
        var a = doc.createElement("a"); a.href = URL.createObjectURL(b); a.download = name;
        doc.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        say("Image saved.");
      }, "image/png");
    };
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(go); else go();
  }
  $("as-card").addEventListener("click", function () { saveImage(1200, 627, "authority-score-linkedin.png"); });
  $("as-story").addEventListener("click", function () { saveImage(1080, 1920, "authority-score-story.png"); });

  /* ---------------- the reveal: real numbers, in order ---------------- */
  function finalState() {
    timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf);
    fillCompass(resSvg, R.dims, KEYS, R.weakest, R.total);
    var lis = $("as-legend").children;
    KEYS.forEach(function (k, i) { lis[i].classList.add("is-on"); lis[i].firstChild.textContent = R.dims[k]; });
    $("as-res-total").textContent = R.total;
    $("as-arch").classList.add("is-flipped"); $("as-ribbon").classList.add("is-in");
    $("as-skip").hidden = true;
  }
  function watchBars() {
    var items = Array.prototype.slice.call($("as-bars").children);
    if (RM || !IO) { items.forEach(function (b) { b.classList.add("is-in"); }); return; }
    var bio = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("is-in"); bio.unobserve(x.target); } });
    }, { threshold: 0.4 });
    items.forEach(function (b) { bio.observe(b); });
  }
  function reveal(animate) {
    buildResult();
    gate.hidden = true; tool.hidden = true; $("as-result").hidden = false;
    scrollTo($("as-result")); $("as-res-title").focus({ preventScroll: true });
    watchBars();
    if (!animate || RM) { finalState(); return; }
    $("as-skip").hidden = false;
    setNeedle(resSvg, START); setNum(resSvg, "");
    var lis = $("as-legend").children;
    KEYS.forEach(function (k, i) {
      later(function () {
        setSeg(resSvg, i, R.dims[k] / 20, k === R.weakest);
        lis[i].classList.add("is-on"); countUp(lis[i].firstChild, R.dims[k], 340);
      }, 250 + i * 340);
    });
    var tNeedle = 250 + KEYS.length * 340 + 150;
    later(function () {
      var target = angleFor(R.total), num = resSvg.querySelector("[data-num]");
      countUp(num, R.total, 900); countUp($("as-res-total"), R.total, 900);
      spring(START, target, function (a) { setNeedle(resSvg, a); });
    }, tNeedle);
    later(function () { $("as-arch").classList.add("is-flipped"); }, tNeedle + 900);
    later(function () { $("as-ribbon").classList.add("is-in"); }, tNeedle + 1150);
    later(function () { $("as-skip").hidden = true; }, tNeedle + 1500);
  }
  $("as-skip").addEventListener("click", finalState);
  $("as-retake").addEventListener("click", function () {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    S = { role: null, answers: [], qualify: {}, step: 0, gated: false };
    $("as-result").hidden = true; tool.hidden = true; gate.hidden = true; $("as-resume").hidden = true;
    doc.querySelectorAll(".as-role").forEach(function (b) { b.classList.remove("is-picked"); });
    var f = form.querySelector("#as-go"); f.disabled = false; f.removeAttribute("aria-busy");
    scrollTo($("as-start"));
  });

  /* ---------------- coming back ---------------- */
  load();
  var resume = $("as-resume");
  if (S.role != null) {
    var roleIdx = Object.keys(SCORED_INDEX).filter(function (k) { return SCORED_INDEX[k] === S.role; })[0];
    var btn = doc.querySelector('.as-role[data-role="' + roleIdx + '"]'); if (btn) btn.classList.add("is-picked");
    resume.hidden = false; resume.innerHTML = "";
    var mk = function (label, fn) { var b = doc.createElement("button"); b.type = "button"; b.className = "as-linkbtn"; b.textContent = label; b.addEventListener("click", fn); return b; };
    var startOver = mk("start again", function () { $("as-retake").click(); });
    if (S.gated && complete()) {
      resume.appendChild(doc.createTextNode("Your last result is saved on this device. "));
      resume.appendChild(mk("See it", function () { reveal(false); }));
      resume.appendChild(doc.createTextNode(" or ")); resume.appendChild(startOver); resume.appendChild(doc.createTextNode("."));
    } else if (S.step >= NQ_ALL && complete()) {
      resume.appendChild(doc.createTextNode("Welcome back. All 15 answers are saved. "));
      resume.appendChild(mk("Show my score", function () { tool.hidden = true; showGate(); }));
      resume.appendChild(doc.createTextNode(" or ")); resume.appendChild(startOver); resume.appendChild(doc.createTextNode("."));
    } else {
      resume.appendChild(doc.createTextNode("Welcome back. You were on question " + (S.step + 1) + " of " + NQ_ALL + ". "));
      resume.appendChild(mk("Pick up where I left off", function () { tool.hidden = false; renderStep(1); scrollTo(tool); }));
      resume.appendChild(doc.createTextNode(" or ")); resume.appendChild(startOver); resume.appendChild(doc.createTextNode("."));
    }
  }
})();
