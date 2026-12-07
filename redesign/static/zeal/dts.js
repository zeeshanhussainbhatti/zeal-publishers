/* Draft to Shelf: the game UI (/draft-to-shelf). Vanilla JS, no libraries.
 * Rules and numbers: dts-engine.js + the #dts-data island (portal/game_draft_to_shelf.py).
 * This file only renders: the HUD (quill pot, calendar, ink wells), the stage where the
 * book builds, the page-turns, the ending seal, the recap deck, the share cards and the
 * optional "save my run" capture (POST /inbound, form_type game_draft_to_shelf).        */
(function () {
  "use strict";
  var doc = document, W = window;
  function $(id) { return doc.getElementById(id); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  var dataEl = $("dts-data");
  if (!dataEl || !W.DTSEngine) return;
  var G = JSON.parse(dataEl.textContent), E = W.DTSEngine.make(G), P = G.page || {};
  var RM = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var root = $("dts"), play = $("dts-play"), endEl = $("dts-end"), pageEl = $("dts-page"), pageIn = $("dts-page-in");
  var stage = $("dts-stage"), live = $("dts-live"), cap = $("dts-cap");
  var CH = G.chapters, S = null, step = null, busy = false, lead = null;
  var KIND = { email: "New email", review: "A review", person: "Someone you meet", mic: "An invitation", shop: "The bookshop", note: "A note" };

  /* ---------------- small helpers ---------------- */
  function num(n) { return Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function money(n) { return (n < 0 ? "−$" : "$") + num(n); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function quill() { var q = doc.querySelector(".dts-pot__quill svg"); return q ? q.outerHTML : ""; }
  function author() { return E.AUTH[S.author]; }
  function months(n) { return n + (n === 1 ? " month" : " months"); }
  function later(fn, ms) { return setTimeout(fn, RM ? 0 : ms); }
  function say(text) { live.textContent = ""; setTimeout(function () { live.textContent = text; }, 60); }
  function restartAnim(el, cls) { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }

  /* ---------------- the HUD: quill pot, calendar, three wells ---------------- */
  var M = { budget: $("dts-m-budget"), months: $("dts-m-months"), energy: $("dts-m-energy"), quality: $("dts-m-quality"), reach: $("dts-m-reach") };
  var COINS = doc.querySelectorAll(".dts-coin"), CAL = doc.querySelectorAll(".dts-cal__p"), lateEl = $("dts-cal-late");
  var shownV = {};

  function tween(el, from, to, fmt) {
    if (RM || from === to || from == null) { el.textContent = fmt(to); return; }
    var t0 = null, dur = 750;
    function f(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(f);
    }
    requestAnimationFrame(f);
  }
  function meter(el, now, max, text) {
    el.setAttribute("aria-valuemax", max); el.setAttribute("aria-valuenow", Math.max(0, Math.min(max, now)));
    el.setAttribute("aria-valuetext", text);
  }
  function qualityText() {
    if (S.reveal === "exact") return String(S.quality);
    if (S.reveal === "rough") return E.qualityWord(S.quality);
    return "?";
  }
  function hud(instant) {
    var a = author(), prev = shownV;
    // budget: coins in the pot + the number
    var frac = Math.max(0, S.budget) / a.budget, nc = S.budget <= 0 ? 0 : Math.max(1, Math.ceil(frac * 10 - 1e-6));
    each(COINS, function (c, k) { c.classList.toggle("is-on", k < nc); });
    tween($("dts-v-budget"), instant ? null : prev.budget, S.budget, money);
    meter(M.budget, S.budget, a.budget, money(S.budget) + " left of " + money(a.budget));
    // months: one calendar page tears off per month used
    var used = Math.min(12, G.start.months - S.months), was = prev.months == null ? 0 : Math.min(12, G.start.months - prev.months);
    each(CAL, function (p, k) {
      var u = k < used, on = p.classList.contains("is-used") || p.classList.contains("is-used-still");
      if (u && !on) { p.style.setProperty("--k", Math.max(0, k - was)); p.classList.add(instant || RM ? "is-used-still" : "is-used"); }
      if (!u) p.classList.remove("is-used", "is-used-still");
    });
    lateEl.hidden = S.months >= 0; lateEl.textContent = "+" + (-S.months);
    $("dts-v-months").textContent = S.months >= 0 ? S.months + " left" : -S.months + " late";
    meter(M.months, S.months, G.start.months, S.months >= 0 ? months(S.months) + " left of 12" : months(-S.months) + " late");
    // wells
    ["energy", "quality", "reach"].forEach(function (k) {
      var el = M[k], max = k === "energy" ? G.start.energy_max : 100;
      el.style.setProperty("--lv", (S[k] / max).toFixed(3));
      var txt = k === "quality" ? qualityText() : String(S[k]);
      $("dts-v-" + k).textContent = txt;
      if (k === "quality") {
        el.setAttribute("data-q", S.reveal);
        meter(el, S.quality, 100, S.reveal === "none" ? "Hidden until a professional reads the book"
          : S.reveal === "rough" ? "Rough idea: " + txt : txt + " of 100");
      } else meter(el, S[k], max, S[k] + " of " + max);
    });
    shownV = { budget: S.budget, months: S.months, energy: S.energy, quality: S.quality, reach: S.reach, reveal: S.reveal };
  }
  /* Delta chips, sloshing wells, flying coins: what just changed, made visible. */
  function deltas(before, after) {
    var out = [];
    function chip(el, txt, down) {
      if (RM) return;
      var d = doc.createElement("span"); d.className = "dts-delta" + (down ? " is-down" : ""); d.textContent = txt;
      d.setAttribute("aria-hidden", "true"); el.appendChild(d);
      setTimeout(function () { d.remove(); }, 1800);
    }
    var db = after.budget - before.budget;
    if (db) {
      chip(M.budget, (db < 0 ? "−$" : "+$") + num(db), db < 0);
      restartAnim(M.budget, db < 0 ? "is-spend" : "is-gain"); M.budget.classList.remove(db < 0 ? "is-gain" : "is-spend");
      out.push({ k: "Budget", t: (db < 0 ? "−$" : "+$") + num(db), down: db < 0 });
    }
    var dm = after.months - before.months;
    if (dm) { chip(M.months, (dm < 0 ? "−" : "+") + Math.abs(dm) + " mo", dm < 0); out.push({ k: "Months", t: (dm < 0 ? "−" : "+") + months(Math.abs(dm)), down: dm < 0 }); }
    ["energy", "quality", "reach"].forEach(function (k) {
      var d = after[k] - before[k];
      if (!d) return;
      restartAnim(M[k], "is-slosh");
      var hidden = k === "quality" && S.reveal === "none";
      chip(M[k], hidden ? "?" : (d > 0 ? "+" : "−") + Math.abs(d), d < 0);
      out.push({ k: G.stats[k].label, t: hidden ? "changed, but you can’t see it yet" : (d > 0 ? "+" : "−") + Math.abs(d), down: d < 0, hidden: hidden });
    });
    out.forEach(function (o) {
      var key = { Budget: "budget", Months: "months" }[o.k] || o.k.toLowerCase();
      if (M[key]) restartAnim(M[key], "is-bump");
    });
    return out;
  }
  /* A few coins fly from the chosen card into the quill pot (spend) or out of it (gain). */
  function flyCoins(fromEl, amount) {
    if (RM || !amount || !fromEl) return;
    var a = fromEl.getBoundingClientRect(), b = M.budget.querySelector(".dts-pot").getBoundingClientRect();
    var n = Math.min(4, 1 + Math.floor(Math.abs(amount) / 4000));
    for (var i = 0; i < n; i++) (function (i) {
      var c = doc.createElement("span");
      c.setAttribute("aria-hidden", "true");
      c.style.cssText = "position:fixed;left:0;top:0;width:14px;height:14px;border-radius:50%;z-index:60;pointer-events:none;" +
        "background:radial-gradient(circle at 35% 30%,#F8C35A,#EF9A10 55%,#B86F06);box-shadow:0 2px 6px rgba(2,29,19,.3)";
      doc.body.appendChild(c);
      var x0 = a.left + a.width * (.55 + i * .08), y0 = a.top + 18, x1 = b.left + b.width / 2 - 7, y1 = b.top + b.height * .45;
      var mx = (x0 + x1) / 2, my = Math.min(y0, y1) - 60 - i * 12;
      var anim = c.animate([
        { transform: "translate(" + x0 + "px," + y0 + "px) scale(.6)", opacity: 0 },
        { transform: "translate(" + mx + "px," + my + "px) scale(1)", opacity: 1, offset: .5 },
        { transform: "translate(" + x1 + "px," + y1 + "px) scale(.5)", opacity: .2 }
      ], { duration: 720, delay: i * 90, easing: "cubic-bezier(.45,0,.35,1)", fill: "both" });
      anim.onfinish = function () { c.remove(); };
    })(i);
  }

  /* ---------------- the stage: the book is a function of the run so far ---------------- */
  var PLAQUE = { offer: "RIGHTS LOCKED", self: "SELF-PUBLISHED", hybrid: "HYBRID DEAL" };
  var TAG = { low: "$", mid: "$$", high: "$$$" };
  function stageReset() {
    ["data-write", "data-edit", "data-art", "data-formats", "data-path", "data-price", "data-launch", "data-after"].forEach(function (a) { stage.removeAttribute(a); });
    stage.setAttribute("class", "dts-stage");
    each(stage.querySelectorAll(".sg-reader"), function (r) { r.classList.remove("is-on"); });
  }
  function stageSet(instant) {
    stage.classList.toggle("is-instant", !!instant);
    var p = S.picks, kid = S.author === "children";
    if (p[0]) stage.setAttribute("data-write", p[0]);
    if (p[1]) stage.setAttribute("data-edit", p[1]);
    if (p[2]) stage.setAttribute("data-art", (kid ? "k" : "") + p[2]);
    if (p[3]) stage.setAttribute("data-formats", p[3]);
    if (p[4]) { stage.setAttribute("data-path", p[4]); $("dts-plaque").textContent = PLAQUE[p[4]] || ""; stage.classList.add("is-shelved"); }
    if (p[5]) { $("dts-tag").textContent = TAG[p[5]] || "$"; stage.setAttribute("data-price", p[5]); }
    if (p[6]) stage.setAttribute("data-launch", p[6]);
    if (p[7]) stage.setAttribute("data-after", p[7]);
    stage.classList.toggle("has-mics", p[7] === "talks" || !!S.flags.podcast_yes);
    stage.classList.toggle("has-mail", p[7] === "newsletter");
    stage.classList.toggle("has-next", p[7] === "next");
    // readers gather once the book is launched; how many follows Reach
    var n = p.length >= 7 ? Math.max(1, Math.min(9, Math.round(S.reach / 11))) : 0;
    each(stage.querySelectorAll(".sg-reader"), function (r, k) { r.classList.toggle("is-on", k < n); });
    caption();
  }
  function caption() {
    var p = S.picks, t;
    if (!p.length) t = "A blank page on the desk.";
    else if (p.length === 1) t = "The manuscript: " + ({ self: "your own pages", ghost: "written with your ghostwriter", ai: "an AI draft" })[p[0]] + ".";
    else if (p.length === 2) t = ({ skip: "Unedited: the typos are still in.", friend: "A friend’s red pen has been through it.", pro: "Edited, marked up and tidied." })[p[1]];
    else if (p.length === 3) t = "The cover is on.";
    else if (p.length === 4) t = ({ ebook: "An ebook, on a screen.", paper: "Bound as a paperback.", all: "Hardcover, paperback, ebook and audio." })[p[3]];
    else if (p.length < 7) t = p[4] === "offer" ? "On a shelf, but locked up in a bad contract." : "On the shelf, where readers can find it.";
    else t = S.reach >= 60 ? "A crowd of readers around your book." : S.reach >= 30 ? "Readers are finding it." : "A few readers so far.";
    cap.textContent = t;
  }
  function setSeal(ending) {
    var l1 = ending.seal[0], l2 = ending.seal[1] || "";
    var a = $("dts-seal-1"), b = $("dts-seal-2");
    a.textContent = l1; b.textContent = l2;
    var size = function (s) { return Math.min(9, 47 / Math.max(4, s.length * .68)).toFixed(2); };
    var fs = Math.min(size(l1), size(l2 || l1));
    a.setAttribute("font-size", fs); b.setAttribute("font-size", fs);
    a.setAttribute("y", l2 ? 146 - fs * .15 : 151); b.setAttribute("dy", (fs * 1.25).toFixed(2));
  }

  /* ---------------- page-turns ---------------- */
  function turnTo(build) {
    var oldHTML = pageIn.innerHTML, oldH = pageIn.offsetHeight;
    build();
    if (RM || !oldHTML) return;
    var leaf = doc.createElement("div");
    leaf.className = "dts-leaf"; leaf.setAttribute("aria-hidden", "true");
    leaf.style.height = oldH + "px";
    leaf.innerHTML = '<div class="dts-page__in dts-leaf__f">' + oldHTML + '</div><div class="dts-leaf__b"></div>';
    each(leaf.querySelectorAll("[id]"), function (n) { n.removeAttribute("id"); });
    each(leaf.querySelectorAll("button, a, input"), function (n) { n.setAttribute("tabindex", "-1"); });
    pageEl.appendChild(leaf);
    restartAnim(pageIn, "is-arriving");
    var done = function () { if (leaf.parentNode) leaf.remove(); };
    leaf.addEventListener("animationend", function (e) { if (e.target === leaf) done(); });
    setTimeout(done, 1300);
  }
  function toTop() {
    var r = play.getBoundingClientRect();
    if (r.top < -8 || r.top > W.innerHeight * .35) {
      W.scrollTo({ top: r.top + W.pageYOffset - 8, behavior: RM ? "auto" : "smooth" });
    }
  }
  function focusTitle() {
    var h = pageIn.querySelector("[data-focus]");
    if (h) try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); }
  }

  /* ---------------- the chapter / event page ---------------- */
  function progress(ci, isEvent) {
    var h = '<ol class="dts-prog" aria-hidden="true">';
    for (var k = 0; k < CH.length; k++) {
      h += '<li class="' + (k < ci || (isEvent && k === ci) ? "is-done" : k === ci ? "is-now" : "") + '"></li>';
      if (isEvent && k === ci) h += '<li class="is-ev is-now"></li>';
    }
    return h + "</ol>";
  }
  function costChips(o) {
    var c = o.cost || {}, h = "", b = c.budget || 0, m = c.months || 0, en = c.energy || 0;
    h += b > 0 ? '<span class="c-budget">−$' + num(b) + "</span>" : '<span class="c-free">$0</span>';
    if (m > 0) h += "<span>" + months(m) + "</span>";
    if (en > 0) h += "<span>−" + en + " energy</span>"; else if (en < 0) h += '<span class="c-free">+' + (-en) + " energy</span>";
    if (!E.affordable(S, o)) h += '<span class="c-over">Over budget</span>';
    return h;
  }
  function optionsHTML(opts) {
    return '<div class="dts-opts" role="group" aria-label="Your options">' + opts.map(function (o, k) {
      var ok = E.affordable(S, o);
      return '<button class="dts-opt" type="button" data-k="' + k + '" style="--i:' + k + '"' + (ok ? "" : ' aria-disabled="true"') + ">" +
        '<span class="dts-opt__key" aria-hidden="true">' + (k + 1) + "</span>" +
        '<span class="dts-opt__body"><span class="dts-opt__label">' + esc(o.label) + "</span>" +
        (o.detail ? '<span class="dts-opt__detail">' + esc(o.detail) + "</span>" : "") + "</span>" +
        '<span class="dts-opt__cost">' + costChips(o) + "</span></button>";
    }).join("") + "</div>" + '<div class="dts-res" hidden></div>' +
      '<p class="dts-keys">Tip: press 1, 2 or 3 to choose.</p>';
  }
  function showChapter(ci, turn) {
    var ch = CH[ci], a = S.author;
    step = { kind: "chapter", ci: ci, done: false };
    var title = (ch.by_author_title || {})[a] || ch.title, prompt = (ch.by_author_prompt || {})[a] || ch.prompt;
    var opts = ch.options.map(function (o) { return E.view(o, a); });
    step.opts = opts;
    var build = function () {
      pageIn.innerHTML = '<div class="dts-step" data-kind="chapter">' +
        '<div class="dts-chead"><p class="dts-chead__n">Chapter ' + (ci + 1) + " of " + CH.length + "</p>" + progress(ci, false) +
        '<button class="dts-restart" type="button">Start over</button></div>' +
        '<h2 class="dts-ch__title" tabindex="-1" data-focus>' + esc(title) + "</h2>" +
        '<p class="dts-ch__prompt">' + esc(prompt) + "</p>" + optionsHTML(opts) + "</div>";
    };
    turn ? turnTo(build) : build();
    focusTitle();
  }
  /* Wrap each red-flag phrase (data: event.red_flags) in a mark; the pen circles them in order. */
  function flagged(text, flags, at) {
    var h = esc(text), n = at || 0;
    (flags || []).forEach(function (f) {
      var e = esc(f);
      if (h.indexOf(e) < 0) return;
      h = h.replace(e, '<mark class="dts-flag" style="--i:' + n++ + '">' + e + "</mark>");
    });
    return h;
  }
  function showEvent(ev, ci) {
    step = { kind: "event", ev: ev, ci: ci, done: false };
    var opts = ev.options.map(function (o) { return E.view(o, S.author); });
    step.opts = opts;
    turnTo(function () {
      pageIn.innerHTML = '<div class="dts-step" data-kind="event">' +
        '<div class="dts-chead"><p class="dts-chead__n">A surprise</p>' + progress(ci, true) +
        '<button class="dts-restart" type="button">Start over</button></div>' +
        '<div class="dts-ev dts-ev--' + esc(ev.kind) + '">' +
          '<span class="dts-ev__env" aria-hidden="true"><span class="dts-ev__flap"></span><span class="dts-ev__dot"></span></span>' +
          '<span class="dts-ev__icon" aria-hidden="true">' + esc(KIND[ev.kind] || "News") + "</span>" +
          '<div class="dts-ev__letter">' +
            (ev.kind === "email" ? '<p class="dts-ev__chrome"><i></i><i></i><i></i><span>' + flagged(ev.from || "", ev.red_flags, 3) + "</span></p>" : "") +
            '<h2 class="dts-ev__title" tabindex="-1" data-focus>' + esc(ev.title) + "</h2>" +
            '<p class="dts-ev__text">' + flagged(ev.text, ev.red_flags) + "</p>" +
          "</div></div>" + optionsHTML(opts) + "</div>";
    });
    focusTitle();
  }

  /* ---------------- choosing: the consequences, made visible ---------------- */
  function choose(k) {
    if (!step || step.done || busy || (step.kind !== "chapter" && step.kind !== "event")) return;
    var btn = pageIn.querySelector('.dts-opt[data-k="' + k + '"]'), o = step.opts[k];
    if (!btn || !o) return;
    if (!E.affordable(S, o)) {
      restartAnim(btn, "is-pressed");
      say(o.label + " is over your budget. You have " + money(S.budget) + " left.");
      return;
    }
    busy = true; step.done = true;
    var wasTired = S.exhausted, r = E.apply(S, o), extra = [];
    if (!wasTired && S.exhausted) extra.push("You ran out of energy, and tired work shows: Quality " + G.rules.exhausted_quality + ".");
    if (step.kind === "chapter") {
      var ch = CH[step.ci];
      S.picks.push(o.key); S.pickIdx.push(k);
      var ac = E.afterChapter(S, ch.key);
      if (ac.revealed) extra.push("Reviews are in: your Quality well is clear now. It reads " + S.quality + " out of 100.");
      if (ac.late) extra.push("Your launch slipped " + months(ac.late) + " past the year you planned, so you lost some momentum: Reach −" + ac.lateReach + ".");
    } else {
      S.shown[step.ev.key] = true; S.events.push([step.ev.key, o.key]); S.evIdx.push(k);
    }
    var opts = pageIn.querySelector(".dts-opts");
    opts.classList.add("is-done");
    each(opts.querySelectorAll(".dts-opt"), function (b) {
      b.setAttribute("tabindex", "-1");
      if (b === btn) { b.classList.add("is-pick"); restartAnim(b, "is-pressed"); b.setAttribute("aria-pressed", "true"); }
      else { b.classList.add("is-out"); later(function () { b.hidden = true; }, 260); }
    });
    if (step.kind === "event") { var letter = pageIn.querySelector(".dts-ev"); if (letter) letter.classList.add("is-flagged"); }
    flyCoins(btn, (o.cost || {}).budget || 0);
    later(function () {
      hud(false);
      var d = deltas(r.before, r.after);
      stageSet(false);
      results(r.lines, d, extra, o);
      busy = false;
    }, (o.cost || {}).budget ? 520 : 180);
  }
  function results(lines, d, extra, o) {
    var res = pageIn.querySelector(".dts-res"), isEv = step.kind === "event", note, link = null;
    if (isEv) note = step.ev.note;
    else {
      var ch = CH[step.ci];
      note = (ch.by_author_note || {})[S.author] || ch.note; link = ch.note_link || null;
    }
    var label = nextStepPeek() === "end" ? "Close the book" : "Turn the page";
    var h = '<p class="dts-res__out">' + esc(lines[0]) + "</p>";
    lines.slice(1).concat(extra).forEach(function (l) { if (l) h += '<p class="dts-res__bonus">' + esc(l) + "</p>"; });
    if (d.length) h += '<ul class="dts-res__d" aria-label="What changed">' + d.map(function (x) {
      return '<li class="' + (x.hidden ? "is-hidden" : x.down ? "is-down" : "") + '">' + esc(x.k) + " " + esc(x.t) + "</li>";
    }).join("") + "</ul>";
    h += '<aside class="dts-note"><p class="dts-note__k">' + quill() + "Publisher’s note</p>" +
         '<p class="dts-note__t">' + esc(note) + "</p>" +
         (link ? '<a class="dts-note__a" href="' + esc(link.href) + '">' + esc(link.label) + " →</a>" : "") + "</aside>";
    h += '<button class="z-btn dts-turn" type="button"><span>' + label + '</span><svg class="z-btn__icon z-btn__icon--arrow" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/></svg></button>';
    res.innerHTML = h;
    each(res.children, function (c, k) { c.style.setProperty("--i", k); });
    res.hidden = false;
    var keys = pageIn.querySelector(".dts-keys"); if (keys) keys.textContent = "Tip: press Enter to turn the page.";
    say(lines.filter(Boolean).concat(extra).join(" ") + " " + d.map(function (x) { return x.k + " " + x.t.replace("−", "minus ").replace("+", "plus "); }).join(". ") + ".");
    var t = res.querySelector(".dts-turn");
    later(function () { try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }, 350);
    var rr = res.getBoundingClientRect();
    if (rr.bottom > W.innerHeight && !RM) later(function () { t.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 900);
  }
  /* What comes after the current page: "event" | "chapter" | "end" (draws nothing). */
  function nextStepPeek() {
    var ci = step.ci, sl = step.kind === "chapter" ? E.SLOTS[CH[ci].key] : null;
    if (sl) {
      var probe = E.drawEvent(S, sl);
      if (probe) return "event";
    }
    return ci >= CH.length - 1 ? "end" : "chapter";
  }
  function next() {
    if (!step || busy) return;
    var ci = step.ci;
    if (step.kind === "chapter") {
      var sl = E.SLOTS[CH[ci].key];
      var ev = sl ? E.drawEvent(S, sl) : null;
      if (ev) { toTop(); showEvent(ev, ci); return; }
    }
    if (ci >= CH.length - 1) { finish(); return; }
    toTop(); showChapter(ci + 1, true);
  }

  /* ---------------- the ending: the book comes forward, the wax seal presses ---------------- */
  function resultURL() { return W.location.origin + (P.result_base || "/draft-to-shelf/r/") + S.code; }
  function finish() {
    S.ending = E.ending(S); S.metrics = E.metrics(S); S.code = E.encode(S);
    try { W.history.replaceState(null, "", (P.result_base || "/draft-to-shelf/r/") + S.code); } catch (e) {}
    toTop();
    turnTo(endPage);
    sealIt(false);
    buildEnd();
    focusTitle();
    say("The end. Your ending: " + S.ending.name + ". " + S.ending.line);
  }
  function endPage() {
    var a = author(), m = S.metrics.filter(function (x) { return x.n > 0; });
    pageIn.innerHTML = '<div class="dts-step" data-kind="end">' +
      '<p class="dts-chead__n" style="--i:0">The end &middot; ' + esc(a.label) + "</p>" +
      '<h2 class="dts-endt" tabindex="-1" data-focus style="--i:1">' + esc(S.ending.name) +
        (S.ending.sub ? '<span class="dts-endt__sub">' + esc(S.ending.sub) + "</span>" : "") + "</h2>" +
      '<p class="dts-endline" style="--i:2">' + esc(S.ending.line) + "</p>" +
      (m.length ? '<ul class="dts-metrics" style="--i:3">' + m.map(function (x) { return "<li><b>" + x.n + "</b> " + esc(x.label) + "</li>"; }).join("") + "</ul>" : "") +
      '<p class="dts-why" style="--i:4">' + esc(S.ending.why) + "</p>" +
      '<p class="dts-honest" style="--i:5">' + esc(G.honesty) + "</p>" +
      '<div class="dts-endbtns" style="--i:6"><a class="z-btn" href="#dts-end" data-jump><span>See your recap</span></a>' +
      '<button class="z-btn z-btn--ghost dts-restart-b" type="button"><span>Play again</span></button></div></div>';
  }
  function sealIt(instant) {
    setSeal(S.ending);
    stage.classList.add("is-ended");
    if (instant) { stage.classList.add("is-sealed"); return; }
    later(function () { stage.classList.add("is-sealed"); }, 750);
  }

  /* ---------------- recap: swipeable story cards ---------------- */
  /* Months used after each chapter, replayed from the picks (works for shared runs too). */
  function yearMarks() {
    var s = E.newRun(S.author, S.seed), out = [], ei = 0, short = ["Draft", "Edit", "Cover", "Formats", "Deal", "Price", "Launch", "After"];
    CH.forEach(function (ch, ci) {
      var o = E.view(ch.options[S.pickIdx[ci]], S.author);
      E.apply(s, o); E.afterChapter(s, ch.key);
      out.push({ m: Math.max(1, G.start.months - s.months), t: short[ci] || ch.title, ci: ci });
      var sl = E.SLOTS[ch.key], ev = sl ? E.drawEvent(s, sl) : null;
      if (ev) { s.shown[ev.key] = true; E.apply(s, E.view(ev.options[S.evIdx[ei++]], S.author)); }
    });
    return out;
  }
  function chRow(ci) {
    var ch = CH[ci], o = E.view(ch.options[S.pickIdx[ci]], S.author), t = (ch.by_author_title || {})[S.author] || ch.title;
    return '<div class="dts-card__row"><b>' + esc(t) + "</b><strong>" + esc(o.label) + "</strong><span>" + esc(o.outcome) + "</span></div>";
  }
  function card(i, n, cls, head, body, tilt) {
    return '<article class="dts-card ' + cls + '" style="--tilt:' + tilt + 'deg" aria-label="Card ' + (i + 1) + " of " + n + '">' +
      '<header class="dts-card__top"><span>Draft to Shelf</span><span>' + (i + 1) + " / " + n + "</span></header>" +
      (head ? '<h3 class="dts-card__h">' + head + "</h3>" : "") + body + "</article>";
  }
  function sealSVG(lines) {
    var tpl = doc.querySelector(".sg-seal__in path:nth-child(2)"), d = tpl ? tpl.getAttribute("d") : "";
    var fs = Math.min(12, 56 / Math.max(4, Math.max(lines[0].length, (lines[1] || "").length) * .68));
    return '<svg class="dts-sealsvg" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="dtsWaxCard" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#F8C35A"/><stop offset=".45" stop-color="#EF9A10"/><stop offset="1" stop-color="#B86F06"/></radialGradient></defs>' +
      '<path d="' + d + '" fill="url(#dtsWaxCard)"/><circle cx="50" cy="50" r="35" fill="none" stroke="rgba(92,52,0,.45)" stroke-width="1.6"/>' +
      '<text x="50" y="' + (lines[1] ? 48 : 54) + '" font-size="' + fs.toFixed(1) + '">' + esc(lines[0]) + "</text>" +
      (lines[1] ? '<text x="50" y="' + (48 + fs * 1.25).toFixed(1) + '" font-size="' + fs.toFixed(1) + '">' + esc(lines[1]) + "</text>" : "") + "</svg>";
  }
  function buildDeck() {
    var a = author(), N = 8, h = [], m = S.metrics.filter(function (x) { return x.n > 0; });
    h.push(card(0, N, "dts-card--cover", null,
      sealSVG(S.ending.seal) + '<h3 class="dts-card__h">' + esc(S.ending.name) + "</h3><p>" + esc(a.label) +
      (m.length ? " &middot; " + m[0].n + " " + esc(m[0].label) : "") + "</p><p>" + esc(G.honesty) + "</p>", 0));
    h.push(card(1, N, "", "Writing and editing", '<div class="dts-card__body">' + chRow(0) + chRow(1) + "</div>", -1.5));
    h.push(card(2, N, "", "Cover and formats", '<div class="dts-card__body">' + chRow(2) + chRow(3) + "</div>", 1.2));
    h.push(card(3, N, "", "The deal and the price", '<div class="dts-card__body">' + chRow(4) + chRow(5) + "</div>", -1));
    h.push(card(4, N, "", "Launch, and after", '<div class="dts-card__body">' + chRow(6) + chRow(7) + "</div>", 1.4));
    var evs = S.events.map(function (pair, k) {
      var ev = G.events.filter(function (e) { return e.key === pair[0]; })[0];
      var o = E.view(ev.options[S.evIdx[k]], S.author);
      return '<div class="dts-card__row"><b>' + esc(ev.title) + "</b><strong>" + esc(o.label) + "</strong><span>" + esc(o.outcome) + "</span></div>";
    }).join("");
    h.push(card(5, N, "", "The surprises", '<div class="dts-card__body">' + (evs || "<p>A quiet year. No surprises.</p>") + "</div>", -1.2));
    var marks = yearMarks(), last = Math.max(12, marks[marks.length - 1].m), cells = "";
    for (var mo = 1; mo <= last; mo++) {
      var here = marks.filter(function (x) { return x.m === mo; }).map(function (x) { return x.t; });
      cells += '<div class="dts-year__m' + (mo > 12 ? " is-late" : "") + (here.length ? " has-stamp" : "") + '" style="--k:' + mo + '">' +
        (mo > 12 ? "+" + (mo - 12) : "M" + mo) + (here.length ? "<em>" + esc(here.join(", ")) + "</em>" : "") + "</div>";
    }
    var lm = marks[6].m;
    h.push(card(6, N, "", "Your book’s year", '<div class="dts-card__body"><div class="dts-year">' + cells + "</div><p>" +
      (lm <= 12 ? "Launched in month " + lm + " of 12." : "Launched " + months(lm - 12) + " late, in month " + lm + ".") + "</p></div>", 1));
    var bar = function (k, lbl, v, max, c) { return '<div class="dts-card__bar">' + lbl + '<i style="--v:' + Math.max(0, Math.min(1, v / max)).toFixed(3) + ";--c:" + c + '"></i><span>' + v + "</span></div>"; };
    h.push(card(7, N, "dts-card--result", "Your result", '<div class="dts-card__body">' +
      (m.length ? '<ul class="dts-metrics">' + m.map(function (x) { return "<li><b>" + x.n + "</b> " + esc(x.label) + "</li>"; }).join("") + "</ul>" : "") +
      '<div class="dts-card__bars">' + bar("quality", "Quality", S.quality, 100, "var(--z-green-600)") + bar("reach", "Reach", S.reach, 100, "var(--z-purple)") +
      bar("energy", "Energy", S.energy, G.start.energy_max, "var(--z-amber)") + "</div>" +
      "<p>" + money(S.spent) + " spent of " + money(a.budget) + ". " + esc(S.ending.why) + "</p></div>", -1.3));
    var deck = $("dts-deck"); deck.innerHTML = h.join("");
    var dots = $("dts-dots"); dots.innerHTML = new Array(N + 1).join("<i></i>");
    var cards = deck.querySelectorAll(".dts-card");
    function setActive(i) {
      each(cards, function (c, k) { c.classList.toggle("is-active", k === i); });
      each(dots.children, function (d, k) { d.classList.toggle("is-on", k === i); });
      deck.setAttribute("data-i", i);
    }
    setActive(0);
    var raf = 0;
    deck.onscroll = function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var mid = deck.scrollLeft + deck.clientWidth / 2, best = 0, bd = 1e9;
        each(cards, function (c, k) { var d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = k; } });
        if (best !== +deck.getAttribute("data-i")) setActive(best);
      });
    };
    function go(d) {
      var i = Math.max(0, Math.min(N - 1, (+deck.getAttribute("data-i") || 0) + d)), c = cards[i];
      deck.scrollTo({ left: c.offsetLeft - (deck.clientWidth - c.offsetWidth) / 2, behavior: RM ? "auto" : "smooth" });
      setActive(i);
    }
    $("dts-prev").onclick = function () { go(-1); };
    $("dts-next").onclick = function () { go(1); };
    deck.onkeydown = function (e) { if (e.key === "ArrowRight") { e.preventDefault(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } };
  }

  /* ---------------- share cards: drawn on canvas, downloaded or shared ---------------- */
  var C = { green: "#064530", deep: "#04301F", amber: "#EF9A10", amberInk: "#8C5300", cream: "#FAF9F5", parch: "#EEDFCC",
            parch3: "#E2CDB2", sage: "#476B4C", sage3: "#9DB5A5", purple: "#A082C5", purpleInk: "#6B4E96", ink: "#282828", muted: "#5F5A52", g200: "#C9D6CD" };
  function font(w, px, fam, it) { return (it ? "italic " : "") + w + " " + px + "px " + (fam === "d" ? "Lora, Georgia, serif" : "Hind, Arial, sans-serif"); }
  function spaced(ctx, px) { if ("letterSpacing" in ctx) ctx.letterSpacing = px + "px"; }
  function wrap(ctx, text, maxW) {
    var words = String(text).split(" "), lines = [], cur = "";
    words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function sealPath(ctx, cx, cy, R) {
    var n = 22, ri = R * 44.5 / 48, pts = [];
    for (var k = 0; k < n * 2; k++) { var a = Math.PI * k / n - Math.PI / 2, r = k % 2 ? ri : R; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (var j = 1; j <= pts.length; j += 2) { var c = pts[j % pts.length], e = pts[(j + 1) % pts.length]; ctx.quadraticCurveTo(c[0], c[1], e[0], e[1]); }
    ctx.closePath();
  }
  function drawSeal(ctx, cx, cy, R, lines) {
    ctx.save();
    ctx.shadowColor = "rgba(2,29,19,.35)"; ctx.shadowBlur = R * .25; ctx.shadowOffsetY = R * .08;
    sealPath(ctx, cx, cy, R);
    var g = ctx.createRadialGradient(cx - R * .25, cy - R * .36, R * .05, cx, cy, R * 1.1);
    g.addColorStop(0, "#F8C35A"); g.addColorStop(.45, "#EF9A10"); g.addColorStop(1, "#B86F06");
    ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.lineWidth = R * .035; ctx.strokeStyle = "rgba(92,52,0,.45)"; ctx.beginPath(); ctx.arc(cx, cy, R * .72, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = R * .018; ctx.strokeStyle = "rgba(255,236,190,.5)"; ctx.beginPath(); ctx.arc(cx, cy, R * .66, 0, Math.PI * 2); ctx.stroke();
    var longest = Math.max(lines[0].length, (lines[1] || "").length), fs = Math.min(R * .3, R * 1.12 / (longest * .66));
    ctx.fillStyle = "rgba(92,52,0,.88)"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = font(700, Math.round(fs), "d"); spaced(ctx, fs * .04);
    if (lines[1]) { ctx.fillText(lines[0], cx, cy - fs * .62); ctx.fillText(lines[1], cx, cy + fs * .62); } else ctx.fillText(lines[0], cx, cy);
    spaced(ctx, 0);
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawBook(ctx, x, y, w, h, art) {
    ctx.save();
    ctx.shadowColor = "rgba(2,29,19,.35)"; ctx.shadowBlur = w * .12; ctx.shadowOffsetX = w * .04; ctx.shadowOffsetY = w * .06;
    ctx.fillStyle = "#fff"; rr(ctx, x + w * .02, y + h * .02, w * 1.04, h * .96, 4); ctx.fill(); ctx.restore();
    var g; ctx.save(); rr(ctx, x, y, w, h, 5); ctx.clip();
    if (art === "cheap" || art === "kcheap") { g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, C.purple); g.addColorStop(.6, "#F5AE3A"); g.addColorStop(1, C.amber); ctx.fillStyle = g; }
    else if (art === "diy") ctx.fillStyle = C.sage3;
    else if (art === "kdiy") ctx.fillStyle = C.cream;
    else if (art === "kpro") { g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, "#EDE6F5"); g.addColorStop(1, "#FBE5BF"); ctx.fillStyle = g; }
    else ctx.fillStyle = C.green;
    ctx.fillRect(x, y, w, h);
    if (art === "kpro" || art === "kcheap" || art === "kdiy") {
      ctx.fillStyle = C.sage; ctx.beginPath(); ctx.moveTo(x, y + h * .8); ctx.quadraticCurveTo(x + w * .5, y + h * .62, x + w, y + h * .8); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
    } else if (art === "pro") { ctx.strokeStyle = C.amber; ctx.lineWidth = Math.max(1.5, w * .008); ctx.strokeRect(x + w * .06, y + w * .06, w * .88, h - w * .12); }
    else if (art === "cheap") { ctx.fillStyle = "#FBE5BF"; ctx.beginPath(); ctx.arc(x + w / 2, y + h * .6, w * .2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = "rgba(2,29,19,.55)"; ctx.fillRect(x - w * .07, y, w * .07, h);
  }
  function drawShelf(ctx, x, y, w, h, art, readers) {
    var g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, C.cream); g.addColorStop(1, C.parch);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    var plankY = y + h * .8, bw = w * .3, bh = bw * 1.38, bx = x + w / 2 - bw / 2, by = plankY - bh;
    var spines = [[C.sage, .78], [C.purple, .9], [C.parch3, .72], [C.green, .94], [C.sage3, .8]], sw = w * .042;
    spines.forEach(function (s, k) { ctx.fillStyle = s[0]; var hh = bh * s[1]; ctx.fillRect(bx - w * .03 - (5 - k) * (sw + 3), plankY - hh, sw, hh); });
    [[C.deep, .86], ["#CDB8E6", .76], [C.parch3, .97], [C.sage, .8], [C.purpleInk, .9]].forEach(function (s, k) {
      ctx.fillStyle = s[0]; var hh = bh * s[1]; ctx.fillRect(bx + bw + w * .03 + k * (sw + 3), plankY - hh, sw, hh);
    });
    ctx.fillStyle = C.parch3; ctx.fillRect(x + w * .04, plankY, w * .92, h * .035);
    ctx.fillStyle = "rgba(140,83,0,.35)"; ctx.fillRect(x + w * .04, plankY + h * .035, w * .92, 2);
    drawBook(ctx, bx, by, bw, bh, art);
    for (var k = 0; k < readers; k++) {
      var order = [0, -1, 1, -2, 2, -3, 3, -4, 4][k], rx = x + w / 2 + order * w * .1, ry = y + h * .93 + (k % 3) * 6, rs = w * .028;
      ctx.fillStyle = [C.green, C.sage, C.purpleInk][k % 3];
      ctx.beginPath(); ctx.arc(rx, ry, rs, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(rx, ry + rs * 2.9, rs * 1.9, rs * 1.7, 0, Math.PI, 0); ctx.fill();
    }
    return { cx: bx + bw / 2, cy: by + bh * .5, r: bw * .42 };
  }
  function cardData(generic) {
    if (generic === "main" || !S) return { seal: ["DRAFT TO", "SHELF"], name: "Can you get your book from draft to shelf?", sub: "", lines: [], art: "pro", readers: 5, author: "", line: "" };
    var m = S.metrics.filter(function (x) { return x.n > 0; });
    return { seal: S.ending.seal, name: S.ending.name, sub: S.ending.sub || "",
             lines: generic ? [] : m.map(function (x) { return [x.n, x.label]; }),
             art: generic ? "pro" : ((S.author === "children" ? "k" : "") + (S.picks[2] || "pro")),
             readers: generic ? 6 : Math.max(1, Math.min(9, Math.round(S.reach / 11))),
             author: generic ? "" : author().label, line: S.ending.line };
  }
  function drawStory(cv, generic) {
    var ctx = cv.getContext("2d"), Wd = 1080, Ht = 1920, d = cardData(generic);
    ctx.fillStyle = C.cream; ctx.fillRect(0, 0, Wd, Ht);
    ctx.fillStyle = C.green; ctx.fillRect(0, 0, Wd, 360);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = C.amber; ctx.font = font(600, 44, "b"); spaced(ctx, 10); ctx.fillText("DRAFT TO SHELF", Wd / 2, 160); spaced(ctx, 0);
    ctx.fillStyle = C.cream; ctx.font = font(500, 50, "d", true); ctx.fillText("The book publishing game", Wd / 2, 235);
    ctx.fillStyle = C.g200; ctx.font = font(400, 32, "b"); ctx.fillText("by " + (P.brand || "Zeal Publishers"), Wd / 2, 292);
    var b = drawShelf(ctx, 0, 360, Wd, 720, d.art, d.readers);
    drawSeal(ctx, b.cx, b.cy, b.r, d.seal);
    // text block: flows from the name's real height, and always ends above the footer band (1720)
    var y = 1182, main = generic === "main";
    ctx.fillStyle = C.muted; ctx.font = font(600, 34, "b"); spaced(ctx, 6);
    ctx.fillText(main ? "FREE · ABOUT 5 MINUTES · NO SIGN-UP" : "MY BOOK", Wd / 2, y); spaced(ctx, 0);
    ctx.fillStyle = C.green; ctx.font = font(600, 96, "d");
    var nameLines = wrap(ctx, d.name, 960);
    if (nameLines.length > 1 || main) { ctx.font = font(600, main ? 76 : 84, "d"); nameLines = wrap(ctx, d.name, 960); }
    var lh = nameLines.length > 1 || main ? 92 : 100;
    y += 106;
    nameLines.forEach(function (l, k) { ctx.fillText(l, Wd / 2, y + k * lh); });
    y += (nameLines.length - 1) * lh;
    if (d.sub) { ctx.fillStyle = C.amberInk; ctx.font = font(500, 50, "d", true); y += 66; ctx.fillText(d.sub, Wd / 2, y); }
    if (d.lines.length) {
      var cols = d.lines.slice(0, 2), cw = Wd / (cols.length + 1);
      cols.forEach(function (l, k) {
        var cx = cw * (k + 1);
        ctx.fillStyle = C.amberInk; ctx.font = font(700, 120, "d"); ctx.fillText(String(l[0]), cx, y + 150);
        ctx.fillStyle = C.ink; ctx.font = font(600, 36, "b");
        wrap(ctx, l[1], cw * .95).slice(0, 2).forEach(function (t, j) { ctx.fillText(t, cx, y + 212 + j * 42); });
      });
      y += 212 + 42 * Math.max.apply(null, cols.map(function (l) { ctx.font = font(600, 36, "b"); return wrap(ctx, l[1], cw * .95).slice(0, 2).length - 1; }));
    } else if (d.line || main) {
      ctx.fillStyle = C.ink; ctx.font = font(400, 40, "b");
      var tl = wrap(ctx, main ? "Pick an author. Make eight publishing decisions. Dodge the scams. See which ending your book gets." : d.line, 900).slice(0, 3);
      tl.forEach(function (t, k) { ctx.fillText(t, Wd / 2, y + 110 + k * 54); });
      y += 110 + (tl.length - 1) * 54;
    }
    if (d.author && y + 70 < 1700) { ctx.fillStyle = C.muted; ctx.font = font(400, 34, "b"); ctx.fillText("A " + d.author.toLowerCase() + "’s run", Wd / 2, y + 70); }
    ctx.fillStyle = C.green; ctx.fillRect(0, 1720, Wd, 200);
    ctx.fillStyle = C.g200; ctx.font = font(500, 34, "b"); ctx.fillText("Play your own at", Wd / 2, 1786);
    ctx.fillStyle = C.amber; ctx.font = font(600, 54, "d"); ctx.fillText((P.host || location.host) + "/draft-to-shelf", Wd / 2, 1846);
    ctx.fillStyle = C.g200; ctx.font = font(400, 26, "b"); ctx.fillText(G.honesty, Wd / 2, 1898);
  }
  function drawLink(cv, generic) {
    var ctx = cv.getContext("2d"), Wd = 1200, Ht = 630, d = cardData(generic);
    ctx.fillStyle = C.cream; ctx.fillRect(0, 0, Wd, Ht);
    ctx.fillStyle = C.green; ctx.fillRect(0, 0, 500, Ht);
    var b = drawShelf(ctx, 30, 40, 440, 560, d.art, Math.min(5, d.readers));
    drawSeal(ctx, b.cx, b.cy, b.r, d.seal);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    var x = 556, y = 120;
    ctx.fillStyle = C.amberInk; ctx.font = font(600, 26, "b"); spaced(ctx, 6); ctx.fillText("DRAFT TO SHELF", x, y); spaced(ctx, 0);
    ctx.fillStyle = C.muted; ctx.font = font(500, 30, "b"); ctx.fillText(generic === "main" ? "The book publishing game" : "My book:", x, y + 56);
    ctx.fillStyle = C.green; ctx.font = font(600, generic === "main" ? 54 : 62, "d");
    var nl = wrap(ctx, d.name, 600); nl.forEach(function (l, k) { ctx.fillText(l, x, y + 130 + k * 66); });
    y = y + 130 + (nl.length - 1) * 66;
    if (d.sub) { ctx.fillStyle = C.amberInk; ctx.font = font(500, 34, "d", true); ctx.fillText(d.sub, x, y + 50); y += 50; }
    ctx.fillStyle = C.ink; ctx.font = font(600, 32, "b");
    var ml = d.lines.length ? d.lines.slice(0, 2).map(function (l) { return l[0] + " " + l[1]; }).join(" · ")
      : generic === "main" ? "Eight decisions, the surprises and six endings." : d.line;
    var ml2 = wrap(ctx, ml, 600).slice(0, 2);
    ml2.forEach(function (t, k) { ctx.fillText(t, x, y + 62 + k * 40); });
    y = y + 62 + (ml2.length - 1) * 40;
    if (d.lines.length && d.line) {
      ctx.fillStyle = C.muted; ctx.font = font(400, 25, "b");
      wrap(ctx, d.line, 590).slice(0, 2).forEach(function (t, k) { ctx.fillText(t, x, y + 46 + k * 32); });
    }
    ctx.fillStyle = C.muted; ctx.font = font(500, 23, "b"); ctx.fillText("Play your own · free · about 5 minutes", x, 506);
    ctx.fillStyle = C.amberInk; ctx.font = font(600, 32, "d"); ctx.fillText((P.host || location.host) + "/draft-to-shelf", x, 550);
    ctx.fillStyle = C.muted; ctx.font = font(400, 20, "b"); ctx.fillText(G.honesty, x, 592);
  }
  function fontsReady() {
    if (!doc.fonts || !doc.fonts.load) return Promise.resolve();
    return Promise.all(["600 40px Lora", "700 40px Lora", "italic 500 40px Lora", "400 30px Hind", "600 30px Hind"].map(function (f) {
      return doc.fonts.load(f).catch(function () {});
    }));
  }
  function drawCards() {
    return fontsReady().then(function () { drawStory($("dts-c-story")); drawLink($("dts-c-link")); });
  }

  /* ---------------- the end screen ---------------- */
  var shared = root.hasAttribute("data-run");
  function buildEnd() {
    var a = author();
    endEl.hidden = false;
    buildDeck();
    $("dts-share-line").textContent = E.shareLine(S);
    $("dts-share").classList.remove("is-printed");
    drawCards().then(function () {
      if (RM || !("IntersectionObserver" in W)) return;
      var sh = $("dts-share"), io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { io.disconnect(); restartAnim(sh, "is-printed"); }
      }, { threshold: .35 });
      io.observe(sh);
    });
    $("dts-real-k").textContent = a.cta.kicker + " · " + a.label;
    $("dts-real-title").textContent = a.cta.title;
    $("dts-real-text").textContent = a.cta.text;
    $("dts-real-links").innerHTML = a.cta.links.map(function (l, k) {
      return '<a class="z-btn' + (k ? " z-btn--ghost" : "") + '" href="' + esc(l.href) + '"><span>' + esc(l.label) + "</span></a>";
    }).join("");
    // a shared result is someone else's run: no "save my run" there, and no duplicate replay buttons
    $("dts-save").hidden = shared && !S.mine;
    $("dts-plan").hidden = true;
    $("dts-save").classList.remove("is-saved");
    var done = $("dts-save").querySelector(".dts-save__done"); if (done) done.remove();
    doc.querySelector(".dts-again").hidden = shared && !S.mine;
    each($("dts-again-btns").children, function (b) { b.classList.toggle("z-btn--ghost", b.getAttribute("data-author") !== S.author); });
  }
  function blob(cv) { return new Promise(function (res) { cv.toBlob(function (b) { res(b); }, "image/png"); }); }
  function status(t) { var s = $("dts-share-status"); s.textContent = t; }
  function download(cv, name) {
    blob(cv).then(function (b) {
      if (!b) return;
      var u = URL.createObjectURL(b), a = doc.createElement("a");
      a.href = u; a.download = name; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      status("Saved " + name + ".");
    });
  }
  function copyLink() {
    var url = resultURL();
    var ok = function () { status("Link copied: " + url); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { status(url); });
    else status(url);
  }
  $("dts-dl-story").addEventListener("click", function () { download($("dts-c-story"), "draft-to-shelf-" + S.ending.key + "-story.png"); });
  $("dts-dl-link").addEventListener("click", function () { download($("dts-c-link"), "draft-to-shelf-" + S.ending.key + "-card.png"); });
  $("dts-copy").addEventListener("click", copyLink);
  $("dts-share-go").addEventListener("click", function () {
    var url = resultURL(), text = E.shareLine(S);
    blob($("dts-c-story")).then(function (b) {
      var file = b && W.File ? new File([b], "draft-to-shelf-" + S.ending.key + ".png", { type: "image/png" }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: G.title, text: text + " " + url });
      if (navigator.share) return navigator.share({ title: G.title, text: text, url: url });
      copyLink();
    }).catch(function () { /* the visitor closed the share sheet */ });
  });

  /* ---------------- save my run + the printable book plan (optional, never blocks play) ---------------- */
  function hotList() {
    var h = G.rules.hot, out = [];
    for (var f in h.flags) if (S.flags[f]) out.push(h.flags[f]);
    if (h.authors[S.author]) out.push(h.authors[S.author]);
    if (S.spent >= h.budget_spent_min) out.push(h.budget_label);
    return out;
  }
  function crmMessage() {
    var hot = hotList(), m = "DTS " + author().short + "|" + S.picks.join(",") +
      "|ev " + S.events.map(function (e) { return e[0] + ":" + e[1]; }).join(",") + "|" + S.ending.key +
      "|spent $" + num(S.spent) + (hot.length ? "|HOT: " + hot.join(", ") : "") + "|" + (P.result_base || "/draft-to-shelf/r/") + S.code;
    if (m.length > 250) m = m.replace(/\|ev [^|]*/, "");
    return m.slice(0, 250);
  }
  function attribution(p) {
    if (W.ZealAttr && W.ZealAttr.fields) { var f = W.ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; }
    return p;
  }
  function buildPlan() {
    var a = author(), rows = "";
    CH.forEach(function (ch, ci) {
      var o = E.view(ch.options[S.pickIdx[ci]], S.author);
      rows += "<tr><td>" + esc((ch.by_author_title || {})[S.author] || ch.title) + "</td><td>" + esc(o.label) + "</td><td>" + esc(o.plan) + "</td></tr>";
    });
    $("dts-plan-rows").innerHTML = rows;
    $("dts-plan-steps").innerHTML = a.next_steps.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
    $("dts-plan-for").textContent = "For: " + (lead ? lead.name + ", " : "") + a.label.toLowerCase() + ". Game ending: " + S.ending.name + " (illustrative).";
    var d = new Date();
    $("dts-plan-date").textContent = d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }
  var form = $("dts-form"), errEl = $("dts-err"), goBtn = $("dts-go");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!S || !S.ending) return;
    var name = $("dts-name").value.trim(), email = $("dts-email").value.trim();
    var digits = $("dts-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    if (!name) { errEl.textContent = "Please add your name."; $("dts-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("dts-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("dts-email").focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    var a = author(), cc = $("dts-cc").value;
    var payload = attribution({ name: name, phone: cc + digits, email: email, page: "draft-to-shelf",
      form_type: "game_draft_to_shelf", magnet: "Draft to Shelf: printable book plan",
      segment: S.flags.ghostwriter ? a.segment_if_ghostwriter : a.segment, message: crmMessage() });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; return; }
        lead = { name: name, email: email, cc: cc, digits: digits };
        var save = $("dts-save"), msg = doc.createElement("p");
        msg.className = "dts-save__done"; msg.setAttribute("role", "status");
        msg.textContent = "Saved. Your printable book plan is just below, and a publisher can talk it through with you.";
        save.classList.add("is-saved"); save.appendChild(msg);
        buildPlan();
        var plan = $("dts-plan"); plan.hidden = false;
        later(function () { plan.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" }); try { plan.focus({ preventScroll: true }); } catch (e) {} }, 250);
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });
  $("dts-print").addEventListener("click", function () { W.print(); });
  $("dts-bookcall").addEventListener("click", function () {
    if (!S || !S.ending) return;
    try {
      sessionStorage.setItem("zeal_prefill", JSON.stringify({
        name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "From Draft to Shelf: I played as a " + author().label.toLowerCase() + " and got " + S.ending.name +
               ". My choices: " + S.picks.join(", ") + "."
      }));
    } catch (e) { /* storage blocked: the call still works, without the prefill */ }
  });

  /* ---------------- start, restart ---------------- */
  function seed() {
    try { return W.crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { return Math.floor(Math.random() * 4294967296); }
  }
  function start(key) {
    S = E.newRun(key, seed()); S.mine = true; lead = null; step = null; busy = false; shownV = {};
    stageReset();
    stage.classList.toggle("is-kid", key === "children");
    each(CAL, function (p) { p.classList.remove("is-used", "is-used-still"); });
    root.classList.remove("is-result"); root.classList.add("is-playing");
    play.hidden = false; endEl.hidden = true;
    try { if (shared || /\/r\//.test(location.pathname)) W.history.replaceState(null, "", "/draft-to-shelf"); } catch (e) {}
    shared = false;
    pageIn.innerHTML = "";
    hud(true); stageSet(false);
    showChapter(0, false);
    var r = play.getBoundingClientRect();
    W.scrollTo({ top: r.top + W.pageYOffset - 8, behavior: RM ? "auto" : "smooth" });
    say("You are a " + author().label.toLowerCase() + ". Budget " + money(S.budget) + ", 12 months, energy " + S.energy + ". Chapter 1: " + CH[0].title + ".");
  }
  function restart() {
    S = null; step = null;
    root.classList.remove("is-playing"); play.hidden = true; endEl.hidden = true;
    try { W.history.replaceState(null, "", "/draft-to-shelf"); } catch (e) {}
    var pick = $("dts-pick");
    pick.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
    try { pick.focus({ preventScroll: true }); } catch (e) {}
  }
  each(doc.querySelectorAll("[data-author]"), function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-author");
      if (b.classList.contains("dts-who__card")) { restartAnim(b, "is-picked"); later(function () { start(k); }, 380); }
      else start(k);
    });
  });
  pageIn.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("button, a") : null;
    if (!t) return;
    if (t.classList.contains("dts-opt")) choose(+t.getAttribute("data-k"));
    else if (t.classList.contains("dts-turn")) next();
    else if (t.classList.contains("dts-restart") || t.classList.contains("dts-restart-b")) restart();
    else if (t.hasAttribute("data-jump")) { e.preventDefault(); endEl.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" }); $("dts-deck").focus({ preventScroll: true }); }
  });
  doc.addEventListener("keydown", function (e) {
    if (!S || play.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    if (/^[1-3]$/.test(e.key) && step && !step.done && step.opts && step.opts[+e.key - 1]) { e.preventDefault(); choose(+e.key - 1); }
  });

  /* ---------------- a shared result page: replay the run, stamp the seal when seen ---------------- */
  if (shared) {
    S = E.decode(root.getAttribute("data-run"));
    if (S) {
      S.mine = false;
      play.hidden = false;
      stage.classList.toggle("is-kid", S.author === "children");
      hud(true); stageSet(true);
      endPage();
      setSeal(S.ending); stage.classList.add("is-ended");
      buildEnd();
      var seal = function () { stage.classList.add("is-seal-live", "is-sealed"); };
      if (RM || !("IntersectionObserver" in W)) seal();
      else {
        var sio = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { sio.disconnect(); later(seal, 350); } }, { threshold: .6 });
        sio.observe(stage);
      }
    }
  }

  /* For the OG-image build script and QA: render a card without playing. */
  W.DTS = {
    engine: E,
    state: function () { return S; },
    renderCard: function (kind, generic, host) {
      var cv = doc.createElement("canvas"), keep = P.host;
      cv.width = kind === "story" ? 1080 : 1200; cv.height = kind === "story" ? 1920 : 630;
      return fontsReady().then(function () {
        if (host) P.host = host;
        (kind === "story" ? drawStory : drawLink)(cv, generic);
        P.host = keep;
        return cv.toDataURL("image/png");
      });
    },
    load: function (code) { var s = E.decode(code); if (s) { S = s; S.mine = true; } return !!s; }
  };
})();
