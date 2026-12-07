/* Zeal Publishers - Ghostwriting Cost & Payback Planner (Job 3; per-page price since Job 34, 2026-11-18).
 * Vanilla, no libraries. Numbers come from portal/ghostwriting_pricing.py via the #gw-data JSON island; the price
 * itself is gw-engine.js (window.ZealGW), the twin of ghostwriting_pricing.estimate(): $7 a page + research +
 * interviews + revision rounds, times the pages, half-up to the nearest $10. The kind of book and the timeline never
 * move the price. The phone gate is a REVEAL: everything is computed here in the browser, and no step pretends to
 * "analyse". Motion is transform/opacity; reduced motion = final states. */
(function () {
  "use strict";
  var doc = document;
  var D = JSON.parse(doc.getElementById("gw-data").textContent);
  if (!window.ZealGW) return;
  var GW = window.ZealGW.create(D);
  var RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var IO = "IntersectionObserver" in window;
  function $(id) { return doc.getElementById(id); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  var TYPES = {};
  D.types.forEach(function (t) { TYPES[t.key] = t; });
  var PROFS = {};
  D.professions.forEach(function (p) { PROFS[p.key] = p; });
  var RESEARCH = D.research, INTERVIEWS = D.interviews, REVISIONS = D.revisions;   // the sliders move by index

  var T0 = TYPES[D.default_type];
  var S = { type: D.default_type, pages: T0.pages, sessions: 0, research: 1, revisions: 0,
            timeline: "standard", prof: D.professions[0].key, value: 0, clients: 3 };
  function sessionIndex(n) { var k = 0; INTERVIEWS.forEach(function (s, i) { if (s.sessions <= n) k = i; }); return k; }
  S.sessions = sessionIndex(T0.sessions);

  /* ---------------- the price (gw-engine.js, twin of ghostwriting_pricing.estimate) ---------------- */
  function estimate(st) {
    return GW.estimate(st.pages, RESEARCH[st.research].key, INTERVIEWS[st.sessions].sessions, REVISIONS[st.revisions].rounds);
  }

  /* ---------------- formatting ---------------- */
  function num(v) { return Math.round(v).toLocaleString("en-US"); }
  function money(v) { return "$" + num(v); }
  function add(c) { return "+" + GW.rateText(c); }
  function pagesText(n) { return num(n) + " pages"; }
  function sessionsText(i) { var s = INTERVIEWS[i]; return s.label + (s.sessions === 1 ? " session" : " sessions"); }
  function roundsText(i) { return REVISIONS[i].rounds + " rounds"; }

  /* ---------------- odometer: each digit is a rolling strip ---------------- */
  function Odo(el) { this.el = el; this.shape = ""; this.cols = []; el.setAttribute("aria-hidden", "true"); }
  Odo.prototype.set = function (str, instant) {
    var chars = str.split(""), self = this;
    var shape = chars.map(function (c) { return /\d/.test(c) ? "d" : c; }).join("");
    var fresh = shape !== this.shape;
    if (fresh) {
      this.el.textContent = ""; this.cols = [];
      chars.forEach(function (c) {
        if (/\d/.test(c)) {
          var col = doc.createElement("span"), strip = doc.createElement("span");
          col.className = "o-c"; strip.className = "o-s";
          for (var k = 0; k < 10; k++) { var i = doc.createElement("i"); i.textContent = k; strip.appendChild(i); }
          strip.style.setProperty("--d", instant ? c : 0);
          col.appendChild(strip); self.el.appendChild(col); self.cols.push(strip);
        } else {
          var x = doc.createElement("span"); x.className = "o-x"; x.textContent = c; self.el.appendChild(x);
        }
      });
      this.shape = shape;
      if (!instant) void this.el.offsetWidth;     // start new strips at 0, then roll
    }
    var digits = chars.filter(function (c) { return /\d/.test(c); }), n = this.cols.length;
    this.cols.forEach(function (s, k) {
      s.style.setProperty("--dl", ((n - 1 - k) * 45) + "ms");
      s.style.setProperty("--d", digits[k]);
    });
  };

  /* ---------------- sliders: amber fill, detents with a micro-bounce ---------------- */
  function frac(inp) { return (inp.value - inp.min) / ((inp.max - inp.min) || 1); }
  function paint(inp) { inp.style.setProperty("--p", (frac(inp) * 100).toFixed(2) + "%"); }
  function bump(el) {
    if (RM || !el) return;
    el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump");
  }
  function detent(rangeEl) {           // passing a preset boundary: a small tactile "click"
    if (RM) return;
    rangeEl.classList.remove("is-snap"); void rangeEl.offsetWidth; rangeEl.classList.add("is-snap");
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* not supported */ }
  }

  /* ---------------- the book: cover by type, thickness by length, pages fan ---------------- */
  var book = $("gw-book"), fanning = false;
  if (book) book.addEventListener("animationend", function (e) {
    if (e.target.classList && e.target.classList.contains("gw-book__leaf--2")) { book.classList.remove("is-fanning"); fanning = false; }
  });
  function updateBook(fan) {
    if (!book) return;
    var t = TYPES[S.type], f = Math.min(S.pages / 400, 2);
    book.setAttribute("data-cover", t.cover);
    $("gw-book-kicker").textContent = t.kicker.toUpperCase();
    book.style.setProperty("--thick", (0.3 + f * 0.75).toFixed(3));
    book.style.setProperty("--spine", (0.55 + f * 0.55).toFixed(3));
    book.style.setProperty("--shadow", (0.86 + f * 0.12).toFixed(3));
    $("gw-bookcap").textContent = pagesText(S.pages) + ", about " + num(S.pages * D.page_words) + " words";
    if (fan && !RM && !fanning) { fanning = true; book.classList.add("is-fanning"); }
  }

  /* ---------------- I. the cost: odometer, rate bar, margin notes, a length note ---------------- */
  var odoTotal = new Odo($("gw-total"));
  var inkEl = $("gw-bar-ink"), notesEl = $("gw-notes"), flagEl = $("gw-flag");
  var miniV = $("gw-mini-v"), liveEl = $("gw-live");
  var meterLive = RM || !IO, noteSig = {}, liveT = null, lastPrice = "", lastFlag = "";
  var DRIVERS = ["length", "research", "sessions", "revisions", "timeline"];
  var LABEL = { length: "Length", sessions: "Interviews", research: "Research", revisions: "Revisions", timeline: "Timeline" };
  DRIVERS.forEach(function (k) {
    var li = doc.createElement("li");
    li.className = "gw-note"; li.setAttribute("data-k", k);
    li.innerHTML = '<span class="gw-note__k"></span><span class="gw-note__t"></span><span class="gw-note__fx"></span>';
    li.querySelector(".gw-note__k").textContent = LABEL[k];
    notesEl.appendChild(li);
  });
  inkEl.style.setProperty("--l", 0); inkEl.style.setProperty("--w", 0);

  function noteFor(k, e) {
    if (k === "length") return ["Your price is the pages times your per-page rate.", "× " + num(S.pages)];
    if (k === "research") return [RESEARCH[S.research].note, add(RESEARCH[S.research].cents) + "/page"];
    if (k === "sessions") {
      var s = INTERVIEWS[S.sessions];
      return [sessionsText(S.sessions) + ". More interviews capture more of your voice and take more of the writer's time.", add(s.cents) + "/page"];
    }
    if (k === "revisions") return [REVISIONS[S.revisions].note, add(REVISIONS[S.revisions].cents) + "/page"];
    var tl = D.timelines.filter(function (l) { return l.key === S.timeline; })[0];
    return [tl.note, "no change"];
  }

  function flagFor() {
    var t = TYPES[S.type], name = t.short.toLowerCase();
    if (S.pages < t.min_pages) return "Shorter than a typical " + name + " (" + t.min_pages + "-" + t.max_pages + " pages). That's fine: the price simply follows your pages.";
    if (S.pages > t.max_pages) return "Longer than a typical " + name + " (" + t.min_pages + "-" + t.max_pages + " pages). That's fine: the price simply follows your pages.";
    return "";
  }

  function renderCost(changed, instant) {
    var t = TYPES[S.type], e = estimate(S);
    if (meterLive) {
      odoTotal.set(money(e.total), instant);
      var w = (e.rate_cents - D.min_rate * 100) / ((D.max_rate - D.min_rate) * 100);
      inkEl.style.setProperty("--l", 0);
      inkEl.style.setProperty("--w", Math.max(w, 0.018).toFixed(4));
    }
    $("gw-rate").textContent = e.rate;
    $("gw-rate-pages").textContent = num(S.pages);
    DRIVERS.forEach(function (k) {
      var n = noteFor(k, e), sig = n[0] + "|" + n[1];
      if (sig === noteSig[k]) return;
      var li = notesEl.querySelector('[data-k="' + k + '"]');
      li.querySelector(".gw-note__t").textContent = n[0];
      li.querySelector(".gw-note__fx").textContent = n[1];
      if (noteSig[k] !== undefined && !instant && !RM) {
        li.classList.remove("is-writing"); void li.offsetWidth; li.classList.add("is-writing");
      }
      noteSig[k] = sig;
    });
    var f = flagFor();
    flagEl.hidden = !f; flagEl.textContent = f;
    if (f && f !== lastFlag && !RM) { flagEl.classList.remove("is-new"); void flagEl.offsetWidth; flagEl.classList.add("is-new"); }
    lastFlag = f;
    if (e.text !== lastPrice) {
      miniV.textContent = e.text; if (lastPrice) bump(miniV);
      lastPrice = e.text;
      clearTimeout(liveT);
      liveT = setTimeout(function () {
        liveEl.textContent = "Your ghostwriting price: " + e.text + " for " + pagesText(S.pages) + ".";
      }, 650);
    }
    updateBook(changed === "type" || changed === "length");
    return e;
  }

  /* ---------------- wiring: book type + the controls ---------------- */
  var pIn = $("gw-pages"), sIn = $("gw-sessions"), rIn = $("gw-research"), vIn = $("gw-revisions");
  function setOut(id, txt) { var o = $(id); if (o && o.textContent !== txt) { o.textContent = txt; bump(o); } }
  function steps(inp) {
    var host = inp.closest(".gw-field").querySelector(".gw-steps");
    if (host) each(host.children, function (s, k) { s.classList.toggle("is-on", k === inp.value - inp.min); });
  }
  function configureType(t) {
    var lo = D.min_pages, hi = D.max_pages;
    S.pages = t.pages; pIn.value = S.pages;
    var pr = $("gw-pages-range");
    pr.style.setProperty("--b0", ((t.min_pages - lo) / (hi - lo)).toFixed(4));
    pr.style.setProperty("--bw", ((t.max_pages - t.min_pages) / (hi - lo)).toFixed(4));
    $("gw-pages-typ").textContent = t.min_pages + "-" + t.max_pages;
    S.sessions = sessionIndex(t.sessions); sIn.value = S.sessions;
    syncOutputs();
  }
  function syncOutputs() {
    setOut("gw-pages-out", pagesText(S.pages)); pIn.setAttribute("aria-valuetext", pagesText(S.pages));
    $("gw-pages-words").textContent = pagesText(S.pages) + " is about " + num(S.pages * D.page_words) + " words";
    var st = sessionsText(S.sessions);
    setOut("gw-sessions-out", st); sIn.setAttribute("aria-valuetext", st);
    var rl = RESEARCH[S.research].label;
    setOut("gw-research-out", rl); rIn.setAttribute("aria-valuetext", rl);
    var rv = roundsText(S.revisions);
    setOut("gw-revisions-out", rv); vIn.setAttribute("aria-valuetext", rv);
    [pIn, sIn, rIn, vIn, $("gw-clients")].forEach(paint);
    steps(rIn); steps(vIn); steps(sIn);
  }

  each(doc.querySelectorAll('input[name="gw-type"]'), function (r) {
    r.addEventListener("change", function () {
      if (!r.checked) return;
      S.type = r.value; configureType(TYPES[S.type]); renderCost("type");
    });
  });
  pIn.addEventListener("input", function () {
    var prev = S.pages, t = TYPES[S.type];
    S.pages = +pIn.value; syncOutputs();
    if (S.pages !== prev && (S.pages === t.min_pages || S.pages === t.max_pages)) detent($("gw-pages-range"));
    renderCost("length");
  });
  sIn.addEventListener("input", function () { S.sessions = +sIn.value; syncOutputs(); detent(sIn.parentNode); renderCost("sessions"); });
  rIn.addEventListener("input", function () { S.research = +rIn.value; syncOutputs(); detent(rIn.parentNode); renderCost("research"); });
  vIn.addEventListener("input", function () { S.revisions = +vIn.value; syncOutputs(); detent(vIn.parentNode); renderCost("revisions"); });
  each(doc.querySelectorAll('input[name="gw-timeline"]'), function (r) {
    r.addEventListener("change", function () { if (r.checked) { S.timeline = r.value; renderCost("timeline"); } });
  });

  /* ---------------- II. payback inputs (the visitor's own numbers) ---------------- */
  var valIn = $("gw-value"), cIn = $("gw-clients");
  function payPeek() {
    $("gw-paypeek").textContent = S.value > 0
      ? "Your payback timeline is sealed into your estimate below."
      : "Add what one client is worth to see your payback, or leave it blank.";
  }
  each(doc.querySelectorAll('input[name="gw-prof"]'), function (r) {
    r.addEventListener("change", function () {
      if (!r.checked) return;
      S.prof = r.value; var p = PROFS[S.prof];
      $("gw-value-label").textContent = p.value_label;
      var note = $("gw-profnote"); note.hidden = !p.note; note.textContent = p.note || "";
    });
  });
  valIn.addEventListener("input", function () { S.value = +(valIn.value.replace(/\D/g, "")) || 0; payPeek(); });
  valIn.addEventListener("blur", function () { if (S.value) valIn.value = num(S.value); });
  cIn.addEventListener("input", function () {
    S.clients = +cIn.value; paint(cIn);
    setOut("gw-clients-out", S.clients + " a year"); cIn.setAttribute("aria-valuetext", S.clients + " a year");
  });

  /* ---------------- presets from the URL: ?type=memoir&pages=240&sessions=12 (older links send words=60000,
     which becomes pages at 250 words a page). Unknown types and out-of-range numbers are ignored. ------ */
  var preset = {};
  try {
    var pq = new URLSearchParams(location.search);
    preset = { type: pq.get("type"), pages: +pq.get("pages") || Math.round((+pq.get("words") || 0) / D.page_words), sessions: +pq.get("sessions") };
  } catch (err) { /* very old browser: no presets */ }
  var presetOk = !!(preset.type && TYPES[preset.type]);
  if (presetOk) {
    S.type = preset.type;
    each(doc.querySelectorAll('input[name="gw-type"]'), function (r) { r.checked = r.value === S.type; });
  }

  /* ---------------- first paint: the meter rolls in when it is first seen ---------------- */
  configureType(TYPES[S.type]);
  if (presetOk) {
    if (preset.pages >= D.min_pages && preset.pages <= D.max_pages) { S.pages = Math.round(preset.pages / D.page_step) * D.page_step; pIn.value = S.pages; }
    if (preset.sessions >= 1) { S.sessions = sessionIndex(preset.sessions); sIn.value = S.sessions; }
    syncOutputs();
    var pr = doc.querySelector('input[name="gw-prof"][value="' + S.type + '"]');   // a memoir preset: the memoir payback wording too
    if (pr) { pr.checked = true; pr.dispatchEvent(new Event("change")); }
  }
  renderCost(null, true);
  payPeek();
  if (!meterLive) {
    var mio = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      mio.disconnect(); meterLive = true; renderCost(null, false);
    }, { threshold: 0.5 });
    mio.observe(doc.querySelector(".gw-meter"));
  } else { renderCost(null, true); }

  /* ---------------- shared summary (CRM note, contact prefill): <= 220 characters, keys only ---------------- */
  function payback(e) {
    if (!(S.value > 0)) return null;
    var n = Math.max(1, Math.ceil(e.total / S.value));
    return { n: n, months: S.clients > 0 ? Math.round(n / S.clients * 12) : null };
  }
  // e.g. "GW Planner | Founder story 200p | 8 interviews | research standard | 4 rounds | standard | est $2,600 @ $13/p |
  //       Coach | client value n/a | 3/yr | payback n/a" (portal/hq_parse.py reads it, and the older "~40,000w" form)
  function summary(e) {
    var t = TYPES[S.type], pb = payback(e);
    return ["GW Planner", t.short + " " + S.pages + "p", INTERVIEWS[S.sessions].label + " interviews", "research " + RESEARCH[S.research].key,
            REVISIONS[S.revisions].rounds + " rounds", S.timeline, "est " + money(e.total) + " @ " + e.rate + "/p", PROFS[S.prof].label,
            "client value " + (S.value ? "$" + num(S.value) : "n/a"), S.clients + "/yr",
            "payback " + (pb ? PROFS[S.prof].unit + " " + pb.n : "n/a")].join(" | ").slice(0, 220);
  }
  function attribution(payload) {
    if (window.ZealAttr && ZealAttr.fields) {
      var f = ZealAttr.fields();
      for (var k in f) if (payload[k] == null) payload[k] = f[k];
    }
    return payload;
  }
  var lead = null;            // name/phone/email once the gate is passed

  /* ---------------- III. the gate ---------------- */
  var gate = $("unseal"), form = $("gw-form"), errEl = $("gw-err"), goBtn = $("gw-go");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("gw-name").value.trim(), email = $("gw-email").value.trim();
    var digits = $("gw-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    if (!name) { errEl.textContent = "Please add your name."; $("gw-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("gw-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("gw-email").focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    var e = estimate(S), phone = $("gw-cc").value + digits;
    var payload = attribution({ name: name, phone: phone, email: email, page: "ghostwriter-cost-calculator",
      form_type: "ghostwriting_planner", magnet: "Ghostwriting Cost & Payback Planner", segment: "E", message: summary(e) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); return; }
        lead = { name: name, email: email, cc: $("gw-cc").value, digits: digits, phone: phone };
        unseal();
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  function unseal() {
    buildResult();
    var result = $("result");
    function open() {
      gate.classList.remove("is-cracking"); gate.classList.add("is-open");
      form.hidden = true;
      var note = doc.createElement("p"); note.className = "gw-unsealed";
      note.textContent = "Unsealed. Your estimate is just below, and a copy is with our team.";
      form.parentNode.appendChild(note);
      result.hidden = false;
      if (!RM) result.classList.add("is-unfolding");
      result.scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "start" });
      setTimeout(function () { $("res-title").focus({ preventScroll: true }); }, RM ? 0 : 600);
      watchChart();
    }
    if (RM) { open(); return; }
    var sealed = $("gw-sealed"), r = sealed.getBoundingClientRect();
    var inView = r.top >= 0 && r.bottom <= innerHeight;
    if (!inView) sealed.scrollIntoView({ behavior: "smooth", block: "center" });   // phones: the seal sits below the button
    setTimeout(function () {
      gate.classList.add("is-cracking");        // shudder, split, fall away
      setTimeout(open, 720);
    }, inView ? 0 : 420);
  }

  /* ---------------- the result sheet ---------------- */
  function buildResult() {
    var e = estimate(S), t = TYPES[S.type], pb = payback(e), p = PROFS[S.prof];
    $("gw-r-date").textContent = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    $("gw-r-for").textContent = "A " + t.short.toLowerCase() + " of " + pagesText(S.pages) + " (about " + num(S.pages * D.page_words) + " words), " +
      (S.timeline === "rush" ? "on a rush timeline." : "on a standard timeline.");
    $("gw-r-range").textContent = e.text;
    var rows = [["Base rate", "Every page", "$" + D.min_rate],
                ["Research", RESEARCH[S.research].label, add(RESEARCH[S.research].cents)],
                ["Interviews", INTERVIEWS[S.sessions].label + " recorded sessions", add(INTERVIEWS[S.sessions].cents)],
                ["Revisions", roundsText(S.revisions), add(REVISIONS[S.revisions].cents)],
                ["Your rate", "", e.rate + " a page"],
                ["Length", pagesText(S.pages), "× " + num(S.pages) + " = " + money(e.total)],
                ["Book type", t.label, "No change"],
                ["Timeline", S.timeline === "rush" ? "Rush" : "Standard", "No change"]];
    var tb = $("gw-r-drivers").querySelector("tbody"); tb.textContent = "";
    rows.forEach(function (r) {
      var tr = doc.createElement("tr");
      r.forEach(function (c) { var td = doc.createElement("td"); td.textContent = c; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    var f = flagFor(), fl = $("gw-r-flag"); fl.hidden = !f; fl.textContent = f;
    var head = $("gw-r-payhead"), note = $("gw-r-paynote"), chart = $("gw-chart"), box = chart.parentNode;
    var old = doc.querySelector(".gw-paynone"); if (old) old.remove();
    if (!pb) {
      head.textContent = ""; note.textContent = ""; box.hidden = true;
      var none = doc.createElement("p"); none.className = "gw-paynone";
      none.textContent = "No payback figures: you left the client value blank. Plenty of books, memoirs especially, are written for reasons a spreadsheet can't hold.";
      $("gw-r-pay").appendChild(none);
      return;
    }
    box.hidden = false;
    head.innerHTML = "";
    head.appendChild(doc.createTextNode("On your numbers, the book pays for itself at "));
    var b = doc.createElement("b"); b.textContent = p.unit + " " + pb.n; head.appendChild(b);
    head.appendChild(doc.createTextNode(pb.months !== null
      ? ", about " + pb.months + " month" + (pb.months === 1 ? "" : "s") + " in at " + S.clients + " a year." : "."));
    note.textContent = "Your own estimates: one " + p.unit + " worth $" + num(S.value) + ", " + S.clients + " new a year, measured against your ghostwriting price (" +
      money(e.total) + "). A planning sketch, not a forecast or a promise.";
    drawChart(chart, e.total, S.value, pb.n, p.unit);
  }

  /* ---------------- the payback chart: line, tokens, the wax seal, the glow ---------------- */
  var SVGNS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, parent) {
    var n = doc.createElementNS(SVGNS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function short$(v) { return v >= 1000 ? "$" + (Math.round(v / 100) / 10).toString().replace(/\.0$/, "") + "k" : "$" + num(v); }
  function drawChart(svg, mid, value, n, unit) {
    svg.textContent = ""; svg.classList.remove("is-playing", "is-static");
    var VW = (doc.documentElement.clientWidth || 1024) < 600 ? 400 : 640;   // phones: a narrower drawing, so labels stay legible
    svg.setAttribute("viewBox", "0 0 " + VW + " 300");
    var L = VW < 640 ? 46 : 64, R = 24, T = 50, B = 40, W = VW - L - R, H = 300 - T - B;
    var K = Math.max(6, Math.min(n + 3, 42));
    var raw = Math.max(K * value, mid * 1.2), nice = [1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 250000, 500000];
    var stepV = nice.filter(function (s) { return raw / s <= 5; })[0] || Math.ceil(raw / 5);
    var vmax = Math.ceil(raw / stepV) * stepV, ticks = Math.round(vmax / stepV);
    var x = function (k) { return L + (k / K) * W; }, y = function (v) { return T + H - (v / vmax) * H; };
    var defs = el("defs", {}, svg);
    var g = el("linearGradient", { id: "gwcProfit", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
    el("stop", { offset: "0", "stop-color": "#EF9A10", "stop-opacity": ".55" }, g);
    el("stop", { offset: "1", "stop-color": "#EF9A10", "stop-opacity": ".06" }, g);
    var rg = el("radialGradient", { id: "gwcWax", cx: "38%", cy: "32%", r: "75%" }, defs);
    el("stop", { offset: "0", "stop-color": "#F8C35A" }, rg); el("stop", { offset: ".45", "stop-color": "#EF9A10" }, rg); el("stop", { offset: "1", "stop-color": "#B86F06" }, rg);
    for (var q = 1; q <= ticks; q++) {
      var gv = stepV * q;
      el("line", { class: "gwc-grid", x1: L, x2: L + W, y1: y(gv), y2: y(gv) }, svg);
      el("text", { class: "gwc-lab", x: L - 8, y: y(gv) + 4, "text-anchor": "end" }, svg).textContent = short$(gv);
    }
    el("line", { class: "gwc-axis", x1: L, x2: L + W, y1: T + H, y2: T + H }, svg);
    el("text", { class: "gwc-lab", x: L - 8, y: T + H + 4, "text-anchor": "end" }, svg).textContent = "$0";
    var every = K > 24 ? 6 : K > 12 ? 3 : 1;
    for (var k = 1; k <= K; k++) if (k % every === 0 || k === n) {
      el("text", { class: "gwc-lab", x: x(k), y: T + H + 18, "text-anchor": "middle" }, svg).textContent = k;
    }
    el("text", { class: "gwc-lab", x: L + W, y: T + H + 34, "text-anchor": "end" }, svg).textContent = unit.charAt(0).toUpperCase() + unit.slice(1) + "s won through the book (your estimate)";
    var kx = mid / value;                                   // where cumulative value crosses the estimate
    el("polygon", { class: "gwc-profit", points: [x(kx) + "," + y(mid), x(K) + "," + y(K * value), x(K) + "," + y(mid)].join(" "),
                    style: "--d:" + (0) + "ms" }, svg);
    el("line", { class: "gwc-inv", x1: L, x2: L + W, y1: y(mid), y2: y(mid) }, svg);
    el("text", { class: "gwc-invlab", x: L + 6, y: y(mid) - 8 }, svg).textContent = "Your ghostwriting price: $" + num(mid);
    var pts = []; for (var j = 0; j <= K; j++) pts.push((j ? "L" : "M") + x(j).toFixed(1) + " " + y(j * value).toFixed(1));
    el("path", { class: "gwc-line", d: pts.join(" "), pathLength: "1" }, svg);
    var step = Math.min(120, 1500 / K), t0 = 900, sealAt = t0 + n * step + 160;
    for (var c = 1; c <= K; c++) {
      var tok = el("g", { class: "gwc-tok" + (c >= n ? " is-profit" : ""), style: "--d:" + Math.round(t0 + c * step) + "ms" }, svg);
      var tx = x(c), ty = y(c * value), s = K > 24 ? 0.7 : 1;
      el("rect", { x: tx - 6 * s, y: ty - 17 * s, width: 12 * s, height: 15 * s, rx: 1.5 }, tok);
      el("rect", { x: tx - 6 * s, y: ty - 17 * s, width: 3 * s, height: 15 * s }, tok);
    }
    svg.querySelector(".gwc-profit").style.setProperty("--d", (sealAt + 380) + "ms");
    var sx = Math.min(Math.max(x(n), L + 44), L + W - 44), sy = Math.max(y(n * value) - 66, 44);
    el("line", { class: "gwc-axis", x1: x(n), x2: x(n), y1: y(n * value), y2: sy + 40, "stroke-dasharray": "2 3", opacity: ".5" }, svg);
    el("circle", { class: "gwc-ring", cx: sx, cy: sy, r: 40, style: "--d:" + (sealAt + 120) + "ms" }, svg);
    var seal = el("g", { class: "gwc-seal", style: "--d:" + sealAt + "ms" }, svg);
    var sealD = (doc.querySelector(".gw-wax__svg path") || {}).getAttribute ? doc.querySelector(".gw-wax__svg path").getAttribute("d") : "";
    el("path", { d: sealD, fill: "url(#gwcWax)", transform: "translate(" + (sx - 42) + " " + (sy - 42) + ") scale(.84)" }, seal);
    el("circle", { cx: sx, cy: sy, r: 29, fill: "none", stroke: "rgba(92,52,0,.45)", "stroke-width": "1.3" }, seal);
    el("circle", { cx: sx, cy: sy, r: 26.5, fill: "none", stroke: "rgba(255,236,190,.45)", "stroke-width": ".8" }, seal);
    el("text", { class: "gwc-seal__text gwc-seal__text--s", x: sx, y: sy - 8 }, seal).textContent = "PAYS BACK";
    el("text", { class: "gwc-seal__text gwc-seal__text--b", x: sx, y: sy + 12 }, seal).textContent = unit + " " + n;
    if (RM) svg.classList.add("is-static");
  }
  function watchChart() {
    var svg = $("gw-chart");
    if (RM || !IO) { svg.classList.add("is-static"); return; }
    var cio = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      cio.disconnect(); svg.classList.add("is-playing");
    }, { threshold: 0.4 });
    cio.observe(svg);
  }

  /* ---------------- after the result: book (prefilled), call me now, save ---------------- */
  $("gw-bookcall").addEventListener("click", function () {
    try {
      var e = estimate(S), t = TYPES[S.type], pb = payback(e);
      sessionStorage.setItem("zeal_prefill", JSON.stringify({
        name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "Ghostwriting estimate: " + t.short.toLowerCase() + ", " + pagesText(S.pages) + ", " + e.text +
               (pb ? ". Payback at " + PROFS[S.prof].unit + " " + pb.n + " on my numbers." : ".")
      }));
    } catch (err) { /* storage blocked: the call still works, just without the prefill */ }
  });
  var callBtn = $("gw-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var payload = attribution({ name: lead.name, phone: lead.phone, email: lead.email, page: "ghostwriter-cost-calculator",
      form_type: "call_now", magnet: "Ghostwriting Cost & Payback Planner", segment: "E", message: "CALL ME NOW | " + summary(estimate(S)) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var done = $("gw-callnow-done");
        if (!d || !d.ok) { done.hidden = false; done.textContent = (d && d.error) || "That didn't go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = D.callback_confirmation.replace("{phone}", lead.cc + " " + lead.digits);
        done.hidden = false; if (!RM) done.classList.add("is-in");
        callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { var done = $("gw-callnow-done"); done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });
  $("gw-save").addEventListener("click", function () { window.print(); });

  /* ---------------- the gate's seal presses down when first seen ---------------- */
  if (IO && !RM) {
    var gio = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      gio.disconnect(); gate.classList.add("is-sealing");
    }, { threshold: 0.35 });
    gio.observe($("gw-sealed"));
  }

  /* ---------------- phones: the mini summary follows the sliders ---------------- */
  var mini = $("gw-mini");
  if (IO && mini) {
    var zones = Array.prototype.slice.call(doc.querySelectorAll("[data-gw-zone]")), on = {};
    var zio = new IntersectionObserver(function (es) {
      es.forEach(function (x) { on[x.target.id] = x.isIntersecting; });
      var vis = (on.cost || on.payback) && !on.unseal && !on.result;
      mini.classList.toggle("is-on", !!vis); doc.body.classList.toggle("gw-mini-on", !!vis);
    }, { rootMargin: "-30% 0px -30% 0px" });
    zones.concat([gate, $("result")]).forEach(function (z) { zio.observe(z); });
  }
})();
