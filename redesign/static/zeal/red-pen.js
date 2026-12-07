/* The Red Pen: the game UI (/red-pen). Vanilla JS, no libraries.
 * Rules: red-pen-engine.js (twin of portal/game_red_pen.py). Today's page: the #rp-data island;
 * past pages: /red-pen/api/page/<n>. Pages in a row and the blind spot live on this device only
 * (localStorage, every access wrapped). Red is the pen's ink; amber is the editor.            */
(function () {
  "use strict";
  var doc = document, W = window;
  function $(id) { return doc.getElementById(id); }
  function each(l, f) { Array.prototype.forEach.call(l, f); }
  var dataEl = $("rp-data");
  if (!dataEl || !W.RedPenEngine) return;
  var D = JSON.parse(dataEl.textContent), X = W.RedPenEngine, C = D.config, E = X.make(C), P = D.page || {};
  var RM = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var desk = $("rp-desk"), paper = $("rp-paper"), body = $("rp-body"), textEl = $("rp-text"), ink = $("rp-ink"), hand = $("rp-hand");
  var marginEl = $("rp-margin"), card = $("rp-card"), live = $("rp-live"), after = $("rp-after"), modeEl = $("rp-mode");
  var SVGNS = "http://www.w3.org/2000/svg";
  var G = null;               // the round on the desk
  var KEY = "zeal-redpen-v1";

  /* ---------------- helpers ---------------- */
  function typo(s) { return String(s == null ? "" : s).replace(/'/g, "’"); }   // the bank writes ' ; the page shows ’
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function later(fn, ms) { return setTimeout(fn, RM ? 0 : ms); }
  function say(t) { live.textContent = ""; setTimeout(function () { live.textContent = t; }, 50); }
  function restart(el, cls) { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function cat(e) { return C.categories[e.cat] || { label: e.cat, mark: "?" }; }
  function svg(tag, attrs) { var n = doc.createElementNS(SVGNS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); return n; }

  /* ---------------- this device's history (never required) ---------------- */
  function load() {
    try { var s = JSON.parse(W.localStorage.getItem(KEY) || "null"); if (s && s.plays) return s; } catch (e) { /* storage blocked */ }
    return { v: 1, plays: {} };
  }
  function store(rec) {
    var s = load();
    s.plays[String(rec.page)] = rec;
    try { W.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* the game works without it */ }
  }

  /* ---------------- HUD: the ink well, the drops, the five slots ---------------- */
  var inkm = $("rp-inkm"), dropsEl = $("rp-drops"), slotsEl = $("rp-slots"), foundm = $("rp-foundm");
  var DROP = '<svg class="rp-drop" viewBox="0 0 10 13" aria-hidden="true"><path d="M5 1C5 1 1.2 6 1.2 8.4a3.8 3.8 0 0 0 7.6 0C8.8 6 5 1 5 1z"/></svg>';
  function hudReset() {
    dropsEl.innerHTML = new Array(G.inkMax + 1).join(DROP);
    slotsEl.innerHTML = G.errs.map(function () { return '<span class="rp-slot"></span>'; }).join("");
    foundm.setAttribute("aria-valuemax", G.n);
    hud();
  }
  function hud() {
    var found = G.errs.filter(function (e) { return e.found; }).length;
    inkm.style.setProperty("--lv", (G.ink / G.inkMax).toFixed(3));
    $("rp-ink-v").textContent = plural(G.ink, "drop", "drops");
    inkm.setAttribute("aria-valuemax", G.inkMax); inkm.setAttribute("aria-valuenow", G.ink);
    inkm.setAttribute("aria-valuetext", plural(G.ink, "drop", "drops") + " of ink left");
    each(dropsEl.children, function (d, k) { d.classList.toggle("is-gone", k >= G.ink); });
    $("rp-found-v").textContent = "Found " + found + " of " + G.n;
    foundm.setAttribute("aria-valuenow", found);
    foundm.setAttribute("aria-valuetext", found + " of " + G.n + " mistakes found");
    each(slotsEl.children, function (s, k) {
      var er = G.errs[k];
      s.classList.toggle("is-found", er.found);
      s.classList.toggle("is-clean", er.outcome === 2);
      s.classList.toggle("is-missed", G.over && !er.found);
    });
  }
  function spillDrop() {
    restart(inkm, "is-slosh");
    if (RM) return;
    var f = doc.createElementNS(SVGNS, "svg");
    f.setAttribute("class", "rp-fall"); f.setAttribute("viewBox", "0 0 10 14"); f.setAttribute("aria-hidden", "true");
    f.innerHTML = '<path d="M5 1C5 1 1.2 6.5 1.2 9a3.8 3.8 0 0 0 7.6 0C8.8 6.5 5 1 5 1z"/>';
    inkm.appendChild(f);
    requestAnimationFrame(function () { f.classList.add("is-falling"); });
    setTimeout(function () { f.remove(); }, 1000);
  }

  /* ---------------- geometry: where the words are on the paper ---------------- */
  function rel(r) {
    var b = body.getBoundingClientRect();
    return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height };
  }
  function tokEl(k) { return textEl.children[k]; }
  /* One box per printed line for a set of tokens (a span can wrap). */
  function lineBoxes(ks) {
    var boxes = [];
    ks.forEach(function (k) {
      var el = tokEl(k), core = el && el.querySelector(".rp-core");
      if (!core) return;
      var r = rel(core.getBoundingClientRect());
      var b = boxes.filter(function (x) { return Math.abs(x.y - r.y) < r.h * .5; })[0];
      if (b) { var x2 = Math.max(b.x + b.w, r.x + r.w); b.x = Math.min(b.x, r.x); b.w = x2 - b.x; }
      else boxes.push(r);
    });
    return boxes;
  }

  /* A hand-drawn loop around a box: slightly tilted, wobbly, overshooting its start. Seeded, so
     the same circle redraws the same way, and no two circles on a page are alike. */
  function loopPath(b, seed) {
    var r = X.mulberry32(seed), cx = b.x + b.w / 2, cy = b.y + b.h / 2 + 1;
    var rx = b.w / 2 + 7 + r() * 4, ry = b.h / 2 + 3 + r() * 3, tilt = (r() - .5) * .14;
    var start = -Math.PI * (.62 + r() * .3), sweep = Math.PI * 2 * (1.07 + r() * .1), n = 16, pts = [];
    for (var k = 0; k <= n; k++) {
      var t = start + sweep * k / n, wob = 1 + (r() - .5) * .08 + (k === n ? .07 : 0) + (k === 0 ? -.05 : 0);
      var px = Math.cos(t) * rx * wob, py = Math.sin(t) * ry * wob;
      pts.push([cx + px * Math.cos(tilt) - py * Math.sin(tilt), cy + px * Math.sin(tilt) + py * Math.cos(tilt)]);
    }
    return smooth(pts);
  }
  function smooth(pts) {
    var d = "M" + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += " C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + " " + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + " " +
           (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + " " + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + " " +
           p2[0].toFixed(1) + " " + p2[1].toFixed(1);
    }
    return d;
  }
  function strikePath(b, seed) {
    var r = X.mulberry32(seed), y = b.y + b.h * .56, x1 = b.x - 2, x2 = b.x + b.w + 2;
    return "M" + x1.toFixed(1) + " " + (y + (r() - .5) * 2).toFixed(1) + " Q" + ((x1 + x2) / 2).toFixed(1) + " " +
           (y + (r() - .5) * 4).toFixed(1) + " " + x2.toFixed(1) + " " + (y + (r() - .5) * 2).toFixed(1);
  }
  function smallLoop(cx, cy, seed) { return loopPath({ x: cx - 9, y: cy - 9, w: 18, h: 18 }, seed); }

  /* ---------------- marks: a list, so a resize can redraw them all, still ---------------- */
  function seedOf(a, b) { return (G.pz.id * 7919 + G.page * 131 + a * 977 + b * 31) >>> 0; }
  function draw(m, still) {
    var el;
    if (m.type === "loop" || m.type === "ed") {
      lineBoxes(m.toks).forEach(function (b, j) {
        var d = loopPath(b, seedOf(m.toks[0], j + (m.type === "ed" ? 50 : 0)));
        if (m.type === "ed") {
          var id = "rpm" + Math.random().toString(36).slice(2, 8), mask = svg("mask", { id: id, maskUnits: "userSpaceOnUse" });
          var big = svg("rect", { x: -20, y: -20, width: 9999, height: 9999, fill: "#000" });
          var mp = svg("path", { d: d, "class": "rp-mdraw" + (still ? " is-still" : ""), pathLength: 1 });
          mask.appendChild(big); mask.appendChild(mp); ink.appendChild(mask);
          el = svg("path", { d: d, "class": "rp-ed", mask: "url(#" + id + ")" });
        } else {
          el = svg("path", { d: d, "class": "rp-c" + (m.alt ? " rp-c--alt" : "") + (still ? " is-still" : ""), pathLength: 1 });
          if (m.smudge && !still) { el.classList.add("is-smudge"); setTimeout(function (p) { p.setAttribute("filter", "url(#rp-smudge)"); }.bind(null, el), RM ? 0 : 520); }
          if (m.smudge && still) { el.setAttribute("filter", "url(#rp-smudge)"); el.style.opacity = ".1"; el.style.strokeWidth = "9"; }
        }
        ink.appendChild(el);
        if (m.smudge) {
          var bl = svg("ellipse", { cx: b.x + b.w / 2 + 3, cy: b.y + b.h / 2 + 4, rx: Math.max(10, b.w * .35), ry: 6, "class": "rp-blot" + (still ? " is-still" : "") });
          bl.style.transformOrigin = (b.x + b.w / 2) + "px " + (b.y + b.h / 2) + "px";
          if (still) bl.style.opacity = ".1";
          ink.appendChild(bl);
        }
      });
    } else if (m.type === "strike") {
      lineBoxes(m.toks).forEach(function (b, j) {
        ink.appendChild(svg("path", { d: strikePath(b, seedOf(m.toks[0], 90 + j)), "class": "rp-strike" + (m.ed ? " rp-strike--ed" : "") + (still ? " is-still" : ""), pathLength: 1 }));
      });
    } else if (m.type === "mark") {
      var b0 = lineBoxes(m.toks)[0], mr = rel(marginEl.getBoundingClientRect());
      if (!b0) return;
      var cx = mr.x + mr.w / 2 - 4, cy = b0.y + b0.h / 2 + (m.shift || 0);
      var g = svg("g", { "class": "rp-mk" + (m.ed ? " rp-mk--ed" : "") + (still ? " is-still" : "") });
      g.appendChild(svg("path", { d: smallLoop(cx, cy + 1, seedOf(m.e, 7)) }));
      var t = svg("text", { x: cx, y: cy + 6, "text-anchor": "middle" }); t.textContent = m.label;
      g.appendChild(t);
      ink.appendChild(g);
    } else if (m.type === "fix" || m.type === "miss") {
      var bx = lineBoxes(m.toks)[0];
      if (!bx) return;
      var h = doc.createElement("span");
      if (m.type === "fix") {
        h.className = "rp-fixw" + (m.ed ? " rp-fixw--ed" : "") + (still ? " is-still" : "");
        h.textContent = typo(m.text);
        h.style.left = (bx.x + bx.w / 2) + "px"; h.style.top = (bx.y - 19) + "px";
      } else {
        h.className = "rp-miss" + (still ? " is-still" : "");
        h.textContent = "missed";
        var all = lineBoxes(m.toks), last = all[all.length - 1];
        h.style.left = Math.min(last.x + last.w + 14, body.clientWidth - 46) + "px"; h.style.top = (last.y + last.h + 6) + "px";
      }
      hand.appendChild(h);
    }
  }
  function addMark(m) { G.marks.push(m); draw(m, false); }
  function redraw() {
    if (!G) return;
    ink.innerHTML = ""; hand.innerHTML = "";
    ink.setAttribute("viewBox", "0 0 " + body.clientWidth + " " + body.clientHeight);
    if (G.view === "marked") G.marks.forEach(function (m) { draw(m, true); });
  }
  function sizeInk() { ink.setAttribute("viewBox", "0 0 " + body.clientWidth + " " + body.clientHeight); }
  if ("ResizeObserver" in W) {
    var lastW = 0;
    new ResizeObserver(function () {
      if (body.clientWidth === lastW) return;
      lastW = body.clientWidth; redraw(); if (G && G.cardFor != null) placeCard(G.cardFor);
    }).observe(body);
  }

  /* ---------------- the page on the desk ---------------- */
  function newRound(pz, page, daily) {
    var toks = X.parse(pz.text), n = pz.errors.length;
    G = { pz: pz, page: page, daily: daily, toks: toks, n: n, inkMax: E.inkFor(n), ink: E.inkFor(n), spilled: 0,
          over: false, busy: false, review: false, view: "marked", marks: [], checked: {}, focus: 0, cardFor: null,
          errs: pz.errors.map(function (e, i) { return { i: i, e: e, found: false, outcome: 0, picked: false, main: [], alt: [], opts: X.options(pz.id, i, e) }; }) };
    toks.forEach(function (t, k) { if (t.e) (t.alt ? G.errs[t.e - 1].alt : G.errs[t.e - 1].main).push(k); });
    return G;
  }
  function renderText(view) {
    textEl.innerHTML = G.toks.map(function (t, k) {
      var pre = t.pre, core = t.core, post = t.post, cls = "rp-w";
      if (view === "clean" && t.e && !t.alt) {
        var er = G.errs[t.e - 1], sp = er.main;
        if (k === sp[0]) { core = er.e.fix; post = G.toks[sp[sp.length - 1]].post; cls += " is-fixed"; } else cls += " is-gone";
      }
      if (view !== "clean" && G.checked[k]) cls += " is-checked";
      if (view !== "clean" && t.e && G.errs[t.e - 1].found) cls += " is-found";
      return '<button type="button" class="' + cls + '" data-k="' + k + '" tabindex="' + (k === G.focus ? 0 : -1) + '" style="--k:' + k + '">' +
        esc(typo(pre)) + '<span class="rp-core">' + esc(typo(core)) + "</span>" + esc(typo(post)) + "</button>";
    }).join(" ");
    textEl.classList.toggle("is-locked", G.over || G.review);
  }
  function header() {
    $("rp-run").innerHTML = "Page " + G.page + " &middot; <i>" + esc(typo(G.pz.title)) + "</i> &middot; " + esc(G.pz.genre) + " &middot; " + esc(G.pz.level);
    $("rp-count").textContent = G.n + " mistakes on this page";
  }
  function show(still) {
    header(); renderText(G.view); hudReset(); sizeInk(); redraw();
    $("rp-done").hidden = G.over || G.review; $("rp-done").classList.remove("is-sure"); $("rp-done").textContent = "I’m done";
    $("rp-stampwrap").hidden = true; paper.classList.remove("is-stamped");
    card.hidden = true;
    if (!still && !RM) restart(paper, "is-in");
  }
  function status() { var f = G.errs.filter(function (e) { return e.found; }).length; return "Found " + f + " of " + G.n + ". " + plural(G.ink, "drop", "drops") + " of ink left."; }

  /* ---------------- tapping: a tap that moves more than 8px is a scroll, not a circle ---------------- */
  var down = null;
  textEl.addEventListener("pointerdown", function (e) { down = { x: e.clientX, y: e.clientY, moved: false }; });
  textEl.addEventListener("pointermove", function (e) { if (down && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 8) down.moved = true; });
  textEl.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".rp-w") : null;
    if (!b) return;
    var moved = e.detail !== 0 && down && down.moved;
    down = null;
    if (!moved) tap(+b.getAttribute("data-k"));
  });
  function setFocus(k, move) {
    var old = tokEl(G.focus); if (old) old.setAttribute("tabindex", "-1");
    G.focus = k; var el = tokEl(k);
    if (!el) return;
    el.setAttribute("tabindex", "0");
    if (move) try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); }
  }
  /* roving tabindex: arrows move word to word (up / down by line), Enter or Space circles */
  textEl.addEventListener("keydown", function (e) {
    if (!G) return;
    var k = G.focus, n = G.toks.length, el = tokEl(k), to = null;
    function vis(j, d) { while (j >= 0 && j < n && tokEl(j).classList.contains("is-gone")) j += d; return j >= 0 && j < n ? j : null; }
    if (e.key === "ArrowRight") to = vis(k + 1, 1);
    else if (e.key === "ArrowLeft") to = vis(k - 1, -1);
    else if (e.key === "Home") to = vis(0, 1);
    else if (e.key === "End") to = vis(n - 1, -1);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      var r = el.getBoundingClientRect(), d = e.key === "ArrowDown" ? 1 : -1, best = null, bd = 1e9, lineY = null;
      for (var j = k + d; j >= 0 && j < n; j += d) {
        var q = tokEl(j); if (q.classList.contains("is-gone")) continue;
        var qr = q.getBoundingClientRect();
        if (Math.abs(qr.top - r.top) < r.height * .5) continue;
        if (lineY === null) lineY = qr.top;
        if (Math.abs(qr.top - lineY) > r.height * .5) break;
        var dx = Math.abs(qr.left + qr.width / 2 - (r.left + r.width / 2));
        if (dx < bd) { bd = dx; best = j; }
      }
      to = best;
    } else return;
    e.preventDefault();
    if (to !== null) setFocus(to, true);
  });
  function tap(k) {
    if (!G || G.over || G.busy || G.review || G.view !== "marked") return;
    setFocus(k);
    var t = G.toks[k];
    if (t.e) {
      var er = G.errs[t.e - 1];
      if (er.found) { say("Already circled. " + status()); return; }
      found(er, t.alt);
    } else {
      if (G.checked[k]) { say("Already checked: that word is fine. " + status()); return; }
      wrong(k);
    }
  }
  function markShift(toks) {
    var b = lineBoxes(toks)[0], shift = 0;
    if (!b) return 0;
    G.marks.forEach(function (m) {
      if (m.type !== "mark") return;
      var o = lineBoxes(m.toks)[0];
      if (o && Math.abs(o.y - b.y) < b.h * .5) shift += 21;
    });
    return shift;
  }
  function wrong(k) {
    G.checked[k] = true; tokEl(k).classList.add("is-checked");
    addMark({ type: "loop", toks: [k], smudge: true });
    G.ink -= 1; G.spilled += 1;
    spillDrop(); hud();
    say("Not a mistake: the ink smudges. " + plural(G.ink, "drop", "drops") + " of ink left.");
    if (G.ink <= 0) { G.busy = true; later(function () { endRound("ink"); }, 1000); }
  }
  function found(er, viaAlt) {
    er.found = true; er.outcome = 1;
    er.main.concat(er.alt).forEach(function (j) { tokEl(j).classList.add("is-found"); });
    addMark({ type: "loop", toks: er.main });
    if (viaAlt && er.alt.length) addMark({ type: "loop", toks: er.alt, alt: true });
    addMark({ type: "mark", toks: er.main, e: er.i, label: cat(er.e).mark, shift: markShift(er.main) });
    hud();
    say("Found one: " + cat(er.e).label + ". " + status() + " Now pick the fix.");
    later(function () { openCard(er); }, 380);
  }

  /* ---------------- the fix card ---------------- */
  var cardOpts = $("rp-card-opts"), cardMsg = $("rp-card-msg");
  function openCard(er) {
    G.busy = true; G.cardFor = er.i;
    var c = cat(er.e);
    $("rp-card-cat").innerHTML = "<b>" + esc(c.mark) + "</b> " + esc(c.label);
    cardOpts.innerHTML = er.opts.opts.map(function (o, j) {
      return '<button type="button" class="rp-opt" data-j="' + j + '"><span class="rp-opt__k" aria-hidden="true">' + "ABC"[j] + "</span>" + esc(typo(o)) + "</button>";
    }).join("");
    cardMsg.textContent = "";
    card.hidden = false; placeCard(er.i);
    var first = cardOpts.querySelector(".rp-opt");
    try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
    var cr = card.getBoundingClientRect();
    if (cr.bottom > W.innerHeight - 8 || cr.top < 60) card.scrollIntoView({ block: "nearest", behavior: RM ? "auto" : "smooth" });
  }
  function placeCard(i) {
    var er = G.errs[i], b = lineBoxes(er.main)[0], wrap = $("rp-paperwrap");
    if (!b) return;
    var wr = wrap.getBoundingClientRect(), br = body.getBoundingClientRect();
    var cw = card.offsetWidth, cx = (br.left - wr.left) + b.x + b.w / 2;
    var left = Math.max(4, Math.min(wrap.clientWidth - cw - 4, cx - cw / 2));
    card.style.left = left + "px"; card.style.top = ((br.top - wr.top) + b.y + b.h + 14) + "px";
    card.style.setProperty("--ax", Math.max(16, Math.min(cw - 16, cx - left)) + "px");
  }
  cardOpts.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".rp-opt") : null;
    if (b) pick(+b.getAttribute("data-j"));
  });
  card.addEventListener("keydown", function (e) {
    var opts = cardOpts.querySelectorAll(".rp-opt"), i = Array.prototype.indexOf.call(opts, doc.activeElement);
    var keymap = { "1": 0, "2": 1, "3": 2, a: 0, b: 1, c: 2 };
    if (e.key.toLowerCase() in keymap && !opts[0].disabled) { e.preventDefault(); pick(keymap[e.key.toLowerCase()]); return; }
    if (e.key === "Tab" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var d = (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) ? -1 : 1;
      opts[(i + d + opts.length) % opts.length].focus();
    }
  });
  function pick(j) {
    var er = G.errs[G.cardFor];
    if (!er || er.picked) return;
    er.picked = true;
    var right = j === er.opts.right, btns = cardOpts.querySelectorAll(".rp-opt");
    er.outcome = right ? 2 : 1;
    each(btns, function (b, k) { b.disabled = true; if (k === er.opts.right) b.classList.add("is-right"); else if (k === j) b.classList.add("is-wrong"); });
    cardMsg.textContent = right ? "Clean fix." : "Not quite. It should read “" + typo(er.e.fix) + "”.";
    addMark({ type: "strike", toks: er.main });
    addMark({ type: "fix", toks: er.main, text: er.e.fix, ed: !right });
    desk.classList.add("is-writing"); setTimeout(function () { desk.classList.remove("is-writing"); }, 900);
    hud();
    say((right ? "Clean fix: " : "Not quite. The fix is ") + typo(er.e.fix) + ". " + status());
    later(closeCard, right ? 1000 : 1700);
  }
  function closeCard() {
    card.hidden = true; G.cardFor = null; G.busy = false;
    var el = tokEl(G.focus); if (el) try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    if (G.errs.every(function (e) { return e.found; })) endRound("all");
  }

  /* ---------------- "I'm done": a second tap confirms ---------------- */
  var doneBtn = $("rp-done"), sureT = null;
  doneBtn.addEventListener("click", function () {
    if (!G || G.over || G.busy) return;
    if (!doneBtn.classList.contains("is-sure")) {
      doneBtn.classList.add("is-sure"); doneBtn.textContent = "Reveal the page?";
      clearTimeout(sureT); sureT = setTimeout(function () { doneBtn.classList.remove("is-sure"); doneBtn.textContent = "I’m done"; }, 4000);
      return;
    }
    clearTimeout(sureT); endRound("done");
  });

  /* ---------------- the reveal: the editor's marks, the page re-sets clean, the stamp ---------------- */
  function editorMarks(er) {
    addMark({ type: "ed", toks: er.main });
    addMark({ type: "miss", toks: er.main });
    addMark({ type: "mark", toks: er.main, e: er.i, label: cat(er.e).mark, ed: true, shift: markShift(er.main) });
    addMark({ type: "strike", toks: er.main, ed: true });
    addMark({ type: "fix", toks: er.main, text: er.e.fix, ed: true });
  }
  function endRound(why) {
    if (G.over) return;
    G.over = true; G.busy = true; card.hidden = true; G.cardFor = null;
    doneBtn.hidden = true; textEl.classList.add("is-locked");
    var missed = G.errs.filter(function (e) { return !e.found; });
    say((why === "ink" ? "Out of ink. " : why === "all" ? "All five found. " : "Round over. ") +
        (missed.length ? "The editor marks the " + plural(missed.length, "one", "ones") + " you missed." : ""));
    hud();
    missed.forEach(function (er, j) { later(function () { editorMarks(er); hud(); }, 450 + j * 700); });
    later(finishRound, 450 + missed.length * 700 + (missed.length ? 1100 : 500));
  }
  function finishRound() {
    var outcomes = G.errs.map(function (e) { return e.outcome; });
    G.result = E.score(outcomes, G.spilled);
    G.code = E.encode(G.page, outcomes, G.spilled);
    store({ page: G.page, o: outcomes, sp: G.spilled, d: G.daily, at: G.daily ? D.today.date : null, pid: G.pz.id,
            cats: G.errs.map(function (e) { return e.e.cat; }), code: G.code });
    resetClean(function () {
      stampIt(false);
      later(function () { showAfter(true); }, 900);
    });
  }
  function resetClean(done) {
    ink.classList.add("is-faded"); hand.classList.add("is-faded");
    later(function () {
      G.view = "clean"; renderText("clean"); ink.innerHTML = ""; hand.innerHTML = "";
      ink.classList.remove("is-faded"); hand.classList.remove("is-faded");
      if (!RM) restart(textEl, "is-resetting");
      later(function () { textEl.classList.remove("is-resetting"); done(); }, G.toks.length * 16 + 520);
    }, 650);
  }
  function stampText(g) { return g.name.toUpperCase(); }
  function stampIt(still) {
    var w = $("rp-stampwrap"), r = G.result, name = stampText(r.grade);
    var fs = Math.min(30, 236 / (name.length * .7));
    each(w.querySelectorAll(".rp-stampsvg__k"), function (t) { t.textContent = "PAGE " + G.page + " · THE RED PEN"; });
    each(w.querySelectorAll(".rp-stampsvg__g"), function (t) { t.textContent = name; t.setAttribute("font-size", fs.toFixed(1)); t.style.fontSize = fs.toFixed(1) + "px"; });
    each(w.querySelectorAll(".rp-stampsvg__s"), function (t) { t.textContent = r.points + " OF " + r.max; });
    $("rp-spotless").hidden = !r.spotless;
    w.hidden = false; paper.classList.add("is-stamped");
    w.classList.toggle("is-still", !!(still || RM));
    if (!still && !RM) { restart(w, "is-on"); restart(paper, "is-thud"); } else w.classList.add("is-on");
  }
  /* "Show the marks" / "Show the clean page" */
  var toggle = $("rp-toggle");
  toggle.addEventListener("click", function () {
    if (!G || !G.over) return;
    G.view = G.view === "clean" ? "marked" : "clean";
    renderText(G.view); redraw();
    toggle.textContent = G.view === "clean" ? "Show the marks" : "Show the clean page";
    toggle.setAttribute("aria-pressed", G.view === "marked" ? "true" : "false");
  });

  /* ---------------- after the reveal ---------------- */
  function printed(er) { return er.main.map(function (j) { return G.toks[j].core; }).join(" "); }
  function notes() {
    $("rp-notes").innerHTML = G.errs.map(function (er, k) {
      var c = cat(er.e), st = er.outcome === 2 ? ["is-clean", "Clean fix"] : er.outcome === 1 ? ["is-found", "Found, editor’s fix"] : ["is-missed", "Missed"];
      return '<li class="rp-note ' + st[0] + '" style="--k:' + k + '"><span class="rp-note__mk" aria-hidden="true">' + esc(c.mark) + "</span>" +
        '<p class="rp-note__top"><span>' + (k + 1) + ". " + esc(c.label) + '</span><span class="rp-note__st">' + st[1] + "</span></p>" +
        '<p class="rp-note__fix"><s>' + esc(typo(printed(er))) + "</s> → <b>" + esc(typo(er.e.fix)) + "</b></p>" +
        '<p class="rp-note__t">' + esc(typo(er.e.note)) + "</p></li>";
    }).join("");
  }
  function outs() { return G.errs.map(function (e) { return e.outcome; }); }
  function shareText() {
    var r = G.result;
    return "The Red Pen · Page " + G.page + "\n" + E.shareMarks(outs()) + "  " + r.found + "/" + G.n + " found · " +
      plural(r.clean, "clean fix", "clean fixes") + "\n" + r.grade.name + "\n" + (P.host || location.host) + "/red-pen";
  }
  function resultURL() { return location.origin + (P.result_base || "/red-pen/r/") + G.code; }
  function results() {
    var r = G.result, st = [r.found + "/" + G.n + " found", plural(r.clean, "clean fix", "clean fixes"), r.points + " of " + r.max + " points"];
    $("rp-result-k").textContent = (G.daily ? "Your grade · Page " : "Archive · Page ") + G.page;
    $("rp-grade-h").textContent = r.grade.name;
    $("rp-grade-line").textContent = r.grade.line;
    $("rp-stats").innerHTML = st.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
      (G.spilled ? '<li class="is-amber">' + plural(G.spilled, "drop", "drops") + " spilled</li>" : "") +
      (r.spotless ? '<li class="is-amber">' + esc(C.spotless) + "</li>" : "");
    $("rp-share-text").textContent = shareText();
  }
  /* pages in a row: daily pages only; one missed day per Mon-Sun week is a rest day */
  function dayOf(p) { var l = C.launch.split("-"); return Date.UTC(+l[0], +l[1] - 1, +l[2]) + (p - 1) * 864e5; }
  function weekOf(p) { var d = dayOf(p), dow = (new Date(d).getUTCDay() + 6) % 7; return d - dow * 864e5; }
  function streak() {
    var plays = load().plays, today = D.today.page, p = plays[today] && plays[today].d ? today : today - 1;
    var seq = [], used = {}, count = 0;
    while (p >= 1) {
      var rec = plays[p];
      if (rec && rec.d) { seq.unshift("p"); count++; p--; continue; }
      var wk = weekOf(p);
      if (!used[wk]) { used[wk] = true; seq.unshift("r"); p--; continue; }
      break;
    }
    while (seq.length && seq[0] === "r") seq.shift();
    return { count: count, seq: seq, rests: seq.filter(function (s) { return s === "r"; }).length };
  }
  function habit(fresh) {
    var s = streak(), stack = $("rp-stack"), shown = s.seq.slice(-12);
    stack.innerHTML = shown.map(function (x, k) {
      return '<span class="rp-sheet' + (x === "r" ? " is-rest" : "") + (fresh && G.daily && k === shown.length - 1 ? " is-new" : "") + '" style="--k:' + k + '"></span>';
    }).join("");
    stack.style.height = (34 + Math.min(12, shown.length) * 3.4) + "px";
    $("rp-streak-n").textContent = s.count;
    $("rp-streak-l").textContent = s.count === 1 ? "page in a row" : "pages in a row";
    $("rp-streak-sub").textContent = s.rests ? plural(s.rests, "rest day", "rest days") + " kept it going: one missed day a week doesn’t break it." :
      (G.daily ? "One missed day a week is a rest day, not a reset." : "Past pages don’t count towards it.");
    var b = blindSpot(), bl = $("rp-blind"), bs = $("rp-blind-sub");
    if (!b) { bl.textContent = "None today"; bs.textContent = "You found every mistake on this page."; }
    else {
      var c = C.categories[b.cat] || { label: b.cat, mark: "" };
      bl.textContent = c.label + " (" + c.mark + ")";
      bs.textContent = b.from === "history" ? "You’ve found " + b.found + " of the " + b.seen + " " + c.label.toLowerCase() + " mistakes you’ve seen." :
        "From today’s page: you missed " + (b.n === 1 ? "a " + c.label.toLowerCase() + " mistake" : b.n + " " + c.label.toLowerCase() + " mistakes") + ". It gets sharper the more you play.";
    }
    G.blind = b;
    $("rp-past-open").hidden = !D.archive.length;
  }
  function blindSpot() {
    var plays = load().plays, stat = {};
    Object.keys(plays).forEach(function (k) {
      var r = plays[k];
      (r.cats || []).forEach(function (c, i) { stat[c] = stat[c] || [0, 0]; stat[c][0]++; if ((r.o || [])[i] >= 1) stat[c][1]++; });
    });
    var q = Object.keys(stat).filter(function (c) { return stat[c][0] >= 3; });
    if (q.length) {
      q.sort(function (a, b) { return (stat[a][1] / stat[a][0]) - (stat[b][1] / stat[b][0]) || stat[b][0] - stat[a][0]; });
      return { cat: q[0], seen: stat[q[0]][0], found: stat[q[0]][1], from: "history" };
    }
    var miss = {}, order = [];
    G.errs.forEach(function (e) { if (!e.found) { if (!miss[e.e.cat]) order.push(e.e.cat); miss[e.e.cat] = (miss[e.e.cat] || 0) + 1; } });
    if (!order.length) return null;
    order.sort(function (a, b) { return miss[b] - miss[a]; });
    return { cat: order[0], n: miss[order[0]], from: "today" };
  }
  function countdown() {
    var ms = D.today.next_at - Date.now(), el = $("rp-next");
    if (ms <= 0) { el.innerHTML = 'A new page is ready. <a href="/red-pen">Play it</a>'; return; }
    var h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    el.textContent = "Next page in " + (h ? h + "h " : "") + m + "m";
  }
  function showAfter(fresh) {
    notes(); results(); habit(fresh);
    after.hidden = false;
    drawCards();
    if (fresh) {
      var h = $("rp-grade-h");
      later(function () { after.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" }); try { h.focus({ preventScroll: true }); } catch (e) { } }, 300);
      var res = doc.querySelector(".rp-result"); if (!RM) restart(res, "is-in");
      say("Your grade: " + G.result.grade.name + ". " + G.result.found + " of " + G.n + " found, " + plural(G.result.clean, "clean fix", "clean fixes") + ".");
    }
    toggle.textContent = G.view === "clean" ? "Show the marks" : "Show the clean page";
    toggle.setAttribute("aria-pressed", G.view === "marked" ? "true" : "false");
  }

  /* ---------------- share: text, link, a story image ---------------- */
  function status2(t) { $("rp-share-status").textContent = t; }
  function copy(text, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { status2(ok); }, function () { status2(text); });
    else status2(text);
  }
  $("rp-copy").addEventListener("click", function () { copy(shareText(), "Copied. Paste it anywhere."); });
  $("rp-share-go").addEventListener("click", function () {
    if (navigator.share) navigator.share({ title: "The Red Pen", text: shareText(), url: resultURL() }).catch(function () {});
    else copy(shareText() + "\n" + resultURL(), "Copied, with a link to your result.");
  });
  $("rp-save-img").addEventListener("click", function () {
    var cv = $("rp-story");
    cv.toBlob(function (b) {
      if (!b) return;
      var u = URL.createObjectURL(b), a = doc.createElement("a");
      a.href = u; a.download = "red-pen-page-" + G.page + ".png"; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      status2("Saved red-pen-page-" + G.page + ".png");
    }, "image/png");
  });

  /* ---------------- talk to an editor (after the reveal only; never blocks play) ---------------- */
  var form = $("rp-form"), errEl = $("rp-err"), goBtn = $("rp-go");
  function attribution(p) {
    if (W.ZealAttr && W.ZealAttr.fields) { var f = W.ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; }
    return p;
  }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!G || !G.result) return;
    var name = $("rp-name").value.trim(), email = $("rp-email").value.trim(), stage = $("rp-stage").value;
    var digits = $("rp-phone").value.replace(/\D/g, "").replace(/^0+/, ""), words = $("rp-words").value.replace(/[^\d]/g, "");
    if (!name) { errEl.textContent = "Please add your name."; $("rp-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("rp-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("rp-email").focus(); return; }
    if (!stage) { errEl.textContent = "Please tell us where your book is."; $("rp-stage").focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    var st = C.stages.filter(function (s) { return s.key === stage; })[0], hot = C.hot_stages.indexOf(stage) >= 0;
    var b = G.blind, bc = b ? (C.categories[b.cat] || { label: b.cat }).label : "none";
    var msg = ("Red Pen p" + G.page + (G.daily ? "" : " (archive)") + " | " + G.result.grade.name + " " + G.result.points + "/" + G.result.max +
      " | blind spot: " + bc + " | stage: " + st.label + (words ? " | " + Number(words).toLocaleString("en-US") + " words" : "") +
      (hot ? " | HOT: " + st.label.toLowerCase() : "")).slice(0, 250);
    var payload = attribution({ name: name, phone: $("rp-cc").value + digits, email: email, page: "red-pen", form_type: "game_red_pen",
      magnet: "The Red Pen: talk to an editor", segment: hot ? "B" : "D", message: msg });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; return; }
        var done = doc.createElement("p"); done.className = "rp-form__done"; done.setAttribute("role", "status");
        done.textContent = "Thanks, " + name.split(" ")[0] + ". An editor will call you to talk it through.";
        form.appendChild(done); form.classList.add("is-sent");
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  /* ---------------- a page already played: the result, and the page with the editor's marks ---------------- */
  function review(rec, pz, page, daily) {
    newRound(pz, page, daily);
    G.over = true; G.review = true; G.view = "marked";
    rec.o.forEach(function (o, i) { var er = G.errs[i]; er.outcome = o; er.found = o >= 1; er.picked = true; });
    G.spilled = rec.sp; G.ink = Math.max(0, G.inkMax - rec.sp);
    G.result = E.score(rec.o, rec.sp); G.code = E.encode(page, rec.o, rec.sp);
    show(true);
    G.errs.forEach(function (er) {
      if (er.found) {
        G.marks.push({ type: "loop", toks: er.main }, { type: "mark", toks: er.main, e: er.i, label: cat(er.e).mark, shift: 0 },
                     { type: "strike", toks: er.main }, { type: "fix", toks: er.main, text: er.e.fix, ed: er.outcome === 1 });
      } else {
        G.marks.push({ type: "ed", toks: er.main }, { type: "miss", toks: er.main }, { type: "mark", toks: er.main, e: er.i, label: cat(er.e).mark, ed: true, shift: 0 },
                     { type: "strike", toks: er.main, ed: true }, { type: "fix", toks: er.main, text: er.e.fix, ed: true });
      }
    });
    G.marks.forEach(function (m) { if (m.type === "mark") m.shift = 0; });
    var seen = [];
    G.marks.forEach(function (m) {   // keep two marks on one line apart
      if (m.type !== "mark") return;
      var b = lineBoxes(m.toks)[0]; if (!b) return;
      m.shift = seen.filter(function (y) { return Math.abs(y - b.y) < b.h * .5; }).length * 21; seen.push(b.y);
    });
    redraw(); hud(); stampIt(true); showAfter(false);
    mode(daily ? "You’ve played today’s page. Here it is with the editor’s marks." : "You’ve played page " + page + ". Here it is with the editor’s marks.");
  }
  function mode(text, back) {
    modeEl.hidden = !text;
    modeEl.innerHTML = text ? esc(text) + (back ? ' <button type="button" id="rp-back">Back to today’s page</button>' : "") : "";
    var bk = $("rp-back"); if (bk) bk.addEventListener("click", goToday);
  }

  /* ---------------- past pages (inside the game; they never count towards the streak) ---------------- */
  var arch = $("rp-archive");
  function archiveList() {
    var plays = load().plays;
    $("rp-archive-list").innerHTML = D.archive.map(function (a) {
      var rec = plays[a.page], s = rec && rec.o ? E.score(rec.o, rec.sp).grade.name : "Play";
      return '<li><button type="button" class="rp-arc" data-page="' + a.page + '"><span class="rp-arc__n">' + a.page + '</span><span><span class="rp-arc__t">' +
        esc(typo(a.title)) + '</span><span class="rp-arc__m">' + esc(a.genre) + " · " + esc(a.level) + '</span></span><span class="rp-arc__s">' + esc(s) + "</span></button></li>";
    }).join("");
  }
  function openArchive() {
    archiveList(); arch.hidden = false;
    arch.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
    try { $("rp-archive-h").focus({ preventScroll: true }); } catch (e) { }
  }
  $("rp-past-open").addEventListener("click", openArchive);
  var po2 = $("rp-past-open2"); if (po2) { po2.hidden = !D.archive.length; po2.addEventListener("click", openArchive); }
  $("rp-past-close").addEventListener("click", function () { arch.hidden = true; goToday(); });
  $("rp-archive-list").addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".rp-arc") : null;
    if (!b) return;
    var n = +b.getAttribute("data-page");
    fetch((P.api || "/red-pen/api/page/") + n).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      arch.hidden = true;
      openPage(d.puzzle, n, false);
    });
  });
  function swap(fn) {
    if (RM) { fn(); return; }
    restart(paper, "is-out");
    setTimeout(function () { paper.classList.remove("is-out"); fn(); }, 430);
  }
  function openPage(pz, page, daily) {
    var rec = load().plays[page];
    var valid = rec && rec.o && rec.o.length === pz.errors.length && rec.pid === pz.id;
    swap(function () {
      after.hidden = true;
      desk.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
      if (valid && (daily ? rec.d : true)) { review(rec, pz, page, daily); if (!daily) mode("You’ve played page " + page + ". Here it is with the editor’s marks.", true); }
      else {
        newRound(pz, page, daily); show(false);
        mode(daily ? "" : "Page " + page + " from the archive. It doesn’t count towards your pages in a row.", !daily);
        say("Page " + page + ", " + typo(pz.title) + ". " + G.n + " mistakes on this page. " + plural(G.ink, "drop", "drops") + " of ink.");
      }
    });
  }
  function goToday() { openPage(D.puzzle, D.today.page, true); }

  /* ---------------- cards on canvas: never the page's words, so nothing is spoiled ---------------- */
  var K = { green: "#064530", deep: "#04301F", ink: "#C42A29", amber: "#EF9A10", ed: "#D98A0B", amberInk: "#8C5300", cream: "#FAF9F5",
            paper: "#FFFDF8", desk1: "#F3E7D6", desk2: "#E6D3BB", charcoal: "#282828", muted: "#5F5A52", g200: "#C9D6CD", stamp: "#0A5A3F" };
  function font(w, px, fam, it) { return (it ? "italic " : "") + w + " " + px + "px " + (fam === "d" ? "Lora, Georgia, serif" : fam === "h" ? "Caveat, Lora, serif" : "Hind, Arial, sans-serif"); }
  function spaced(ctx, px) { if ("letterSpacing" in ctx) ctx.letterSpacing = px + "px"; }
  function wrapT(ctx, t, maxW) {
    var ws = String(t).split(" "), lines = [], cur = "";
    ws.forEach(function (w) { var x = cur ? cur + " " + w : w; if (ctx.measureText(x).width > maxW && cur) { lines.push(cur); cur = w; } else cur = x; });
    if (cur) lines.push(cur); return lines;
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function loopOnCtx(ctx, b, seed, color, dashed, lw) {
    var d = loopPath(b, seed), p = new Path2D(d);
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (dashed) ctx.setLineDash([lw * 2.6, lw * 2.4]);
    ctx.stroke(p); ctx.restore();
  }
  /* faux manuscript lines with circled "words": the shape of a marked-up page, none of its text */
  function fauxPage(ctx, x, y, w, h, r, seed, scale) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-.022); ctx.translate(-w / 2, -h / 2);
    ctx.shadowColor = "rgba(2,29,19,.3)"; ctx.shadowBlur = 40 * scale; ctx.shadowOffsetY = 18 * scale;
    ctx.fillStyle = K.paper; ctx.fillRect(0, 0, w, h); ctx.shadowColor = "transparent";
    var m = 70 * scale;
    ctx.strokeStyle = "rgba(196,42,41,.2)"; ctx.lineWidth = 2 * scale; ctx.beginPath(); ctx.moveTo(m, 28 * scale); ctx.lineTo(m, h - 28 * scale); ctx.stroke();
    var rnd = X.mulberry32(seed), rows = [], ly = 70 * scale, lh = 46 * scale;
    while (ly < h - 50 * scale) {
      var lx = m + 26 * scale, words = [];
      while (lx < w - 50 * scale) {
        var ww = (28 + rnd() * 90) * scale;
        if (lx + ww > w - 40 * scale) break;
        words.push({ x: lx, y: ly, w: ww, h: 13 * scale }); lx += ww + 16 * scale;
      }
      rows.push(words); ly += lh;
    }
    ctx.fillStyle = "#DDD5C8";
    rows.forEach(function (ws) { ws.forEach(function (b) { rrect(ctx, b.x, b.y, b.w, b.h, b.h / 2); ctx.fill(); }); });
    var marks = r ? r.outs : [2, 2, 1, 0, 2], used = {}, rn = X.mulberry32(seed + 9);
    marks.forEach(function (o, k) {
      var ri = Math.floor(((k + .3 + rn() * .5) / marks.length) * rows.length * .58), row = rows[Math.min(rows.length - 1, ri)];
      if (!row || !row.length) return;
      var wi = Math.floor(rn() * row.length); if (used[ri + ":" + wi]) wi = (wi + 1) % row.length; used[ri + ":" + wi] = 1;
      var b = row[wi], box = { x: b.x, y: b.y - 6 * scale, w: b.w, h: b.h + 12 * scale };
      if (o >= 1) {
        loopOnCtx(ctx, box, seed + k * 13, K.ink, false, 3.4 * scale);
        ctx.strokeStyle = o === 2 ? K.ink : K.ed; ctx.lineWidth = 3 * scale; ctx.beginPath(); ctx.moveTo(b.x - 3, b.y + b.h / 2); ctx.lineTo(b.x + b.w + 3, b.y + b.h / 2 - 2); ctx.stroke();
        ctx.fillStyle = o === 2 ? K.ink : K.amberInk; ctx.font = font(600, 30 * scale, "h"); ctx.textAlign = "center";
        ctx.fillText(o === 2 ? "fixed" : "fix", b.x + b.w / 2, b.y - 12 * scale);
      } else loopOnCtx(ctx, box, seed + k * 13, K.ed, true, 3.4 * scale);
    });
    ctx.restore();
  }
  function stampOnCtx(ctx, cx, cy, w, top, name, sub, scale) {
    var h = w * 128 / 280;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.16); ctx.globalCompositeOperation = "multiply";
    for (var pass = 0; pass < 2; pass++) {
      ctx.save();
      ctx.globalAlpha = pass ? .85 : .22; if (!pass) { ctx.filter = "blur(" + (3 * scale) + "px)"; }
      ctx.strokeStyle = K.stamp; ctx.fillStyle = K.stamp;
      ctx.lineWidth = 9 * scale; rrect(ctx, -w / 2, -h / 2, w, h, 18 * scale); ctx.stroke();
      ctx.lineWidth = 2.6 * scale; rrect(ctx, -w / 2 + 14 * scale, -h / 2 + 14 * scale, w - 28 * scale, h - 28 * scale, 10 * scale); ctx.stroke();
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.font = font(700, 19 * scale, "b"); spaced(ctx, 4 * scale); ctx.fillText(top, 0, -h / 2 + 52 * scale); spaced(ctx, 0);
      var fs = Math.min(50, 380 / (name.length * .72)) * scale;
      ctx.font = font(700, fs, "d"); ctx.fillText(name, 0, 14 * scale);
      ctx.font = font(700, 21 * scale, "b"); spaced(ctx, 5 * scale); ctx.fillText(sub, 0, h / 2 - 34 * scale); spaced(ctx, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  function markRow(ctx, cx, y, outsArr, r0) {
    var gap = r0 * 3, x = cx - (outsArr.length - 1) * gap / 2;
    outsArr.slice().sort(function (a, b) { return b - a; }).forEach(function (o, k) {
      var px = x + k * gap;
      ctx.save(); ctx.lineWidth = r0 * .22;
      if (o === 2) { ctx.fillStyle = K.ink; ctx.beginPath(); ctx.arc(px, y, r0, 0, Math.PI * 2); ctx.fill(); }
      else if (o === 1) { ctx.strokeStyle = K.ink; ctx.beginPath(); ctx.arc(px, y, r0 * .9, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = K.ink; ctx.beginPath(); ctx.arc(px, y, r0 * .9, Math.PI / 2, Math.PI * 1.5); ctx.fill(); }
      else { ctx.strokeStyle = K.ed; ctx.setLineDash([r0 * .5, r0 * .4]); ctx.beginPath(); ctx.arc(px, y, r0 * .9, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    });
  }
  function cardInfo(r) {   // r: a played round's numbers, or null (the game's own card), or {grade} (a grade card)
    if (!r) return { top: "THE RED PEN", name: "FIVE MISTAKES", sub: "ONE PAGE A DAY", head: "Can you find all five mistakes?", line: "Five hidden mistakes, one page a day. Circle them, fix them, get graded.", outs: null, seed: 11 };
    var g = r.grade, outs2 = r.outs || null;
    return { top: r.page ? "PAGE " + r.page + " · THE RED PEN" : "THE RED PEN", name: g.name.toUpperCase(), sub: r.points != null ? r.points + " OF " + r.max : "DAILY PROOFREADING",
             head: g.name, line: r.page ? r.found + "/" + r.n + " found · " + plural(r.clean, "clean fix", "clean fixes") : g.line, outs: outs2, seed: 101 + (r.page || 0) * 7 + g.min,
             page: r.page, title: r.title, spotless: r.spotless };
  }
  function drawStory(cv, r, host) {
    var ctx = cv.getContext("2d"), Wd = 1080, info = cardInfo(r), g = ctx.createLinearGradient(0, 0, 0, 1920);
    g.addColorStop(0, K.desk1); g.addColorStop(1, K.desk2); ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, 1920);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = K.green; ctx.font = font(600, 46, "b"); spaced(ctx, 12); ctx.fillText("THE RED PEN", Wd / 2, 150); spaced(ctx, 0);
    ctx.fillStyle = K.amberInk; ctx.font = font(500, 44, "d", true);
    ctx.fillText(info.page ? "Page " + info.page + " · " + typo(info.title || "") : "A daily proofreading game", Wd / 2, 222);
    fauxPage(ctx, 110, 300, 860, 1060, { outs: info.outs || [2, 2, 1, 0, 2] }, info.seed, 1);
    stampOnCtx(ctx, 560, 1120, 600, info.top, info.name, info.sub, 1);
    if (info.outs) markRow(ctx, Wd / 2, 1500, info.outs, 26);
    ctx.fillStyle = K.charcoal; ctx.font = font(600, 46, "b");
    wrapT(ctx, info.line, 900).slice(0, 2).forEach(function (t, k) { ctx.fillText(t, Wd / 2, (info.outs ? 1600 : 1520) + k * 58); });
    if (info.spotless) {
      ctx.save(); ctx.strokeStyle = K.ed; ctx.lineWidth = 4; rrect(ctx, Wd / 2 - 170, 1648, 340, 58, 29); ctx.stroke();
      ctx.fillStyle = K.amberInk; ctx.font = font(700, 26, "b"); spaced(ctx, 5); ctx.fillText(C.spotless.toUpperCase(), Wd / 2, 1687); spaced(ctx, 0); ctx.restore();
    }
    ctx.fillStyle = K.green; ctx.fillRect(0, 1740, Wd, 180);
    ctx.fillStyle = K.g200; ctx.font = font(500, 32, "b"); ctx.fillText("Play today’s page at", Wd / 2, 1800);
    ctx.fillStyle = K.amber; ctx.font = font(600, 54, "d"); ctx.fillText((host || P.host || location.host) + "/red-pen", Wd / 2, 1866);
    ctx.fillStyle = K.g200; ctx.font = font(400, 24, "b"); ctx.fillText("Free · a new page every day · no sign-up", Wd / 2, 1902);
  }
  function drawLink(cv, r, host) {
    var ctx = cv.getContext("2d"), info = cardInfo(r), g = ctx.createLinearGradient(0, 0, 1200, 630);
    g.addColorStop(0, K.desk1); g.addColorStop(1, K.desk2); ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 630);
    fauxPage(ctx, 46, 40, 470, 550, { outs: info.outs || [2, 2, 1, 0, 2] }, info.seed, .55);
    stampOnCtx(ctx, 300, 420, 330, info.top, info.name, info.sub, .55);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    var x = 580;
    ctx.fillStyle = K.ink; ctx.font = font(600, 26, "b"); spaced(ctx, 7); ctx.fillText("THE RED PEN", x, 116); spaced(ctx, 0);
    ctx.fillStyle = K.muted; ctx.font = font(500, 28, "b");
    ctx.fillText(info.page ? "Page " + info.page + " · my grade:" : r ? "A daily proofreading game · grade:" : "A daily proofreading game", x, 168);
    ctx.fillStyle = K.green; ctx.font = font(600, r ? 66 : 56, "d");
    var hl = wrapT(ctx, info.head, 570); hl.slice(0, 2).forEach(function (t, k) { ctx.fillText(t, x, 246 + k * 70); });
    var y = 246 + (Math.min(2, hl.length) - 1) * 70;
    if (info.outs) { markRow(ctx, x + 70, y + 66, info.outs, 13); y += 70; }
    ctx.fillStyle = K.charcoal; ctx.font = font(600, 30, "b");
    wrapT(ctx, info.line, 570).slice(0, 2).forEach(function (t, k) { ctx.fillText(t, x, y + 78 + k * 40); });
    ctx.fillStyle = K.muted; ctx.font = font(500, 23, "b"); ctx.fillText("Free · a new page every day · no sign-up", x, 520);
    ctx.fillStyle = K.amberInk; ctx.font = font(600, 34, "d"); ctx.fillText((host || P.host || location.host) + "/red-pen", x, 566);
  }
  function fontsReady() {
    if (!doc.fonts || !doc.fonts.load) return Promise.resolve();
    return Promise.all(["600 40px Lora", "700 40px Lora", "italic 500 40px Lora", "400 30px Hind", "600 30px Hind", "700 30px Hind", "600 30px Caveat"]
      .map(function (f) { return doc.fonts.load(f).catch(function () {}); }));
  }
  function roundInfo() {
    var r = G.result;
    return { page: G.page, title: G.pz.title, grade: r.grade, points: r.points, max: r.max, found: r.found, clean: r.clean, n: G.n, spotless: r.spotless, outs: outs() };
  }
  function drawCards() { return fontsReady().then(function () { drawStory($("rp-story"), roundInfo()); }); }

  /* ---------------- boot ---------------- */
  (function boot() {
    var rec = load().plays[D.today.page];
    var valid = rec && rec.d && rec.o && rec.o.length === D.puzzle.errors.length && rec.pid === D.puzzle.id;
    if (valid) review(rec, D.puzzle, D.today.page, true);
    else { newRound(D.puzzle, D.today.page, true); show(false); }
    countdown(); setInterval(countdown, 30000);
    if (po2) po2.hidden = !D.archive.length;
  })();

  /* For the OG-image build script and QA. */
  W.RedPen = {
    engine: E, state: function () { return G; },
    renderCard: function (kind, r, host) {
      var cv = doc.createElement("canvas"); cv.width = kind === "story" ? 1080 : 1200; cv.height = kind === "story" ? 1920 : 630;
      return fontsReady().then(function () { (kind === "story" ? drawStory : drawLink)(cv, r, host); return cv.toDataURL("image/png"); });
    }
  };
})();
