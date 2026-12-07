/* First Line: the game UI (/first-line). Vanilla JS, no libraries.
 * Rules: first-line-engine.js (twin of portal/game_first_line.py). Today's line: the #fl-data
 * island; past pages: /first-line/api/page/<n>. Pages in a row, your ear and the proof history
 * live on this device only (localStorage, every access wrapped).
 * Letterpress: tiles fly with FLIP (~240ms, a slight arc), an ink roller sweeps the stick on
 * every proof, set tiles take an inked bite and a lock mark, joined pairs get a ligature arc,
 * and on a solve the sheet is pressed, the book's cover swings open, the editor's note writes
 * itself in and the grade stamps. Reduced motion: no flights, sweeps or 3D; short fades only. */
(function () {
  "use strict";
  var doc = document, W = window;
  function $(id) { return doc.getElementById(id); }
  function each(l, f) { Array.prototype.forEach.call(l, f); }
  var dataEl = $("fl-data");
  if (!dataEl || !W.FirstLineEngine) return;
  var D = JSON.parse(dataEl.textContent), F = W.FirstLineEngine, C = D.config, E = F.make(C), P = D.page || {};
  var RM = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var desk = $("fl-desk"), jacketWrap = $("fl-jacketwrap"), play = $("fl-play"), stick = $("fl-stick"), paper = stick.querySelector(".fl-stick__paper");
  var slotsEl = $("fl-slots"), caseEl = $("fl-case"), arcs = $("fl-arcs"), roller = $("fl-roller"), platen = $("fl-platen");
  var pullBtn = $("fl-pull"), clearBtn = $("fl-clear"), hint = $("fl-hint"), live = $("fl-live"), after = $("fl-after"), modeEl = $("fl-mode");
  var bookWrap = $("fl-bookwrap"), bk = $("fl-bk"), cover = $("fl-cover");
  var SVGNS = "http://www.w3.org/2000/svg", KEY = "zeal-firstline-v1";
  var G = null, tileEls = [], cells = [], cellOf = [];

  /* ---------------- helpers ---------------- */
  function typo(s) { return String(s == null ? "" : s).replace(/'/g, "’"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function later(fn, ms) { return setTimeout(fn, RM ? 0 : ms); }
  function say(t) { live.textContent = ""; setTimeout(function () { live.textContent = t; }, 50); }
  function restart(el, cls) { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function hookOf(code) { return C.hooks[code] || { label: code, line: "" }; }
  function focusEl(el) { if (el) try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }

  /* ---------------- this device's history (never required) ---------------- */
  function load() {
    try { var s = JSON.parse(W.localStorage.getItem(KEY) || "null"); if (s && s.plays) return s; } catch (e) { /* storage blocked */ }
    return { v: 1, plays: {} };
  }
  function store(rec) {
    var s = load(); s.plays[String(rec.page)] = rec;
    try { W.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* the game works without it */ }
  }

  /* ---------------- covers: generated from the genre and the title ---------------- */
  function coverHTML(pz, page, extraCls) {
    return '<div class="fl-cv ' + (extraCls || "") + '" data-genre="' + esc(String(pz.genre).toLowerCase()) + '">' +
      '<span class="fl-cv__frame"></span><span class="fl-cv__band"></span>' +
      '<p class="fl-cv__k">First Line &middot; Page ' + page + "</p>" +
      '<p class="fl-cv__t">' + esc(typo(pz.title)) + "</p>" +
      '<p class="fl-cv__g">' + esc(pz.genre) + "</p></div>";
  }

  /* ---------------- the jacket ---------------- */
  function showJacket(pz, page, daily) {
    play.hidden = true; bookWrap.hidden = true; after.hidden = true;
    jacketWrap.hidden = false; jacketWrap.classList.remove("is-out");
    var lv = pz.level, n = F.tiles(pz).tiles.length;
    jacketWrap.innerHTML = '<div class="fl-jacket">' +
      coverHTML(pz, page, "fl-jacket__cover").replace('class="fl-cv fl-jacket__cover"', 'class="fl-cv fl-jacket__cover" aria-hidden="true"') +
      '<div class="fl-jacket__copy">' +
        '<p class="fl-jacket__page" style="--k:0">Page ' + page + (daily ? "" : " &middot; from the archive") + "</p>" +
        '<h2 class="fl-jacket__title" style="--k:1">' + esc(typo(pz.title)) + "</h2>" +
        '<p class="fl-jacket__meta" style="--k:2">' + esc(pz.genre) + " &middot; " + esc(lv) + " &middot; " + n + " tiles</p>" +
        '<p class="fl-jacket__teaser" style="--k:3">' + esc(typo(pz.teaser)) + "</p>" +
        '<p class="fl-jacket__go" style="--k:4"><button class="z-btn z-btn--lg" type="button" id="fl-start"><span>Set the line</span></button></p>' +
        '<p class="fl-jacket__how" style="--k:5">Six proofs. Moving tiles is free; only proofs count.</p>' +
      "</div></div>";
    var j = jacketWrap.querySelector(".fl-jacket");
    if (!RM) restart(j, "is-in");
    $("fl-start").addEventListener("click", function () { begin(); });
  }

  /* ---------------- the round ---------------- */
  function newRound(pz, page, daily) {
    var T = F.tiles(pz), n = T.tiles.length;
    G = { pz: pz, page: page, daily: daily, tl: T.tiles, end: T.end, n: n, tg: F.targets(pz), order: F.shuffle(pz),
          slots: [], loc: [], pins: [], pinned: [], lifted: null, proofs: [], joined: [],
          over: false, solved: false, target: 0, busy: false, review: false };
    for (var i = 0; i < n; i++) { G.slots.push(null); G.loc.push(-1); G.pins.push(null); G.pinned.push(false); }
    return G;
  }
  function hole(s) {
    var b = doc.createElement("button");
    b.type = "button"; b.className = "fl-hole"; b.setAttribute("data-s", s); b.tabIndex = -1;
    b.setAttribute("aria-label", "Empty slot " + (s + 1));
    return b;
  }
  function slotEl(s) { return slotsEl.children[s]; }
  function build() {
    slotsEl.innerHTML = ""; caseEl.innerHTML = ""; arcs.innerHTML = "";
    for (var s = 0; s < G.n; s++) {
      var sl = doc.createElement("span"); sl.className = "fl-slot"; sl.setAttribute("data-s", s);
      sl.appendChild(hole(s)); slotsEl.appendChild(sl);
    }
    var end = doc.createElement("span"); end.className = "fl-end"; end.setAttribute("aria-hidden", "true"); end.textContent = G.end;
    slotsEl.appendChild(end);
    tileEls = G.tl.map(function (text, t) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "fl-tile"; b.setAttribute("data-t", t); b.tabIndex = -1;
      b.innerHTML = '<span class="fl-tile__t"></span>';
      return b;
    });
    cells = []; cellOf = [];
    G.order.forEach(function (t, j) {
      var c = doc.createElement("span"); c.className = "fl-cell"; c.setAttribute("data-c", j);
      c.appendChild(tileEls[t]); caseEl.appendChild(c); cells.push(c); cellOf[t] = j;
    });
    texts();
    // the case keeps its shape when tiles leave; the stick reserves the room the full line needs
    cells.forEach(function (c) { c.style.minWidth = c.offsetWidth + "px"; });
    slotsEl.style.minHeight = "";
    G.tl.forEach(function (_, t) { slotEl(t).replaceChildren(tileEls[t]); });
    texts();
    var full = slotsEl.offsetHeight;
    G.tl.forEach(function (_, t) { cells[cellOf[t]].appendChild(tileEls[t]); slotEl(t).replaceChildren(hole(t)); });
    texts();
    slotsEl.style.minHeight = (full + 6) + "px";
    roving(firstCaseTile());
  }
  /* tile text: slot 1 always reads with a capital; labels say where a tile is and whether it is set */
  function texts() {
    tileEls.forEach(function (el, t) {
      var s = G.loc[t], txt = typo(F.display(G.tl[t], s === 0 ? 0 : 1));
      el.firstChild.textContent = txt;
      el.setAttribute("aria-label", txt + (s < 0 ? ", in the case" : ", slot " + (s + 1) + (G.pinned[s] ? ", set" : "") + (G.lifted === t ? ", lifted" : "")) +
        (s >= 0 && joinedWith(t) ? ", joined to its neighbour" : ""));
      el.classList.toggle("is-lifted", G.lifted === t);
      el.setAttribute("aria-pressed", G.lifted === t ? "true" : "false");
    });
  }
  function joinedWith(t) { return G.joined.some(function (p) { return (p[0] === t || p[1] === t) && adjacent(p); }); }
  function adjacent(p) { return G.loc[p[0]] >= 0 && G.loc[p[1]] === G.loc[p[0]] + 1; }
  function full() { return G.slots.every(function (t) { return t !== null; }); }
  function firstEmpty() { for (var s = 0; s < G.n; s++) if (G.slots[s] === null) return s; return -1; }
  function firstCaseTile() { for (var j = 0; j < cells.length; j++) { var t = cells[j].querySelector(".fl-tile"); if (t) return t; } return null; }

  /* ---------------- FLIP: measure, change the DOM, fly every tile that moved ---------------- */
  function flip(mutate, opt) {
    opt = opt || {};
    var before = tileEls.map(function (el) { return el.getBoundingClientRect(); });
    mutate();
    texts();
    after2();
    if (RM) return;
    tileEls.forEach(function (el, t) {
      var a = (opt.from && opt.t === t) ? opt.from : before[t], b = el.getBoundingClientRect();
      var dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      var moved = (opt.moved || []).indexOf(t) >= 0, d = Math.sqrt(dx * dx + dy * dy), lift = moved ? Math.min(30, 8 + d * .08) : 0;
      var frames = [{ transform: "translate(" + dx + "px," + dy + "px)" }];
      if (moved) frames.push({ transform: "translate(" + (dx / 2) + "px," + (dy / 2 - lift) + "px) scale(1.05)", offset: .5 });
      frames.push({ transform: "none" });
      el.style.zIndex = moved ? 6 : 2;
      var an = el.animate(frames, { duration: moved ? 240 : 200, easing: "cubic-bezier(.3,.7,.25,1)" });
      an.onfinish = an.oncancel = function () { el.style.zIndex = ""; };
    });
  }
  /* bookkeeping after any move: the pull button, the hint, the arcs */
  function after2() {
    var f = full();
    if (pullBtn.disabled === f) { pullBtn.disabled = !f; }
    hint.textContent = G.over ? "" : G.lifted !== null ? "Lifted. Tap another tile to swap, an empty slot to move it there, or the same tile to send it back." :
      f ? "The stick is full. Pull a proof when you are ready." : "Tap a tile in the case to set it in the next empty slot.";
    drawArcs(false);
  }

  /* ---------------- moves (state + DOM; flip() wraps them) ---------------- */
  function take(t) { var s = G.loc[t]; if (s >= 0) { G.slots[s] = null; slotEl(s).replaceChildren(hole(s)); } }
  function toSlot(t, s) { take(t); G.slots[s] = t; G.loc[t] = s; slotEl(s).replaceChildren(tileEls[t]); }
  function toCase(t) { take(t); G.loc[t] = -1; cells[cellOf[t]].appendChild(tileEls[t]); }
  function swap(a, b) {   // a and b both in the stick
    var sa = G.loc[a], sb = G.loc[b];
    G.slots[sa] = b; G.slots[sb] = a; G.loc[a] = sb; G.loc[b] = sa;
    slotEl(sa).replaceChildren(tileEls[b]); slotEl(sb).replaceChildren(tileEls[a]);
  }
  function setLifted(t) { G.lifted = t; texts(); after2(); }

  /* ---------------- taps: the spec's rules ---------------- */
  function tapTile(t, kb) {
    if (!G || G.over || G.busy) return;
    var s = G.loc[t];
    if (s < 0) {                                   // a tile in the case
      var e = firstEmpty();
      if (e >= 0) {
        flip(function () { toSlot(t, e); }, { moved: [t] });
        say(typo(G.tl[t]) + ", slot " + (e + 1) + ".");
        if (kb) roving(firstCaseTile() || (full() ? pullBtn : tileEls[t]), true);
      } else if (G.lifted !== null) {              // full stick: trade places with the lifted tile
        var l = G.lifted, ls = G.loc[l];
        flip(function () { G.lifted = null; toCase(l); toSlot(t, ls); }, { moved: [t, l] });
        say(typo(G.tl[t]) + " in, " + typo(G.tl[l]) + " back to the case.");
        if (kb) roving(tileEls[t], true);
      } else say("The stick is full. Lift a tile in the stick first, or press Clear.");
      return;
    }
    if (G.pinned[s]) { say(typo(G.tl[t]) + " is set. It stays where it is."); return; }
    if (G.lifted === null) { setLifted(t); say(typo(G.tl[t]) + " lifted. Choose where it goes."); return; }
    if (G.lifted === t) {
      flip(function () { G.lifted = null; toCase(t); }, { moved: [t] });
      say(typo(G.tl[t]) + " back in the case.");
      if (kb) roving(tileEls[t], true);
      return;
    }
    var o = G.lifted;
    if (G.loc[o] >= 0) {
      flip(function () { G.lifted = null; swap(o, t); }, { moved: [o, t] });
      say("Swapped " + typo(G.tl[o]) + " and " + typo(G.tl[t]) + ".");
    }
    if (kb) roving(tileEls[o], true);
  }
  function tapHole(s, kb) {
    if (!G || G.over || G.busy) return;
    if (G.lifted === null) { var t = firstCaseTile(); hint.textContent = "Lift a tile in the stick, or tap a tile in the case, to fill this slot."; if (kb && t) roving(t, true); return; }
    var l = G.lifted;
    flip(function () { G.lifted = null; toSlot(l, s); }, { moved: [l] });
    say(typo(G.tl[l]) + ", slot " + (s + 1) + ".");
    if (kb) roving(tileEls[l], true);
  }
  var suppress = false;
  play.addEventListener("click", function (e) {
    if (suppress) { suppress = false; return; }
    var b = e.target.closest ? e.target.closest(".fl-tile, .fl-hole") : null;
    if (!b) return;
    var kb = e.detail === 0;
    if (b.classList.contains("fl-tile")) tapTile(+b.getAttribute("data-t"), kb); else tapHole(+b.getAttribute("data-s"), kb);
  });
  clearBtn.addEventListener("click", function () {
    if (!G || G.over || G.busy) return;
    var go = G.slots.filter(function (t, s) { return t !== null && !G.pinned[s]; });
    if (!go.length) { say("Nothing to clear."); return; }
    flip(function () { G.lifted = null; go.forEach(toCase); }, { moved: go });
    say(plural(go.length, "tile", "tiles") + " back in the case." + (G.pinned.some(Boolean) ? " Set tiles stay." : ""));
  });

  /* ---------------- keyboard: roving tabindex across the stick and the case ---------------- */
  var current = null;
  function order() {
    var out = [];
    for (var s = 0; s < G.n; s++) out.push(slotEl(s).firstChild);
    cells.forEach(function (c) { var t = c.querySelector(".fl-tile"); if (t) out.push(t); });
    return out;
  }
  function roving(el, focus) {
    if (current && current !== el) current.tabIndex = -1;
    current = el;
    if (!el) return;
    if (el !== pullBtn) el.tabIndex = 0;
    if (focus) focusEl(el);
  }
  play.addEventListener("focusin", function (e) {
    var b = e.target.closest ? e.target.closest(".fl-tile, .fl-hole") : null;
    if (b && b !== current) roving(b, false);
  });
  play.addEventListener("keydown", function (e) {
    if (!G || G.over || e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "p" || e.key === "P") { if (full()) { e.preventDefault(); pull(); } else say("Fill every slot first, then pull a proof."); return; }
    if ((e.key === "Backspace" || e.key === "Delete") && G.lifted !== null) {
      e.preventDefault(); var l = G.lifted;
      flip(function () { G.lifted = null; toCase(l); }, { moved: [l] }); say(typo(G.tl[l]) + " back in the case."); roving(tileEls[l], true); return;
    }
    if (e.key === "Escape" && G.lifted !== null) { setLifted(null); say("Put down."); return; }
    var list = order(), i = list.indexOf(doc.activeElement), to = null;
    if (i < 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = list[Math.min(list.length - 1, i + 1)];
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = list[Math.max(0, i - 1)];
    else if (e.key === "Home") to = list[0];
    else if (e.key === "End") to = list[list.length - 1];
    else return;
    e.preventDefault(); roving(to, true);
  });

  /* ---------------- drag and drop: more than 8px of movement, else it's a tap ---------------- */
  var drag = null;
  play.addEventListener("pointerdown", function (e) {
    if (!G || G.over || G.busy || e.button > 0) return;
    var b = e.target.closest ? e.target.closest(".fl-tile") : null;
    if (!b) return;
    var t = +b.getAttribute("data-t");
    if (G.loc[t] >= 0 && G.pinned[G.loc[t]]) return;
    drag = { t: t, el: b, x0: e.clientX, y0: e.clientY, id: e.pointerId, on: false, target: null };
  });
  W.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.on) {
      if (Math.abs(dx) + Math.abs(dy) <= 8) return;
      var r = drag.el.getBoundingClientRect(), g = drag.el.cloneNode(true);
      g.classList.add("is-ghost"); g.classList.remove("is-lifted"); g.removeAttribute("data-t"); g.setAttribute("aria-hidden", "true");
      g.style.width = r.width + "px"; g.style.height = r.height + "px";
      doc.body.appendChild(g);
      drag.g = g; drag.ox = drag.x0 - r.left; drag.oy = drag.y0 - r.top; drag.on = true;
      drag.el.classList.add("is-dragging");
      if (G.lifted !== null) { G.lifted = null; texts(); }
    }
    drag.g.style.transform = "translate(" + (e.clientX - drag.ox) + "px," + (e.clientY - drag.oy) + "px) rotate(-2deg) scale(1.06)";
    if (e.clientY < 80) W.scrollBy(0, -14); else if (e.clientY > W.innerHeight - 60) W.scrollBy(0, 14);   // small screens: edge auto-scroll
    var under = doc.elementFromPoint(e.clientX, e.clientY), tg = null;
    if (under) {
      var sl = under.closest(".fl-slot"), cs = under.closest(".fl-case");
      if (sl) tg = { slot: +sl.getAttribute("data-s") }; else if (cs) tg = { cas: true };
    }
    if (drag.mark) drag.mark.classList.remove("is-target");
    drag.mark = null; drag.target = tg;
    if (tg && tg.slot !== undefined) { var h = slotEl(tg.slot).querySelector(".fl-hole"); if (h) { h.classList.add("is-target"); drag.mark = h; } }
    if (tg && tg.cas && G.loc[drag.t] >= 0) { drag.mark = cells[cellOf[drag.t]]; drag.mark.classList.add("is-target"); }
    e.preventDefault();
  }, { passive: false });
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    var d = drag; drag = null;
    if (!d.on) return;
    suppress = true; setTimeout(function () { suppress = false; }, 0);
    if (d.mark) d.mark.classList.remove("is-target");
    var from = d.g.getBoundingClientRect(), t = d.t, tg = d.target, s0 = G.loc[t];
    d.g.remove(); d.el.classList.remove("is-dragging");
    var done = false;
    if (tg && tg.slot !== undefined && !G.pinned[tg.slot] && tg.slot !== s0) {
      var u = G.slots[tg.slot];
      if (u === null) { flip(function () { toSlot(t, tg.slot); }, { from: from, t: t, moved: [t] }); }
      else if (s0 >= 0) { flip(function () { swap(t, u); }, { from: from, t: t, moved: [t, u] }); }
      else { flip(function () { toCase(u); toSlot(t, tg.slot); }, { from: from, t: t, moved: [t, u] }); }
      say(typo(G.tl[t]) + ", slot " + (tg.slot + 1) + "."); done = true;
    } else if (tg && tg.cas && s0 >= 0) {
      flip(function () { toCase(t); }, { from: from, t: t, moved: [t] }); say(typo(G.tl[t]) + " back in the case."); done = true;
    }
    if (!done) flip(function () {}, { from: from, t: t, moved: [t] });   // fly home
  }
  W.addEventListener("pointerup", endDrag);
  W.addEventListener("pointercancel", function (e) { if (drag && drag.on) endDrag(e); else drag = null; });

  /* ---------------- ligature arcs between joined pairs (kept while the pair stays together) ---------------- */
  function drawArcs(animate) {
    arcs.innerHTML = "";
    if (!G || !G.joined.length) return;
    var sr = stick.getBoundingClientRect();
    arcs.setAttribute("viewBox", "0 0 " + stick.clientWidth + " " + stick.clientHeight);
    G.joined.forEach(function (p, k) {
      if (!adjacent(p) || (G.pinned[G.loc[p[0]]] && G.pinned[G.loc[p[1]]])) return;
      var a = tileEls[p[0]].getBoundingClientRect(), b = tileEls[p[1]].getBoundingClientRect();
      var ax = a.right - sr.left - 7, ay = a.top - sr.top + 3, bx = b.left - sr.left + 7, by = b.top - sr.top + 3, d;
      if (Math.abs(a.top - b.top) < a.height / 2) {
        d = "M" + ax.toFixed(1) + " " + ay.toFixed(1) + " Q" + ((ax + bx) / 2).toFixed(1) + " " + (Math.min(ay, by) - 15).toFixed(1) + " " + bx.toFixed(1) + " " + by.toFixed(1);
      } else {   // the pair wraps onto the next line: two short hooks
        d = "M" + ax.toFixed(1) + " " + ay.toFixed(1) + " q8 -12 18 -6 M" + (bx - 18).toFixed(1) + " " + (by - 6).toFixed(1) + " q10 -6 18 6";
      }
      var path = doc.createElementNS(SVGNS, "path");
      path.setAttribute("d", d); path.setAttribute("pathLength", "1");
      path.setAttribute("class", "fl-arc" + (animate && !RM ? "" : " is-still"));
      if (animate && !RM) path.style.animationDelay = (k * 60) + "ms";
      arcs.appendChild(path);
      [[ax, ay], [bx, by]].forEach(function (pt) {
        var c = doc.createElementNS(SVGNS, "circle");
        c.setAttribute("cx", pt[0].toFixed(1)); c.setAttribute("cy", pt[1].toFixed(1)); c.setAttribute("r", "2.6"); c.setAttribute("class", "fl-arc-dot");
        arcs.appendChild(c);
      });
    });
  }
  if ("ResizeObserver" in W) new ResizeObserver(function () { if (G && !play.hidden) drawArcs(false); }).observe(stick);

  /* ---------------- pull a proof ---------------- */
  var LOCK = '<span class="fl-lock" aria-hidden="true"><svg viewBox="0 0 10 10"><rect x="1.6" y="4.4" width="6.8" height="4.8" rx="1" fill="#1C2E25"/><path d="M3.1 4.5V3.3a1.9 1.9 0 0 1 3.8 0v1.2" fill="none" stroke="#1C2E25" stroke-width="1.3"/></svg></span>';
  var pileStack = $("fl-pile-stack"), pileK = $("fl-pile-k");
  function pile(fresh) {
    pileStack.innerHTML = G.proofs.map(function (p, k) {
      return '<span class="fl-psheet' + (fresh && k === G.proofs.length - 1 ? " is-new" : "") + '" style="--k:' + k + ";--f:" + (p.count / G.n).toFixed(3) + '"><i></i></span>';
    }).join("");
    pileK.textContent = "Proof " + G.proofs.length + " of " + C.proofs;
  }
  pullBtn.addEventListener("click", pull);
  function pull() {
    if (!G || G.over || G.busy || !full()) return;
    G.busy = true; G.lifted = null; texts();
    var arr = G.slots.map(function (t) { return G.tl[t]; }), r = F.proof(G.tg, arr, G.pins);
    G.proofs.push({ count: r.count, target: r.target });
    pullBtn.disabled = true;
    var T = 0;
    if (!RM) {
      roller.style.setProperty("--w", stick.clientWidth + 10);
      restart(roller, "is-rolling"); restart(paper, "is-inked"); T = 470;
      setTimeout(function () { restart(platen, "is-press"); }, T); T += 260;
    }
    later(function () { resolve(r, arr); }, T);
  }
  function resolve(r, arr) {
    var slotsNow = G.slots.slice(), joinedNow = [];
    for (var i = 0; i < G.n - 1; i++) if (r.joined[i] && !(r.set[i] && r.set[i + 1])) joinedNow.push([slotsNow[i], slotsNow[i + 1]]);
    G.joined = [];
    slotsNow.forEach(function (t, s) {
      later(function () {
        var el = tileEls[t];
        if (r.set[s]) {
          if (!G.pinned[s]) {
            G.pinned[s] = true; G.pins[s] = arr[s];
            el.classList.add("is-set"); el.insertAdjacentHTML("beforeend", LOCK);
            if (!RM) restart(el, "is-biting");
          }
        } else if (!RM) restart(el, "is-settle");
        var jn = joinedNow.filter(function (p) { return p[1] === t; });
        if (jn.length) { G.joined = G.joined.concat(jn); drawArcs(true); }
      }, s * 60);
    });
    later(function () {
      G.joined = joinedNow; texts(); drawArcs(false);
      pile(true);
      var nj = joinedNow.length, k = G.proofs.length;
      say("Proof " + k + " of " + C.proofs + ": " + r.count + " of " + G.n + " tiles set, " + plural(nj, "pair", "pairs") + " joined.");
      if (r.solved) { solved(r); return; }
      if (k >= C.proofs) { missed(r); return; }
      G.busy = false; after2();
      // keyboard flow: after a proof, focus lands on the first tile that can still move
      var back = doc.activeElement === pullBtn || doc.activeElement === doc.body || (current && !doc.body.contains(current));
      var free = G.slots.map(function (t, s) { return G.pinned[s] ? null : slotEl(s).firstChild; }).filter(Boolean)[0];
      if (back) roving(free || firstCaseTile(), doc.activeElement === pullBtn);
    }, G.n * 60 + 420);
  }

  /* ---------------- the book opens ---------------- */
  function solved(r) {
    G.over = true; G.solved = true; G.target = r.target; after2();
    if (!RM) { slotsEl.classList.add("is-press"); restart(platen, "is-final"); setTimeout(function () { slotsEl.classList.remove("is-press"); }, 300); }
    finish(); later(function () { openBook(false); }, 1000);
  }
  function missed(r) {
    G.over = true; G.solved = false; G.target = r.target; after2();
    finish(); later(function () { openBook(false); }, 500);
  }
  function finish() {
    var counts = G.proofs.map(function (p) { return p.count; });
    G.code = E.encode(G.page, counts);
    G.grade = E.grade(counts.length, G.solved);
    if (!G.review) store({ page: G.page, c: counts, s: G.solved, t: G.target, a: G.slots.slice(), p: G.pinned.slice(), pid: G.pz.id,
                           hook: G.pz.hook, d: G.daily, at: G.daily ? D.today.date : null });
  }
  function lineHTML() {
    var tg = G.tg[G.target];
    if (G.solved) {   // the player's own setting (it equals one of the targets)
      return G.slots.map(function (t, s) { return '<span class="fl-w" style="--k:' + s + '">' + esc(typo(F.display(G.tl[t], s))) + "</span>"; }).join(" ") + esc(G.end);
    }
    return tg.map(function (txt, s) {   // missed: the line, set tiles in ink, the rest in pencil
      return '<span class="fl-w' + (G.pinned[s] ? "" : " fl-w--pencil") + '" style="--k:' + s + '">' + esc(typo(F.display(txt, s))) + "</span>";
    }).join(" ") + esc(G.end);
  }
  function authorLine() { return G.tg[0].map(function (txt, s) { return typo(F.display(txt, s)); }).join(" ") + G.end; }
  function fillBook() {
    var pz = G.pz, h = hookOf(pz.hook);
    $("fl-front").innerHTML = coverHTML(pz, G.page, "").replace(/^<div class="fl-cv " data-genre="([^"]*)">/, "").replace(/<\/div>$/, "");
    $("fl-front").setAttribute("data-genre", String(pz.genre).toLowerCase());
    $("fl-back").innerHTML = "<span>First Line &middot; Page " + G.page + "</span><b>" + esc(typo(pz.title)) + "</b><span>" + esc(pz.genre) + "</span>";
    var line = $("fl-line"); line.innerHTML = lineHTML(); line.classList.remove("is-setting");
    line.classList.toggle("is-pencil-first", !G.solved && !G.pinned[0]);
    line.setAttribute("aria-label", G.solved ? "" : "The line, with the tiles you set in ink and the rest in pencil.");
    var alt = $("fl-alt");
    if (G.solved && G.target > 0) { alt.hidden = false; alt.innerHTML = "You set it another way that works. The author wrote: <q>" + esc(authorLine()) + "</q>"; }
    else if (!G.solved) {
      alt.hidden = false;
      alt.innerHTML = (G.pinned.some(Boolean) ? "Still drafting: the words in ink are the tiles you set; the rest is pencilled in." :
        "Still drafting: no tile locked in this time, so the whole line is pencilled in.") +
        (G.target > 0 ? " The author wrote: <q>" + esc(authorLine()) + "</q>" : "");
    }
    else alt.hidden = true;
    $("fl-hook").textContent = h.label;
    $("fl-note-text").textContent = typo(pz.note);
    var w = $("fl-stampwrap"), g = G.grade, name = g.name.toUpperCase(), fs = Math.min(30, 236 / (name.length * .7));
    each(w.querySelectorAll(".fl-stampsvg__k"), function (t) { t.textContent = "PAGE " + G.page + " · FIRST LINE"; });
    each(w.querySelectorAll(".fl-stampsvg__g"), function (t) { t.textContent = name; t.style.fontSize = fs.toFixed(1) + "px"; });
    each(w.querySelectorAll(".fl-stampsvg__s"), function (t) { t.textContent = (G.solved ? G.proofs.length : C.proofs) + " OF " + C.proofs + " PROOFS"; });
  }
  function openBook(still) {
    fillBook();
    var note = $("fl-note"), w = $("fl-stampwrap"), page = $("fl-page");
    jacketWrap.hidden = true;
    var swapIn = function () {
      play.hidden = true; bookWrap.hidden = false;
      cover.classList.remove("is-open"); w.hidden = true; w.classList.remove("is-on", "is-still");
      note.classList.remove("is-writing", "is-hidden");
      if (still || RM) {
        cover.classList.add("is-open"); w.hidden = false; w.classList.add("is-still");
        if (!still) say((G.solved ? "Set. " : "Out of proofs. ") + "The book opens. Why it works: " + typo(G.pz.note) + " Your grade: " + G.grade.name + ".");
        showAfter(!still); return;
      }
      note.classList.add("is-hidden");
      restart(bk, "is-in");
      bookWrap.scrollIntoView({ block: "nearest", behavior: "smooth" });
      setTimeout(function () { cover.classList.add("is-open"); }, 450);
      setTimeout(function () { restart($("fl-line"), "is-setting"); }, 1150);
      setTimeout(function () { note.classList.remove("is-hidden"); restart(note, "is-writing"); }, 1350 + G.n * 70);
      setTimeout(function () { w.hidden = false; restart(w, "is-on"); restart(page, "is-thud"); }, 3200 + G.n * 70);
      setTimeout(function () {
        say((G.solved ? "Set in " + plural(G.proofs.length, "proof", "proofs") + ". " : "Out of proofs. ") + "Why it works: " + typo(G.pz.note) + " Your grade: " + G.grade.name + ".");
        showAfter(true);
      }, 4100 + G.n * 70);
    };
    if (still || RM || play.hidden) swapIn();
    else { play.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-24px) scale(.98)" }], { duration: 420, easing: "ease-in", fill: "forwards" }).onfinish = function () { swapIn(); play.getAnimations().forEach(function (a) { a.cancel(); }); }; }
  }

  /* ---------------- a page already played: the result and the open book ---------------- */
  function review(rec, pz, page, daily) {
    newRound(pz, page, daily);
    G.review = true; G.over = true; G.solved = !!rec.s; G.target = rec.t || 0;
    G.proofs = rec.c.map(function (c) { return { count: c, target: G.target }; });
    G.slots = rec.a.slice(); G.pinned = (rec.p || G.slots.map(function () { return true; })).slice();
    G.slots.forEach(function (t, s) { G.loc[t] = s; });
    G.code = E.encode(page, rec.c); G.grade = E.grade(rec.c.length, G.solved);
    play.hidden = true;
    openBook(true);
    mode(daily ? "You’ve set today’s line. Here is the open book." : "You’ve played page " + page + ". Here is the open book.", !daily);
  }
  function mode(text, back) {
    modeEl.hidden = !text;
    modeEl.innerHTML = text ? esc(text) + (back ? ' <button type="button" id="fl-back">Back to today’s line</button>' : "") : "";
    var b = $("fl-back"); if (b) b.addEventListener("click", goToday);
  }

  /* ---------------- after the book opens ---------------- */
  function counts() { return G.proofs.map(function (p) { return p.count; }); }
  function shareText() { return E.shareText(G.page, counts(), G.n, G.solved, P.host || location.host); }
  function resultURL() { return location.origin + (P.result_base || "/first-line/r/") + G.code; }
  function results() {
    var g = G.grade, k = G.proofs.length;
    $("fl-result-k").textContent = (G.daily ? "Your grade · Page " : "Archive · Page ") + G.page;
    $("fl-grade-h").textContent = g.name;
    $("fl-grade-line").textContent = g.line;
    var st = [G.solved ? "Set in " + plural(k, "proof", "proofs") : "Not set after " + C.proofs + " proofs", hookOf(G.pz.hook).label + " opening"];
    if (G.solved && G.target > 0) st.push("Another way that works");
    $("fl-stats").innerHTML = st.map(function (s, i) { return '<li class="' + (i === 2 ? "is-amber" : "") + '">' + esc(s) + "</li>"; }).join("");
    $("fl-share-text").textContent = shareText();
  }
  /* pages in a row: daily pages only; one missed day per Mon-Sun week is a rest day (as The Red Pen) */
  function dayOf(p) { var l = C.launch.split("-"); return Date.UTC(+l[0], +l[1] - 1, +l[2]) + (p - 1) * 864e5; }
  function weekOf(p) { var d = dayOf(p), dow = (new Date(d).getUTCDay() + 6) % 7; return d - dow * 864e5; }
  function streak() {
    var plays = load().plays, today = D.today.page, p = plays[today] && plays[today].d ? today : today - 1, seq = [], used = {}, count = 0;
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
  function ear() {   // average proofs per hook, solved lines only, 2+ lines of a hook
    var plays = load().plays, by = {};
    Object.keys(plays).forEach(function (k) {
      var r = plays[k]; if (!r || !r.s || !r.c || !r.hook) return;
      by[r.hook] = by[r.hook] || []; by[r.hook].push(r.c.length);
    });
    var best = null;
    Object.keys(by).forEach(function (h) {
      if (by[h].length < 2) return;
      var avg = by[h].reduce(function (a, b) { return a + b; }, 0) / by[h].length;
      if (!best || avg < best.avg || (avg === best.avg && by[h].length > best.n)) best = { hook: h, avg: avg, n: by[h].length };
    });
    return best;
  }
  function habit(fresh) {
    var s = streak(), stack = $("fl-stack"), shown = s.seq.slice(-12);
    stack.innerHTML = shown.map(function (x, k) {
      return '<span class="fl-sheet' + (x === "r" ? " is-rest" : "") + (fresh && G.daily && k === shown.length - 1 ? " is-new" : "") + '" style="--k:' + k + '"></span>';
    }).join("");
    stack.style.height = (34 + Math.min(12, shown.length) * 3.4) + "px";
    $("fl-streak-n").textContent = s.count;
    $("fl-streak-l").textContent = s.count === 1 ? "page in a row" : "pages in a row";
    $("fl-streak-sub").textContent = s.rests ? plural(s.rests, "rest day", "rest days") + " kept it going: one missed day a week doesn’t break it." :
      (G.daily ? "One missed day a week is a rest day, not a reset." : "Past pages don’t count towards it.");
    var b = ear(), v = $("fl-ear"), sub = $("fl-ear-sub");
    if (b) { v.textContent = "Sharpest for " + hookOf(b.hook).label + " openings"; sub.textContent = "(" + (Math.round(b.avg * 10) / 10) + " proofs on average, over " + b.n + " lines)"; }
    else { v.textContent = "Still listening"; sub.textContent = "After two solved lines of the same hook, you’ll see where your ear is sharpest. Today’s hook: " + hookOf(G.pz.hook).label + "."; }
    var plays = load().plays, keys = Object.keys(plays).map(Number).sort(function (a, b) { return a - b; }).slice(-14), hist = $("fl-hist");
    hist.innerHTML = keys.map(function (p) {
      var r = plays[p]; return r && r.s ? '<i style="--p:' + r.c.length + '" class="' + (p === G.page ? "is-today" : "") + '" title="Page ' + p + ": " + r.c.length + ' proofs"></i>' :
        '<i class="is-miss" title="Page ' + p + ': not set"></i>';
    }).join("");
    var solvedK = keys.filter(function (p) { return plays[p] && plays[p].s; });
    var avg = solvedK.length ? solvedK.reduce(function (a, p) { return a + plays[p].c.length; }, 0) / solvedK.length : 0;
    hist.setAttribute("aria-label", "Proof history: " + keys.length + " pages played on this device, " + solvedK.length + " set" + (solvedK.length ? ", " + (Math.round(avg * 10) / 10) + " proofs on average" : "") + ".");
    $("fl-hist-sub").textContent = solvedK.length ? "Average " + (Math.round(avg * 10) / 10) + " proofs per line you set." : "Your proofs per line will show here.";
    $("fl-past-open").hidden = !D.archive.length;
  }
  function countdown() {
    var ms = D.today.next_at - Date.now(), el = $("fl-next");
    if (ms <= 0) { el.innerHTML = 'A new line is ready. <a href="/first-line">Set it</a>'; return; }
    var h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    el.textContent = "Next line in " + (h ? h + "h " : "") + m + "m";
  }
  function showAfter(fresh) {
    results(); habit(fresh); after.hidden = false; drawCards();
    if (fresh) {
      var res = doc.querySelector(".fl-result"); if (!RM) restart(res, "is-in");
      setTimeout(function () { try { $("fl-grade-h").focus({ preventScroll: true }); } catch (e) { } }, 300);
    }
  }

  /* ---------------- share ---------------- */
  function status(t) { $("fl-share-status").textContent = t; }
  function copy(text, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { status(ok); }, function () { status(text); });
    else status(text);
  }
  $("fl-copy").addEventListener("click", function () { copy(shareText(), "Copied. Paste it anywhere."); });
  $("fl-share-go").addEventListener("click", function () {
    if (navigator.share) navigator.share({ title: "First Line", text: shareText(), url: resultURL() }).catch(function () {});
    else copy(shareText() + "\n" + resultURL(), "Copied, with a link to your result.");
  });
  $("fl-save-img").addEventListener("click", function () {
    $("fl-story").toBlob(function (b) {
      if (!b) return;
      var u = URL.createObjectURL(b), a = doc.createElement("a");
      a.href = u; a.download = "first-line-page-" + G.page + ".png"; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000); status("Saved first-line-page-" + G.page + ".png");
    }, "image/png");
  });

  /* ---------------- cards on canvas: the jacket and the grade, never the line ---------------- */
  var PAL = [["thriller|horror|mystery", "#2B2A28", "#F6EFE5", "#EF9A10"], ["fantasy|science|young adult", "#4F3A73", "#F6EFE5", "#F5AE3A"],
             ["memoir|health", "#476B4C", "#FAF9F5", "#FBE5BF"], ["business|self-help|leadership", "#064530", "#FAF9F5", "#EF9A10"],
             ["literary|family|historical", "#7A4800", "#FBF3E2", "#F5D9A6"], ["romance|romantic", "#6B4E96", "#FFF8EE", "#FBE5BF"], ["middle grade", "#D98A0B", "#2B2A28", "#064530"]];
  function palette(genre) {
    var g = String(genre || "").toLowerCase(), out = ["#064530", "#FAF9F5", "#EF9A10"];
    PAL.forEach(function (p) { if (new RegExp(p[0]).test(g)) out = [p[1], p[2], p[3]]; });
    return out;
  }
  function font(w, px, fam, it) { return (it ? "italic " : "") + w + " " + px + "px " + (fam === "d" ? "Lora, Georgia, serif" : fam === "h" ? "Caveat, Lora, serif" : "Hind, Arial, sans-serif"); }
  function spaced(ctx, px) { if ("letterSpacing" in ctx) ctx.letterSpacing = px + "px"; }
  function wrapT(ctx, t, maxW) {
    var ws = String(t).split(" "), lines = [], cur = "";
    ws.forEach(function (w) { var x = cur ? cur + " " + w : w; if (ctx.measureText(x).width > maxW && cur) { lines.push(cur); cur = w; } else cur = x; });
    if (cur) lines.push(cur); return lines;
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function coverOnCtx(ctx, x, y, w, h, title, genre, page, s) {
    var p = palette(genre);
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-.035); ctx.translate(-w / 2, -h / 2);
    ctx.shadowColor = "rgba(2,29,19,.45)"; ctx.shadowBlur = 40 * s; ctx.shadowOffsetX = 18 * s; ctx.shadowOffsetY = 26 * s;
    ctx.fillStyle = p[0]; rrect(ctx, 0, 0, w, h, 6 * s); ctx.fill(); ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(0, 0, 14 * s, h);
    ctx.strokeStyle = p[2]; ctx.globalAlpha = .7; ctx.lineWidth = 2 * s; ctx.strokeRect(20 * s, 20 * s, w - 40 * s, h - 40 * s); ctx.globalAlpha = 1;
    ctx.fillStyle = p[2]; ctx.globalAlpha = .9; ctx.fillRect(0, h * .58, w, h * .09); ctx.fillRect(0, h * .69, w, 3 * s); ctx.globalAlpha = 1;
    ctx.fillStyle = p[1]; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = font(700, 22 * s, "b"); spaced(ctx, 4 * s); ctx.globalAlpha = .85; ctx.fillText(page ? "FIRST LINE · PAGE " + page : "FIRST LINE", 44 * s, 78 * s); ctx.globalAlpha = 1; spaced(ctx, 0);
    ctx.font = font(600, 62 * s, "d");
    wrapT(ctx, typo(title), w - 88 * s).slice(0, 4).forEach(function (l, k) { ctx.fillText(l, 44 * s, 160 * s + k * 70 * s); });
    ctx.font = font(600, 24 * s, "b"); spaced(ctx, 4 * s); ctx.globalAlpha = .85; ctx.fillText(String(genre || "").toUpperCase(), 44 * s, h - 52 * s); ctx.globalAlpha = 1; spaced(ctx, 0);
    ctx.restore();
  }
  function stampOnCtx(ctx, cx, cy, w, top, name, sub, s) {
    var h = w * 128 / 280;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.14); ctx.globalCompositeOperation = "multiply";
    for (var pass = 0; pass < 2; pass++) {
      ctx.save(); ctx.globalAlpha = pass ? .88 : .22; if (!pass) ctx.filter = "blur(" + (3 * s) + "px)";
      ctx.strokeStyle = "#0A5A3F"; ctx.fillStyle = "#0A5A3F";
      ctx.lineWidth = 9 * s; rrect(ctx, -w / 2, -h / 2, w, h, 18 * s); ctx.stroke();
      ctx.lineWidth = 2.6 * s; rrect(ctx, -w / 2 + 14 * s, -h / 2 + 14 * s, w - 28 * s, h - 28 * s, 10 * s); ctx.stroke();
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.font = font(700, 19 * s, "b"); spaced(ctx, 4 * s); ctx.fillText(top, 0, -h / 2 + 52 * s); spaced(ctx, 0);
      ctx.font = font(700, Math.min(50, 380 / (name.length * .72)) * s, "d"); ctx.fillText(name, 0, 14 * s);
      ctx.font = font(700, 21 * s, "b"); spaced(ctx, 5 * s); ctx.fillText(sub, 0, h / 2 - 34 * s); spaced(ctx, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  function barsOnCtx(ctx, x, y, cts, n, solved, bw, bh) {
    cts.forEach(function (c, k) {
      var f = c / n, h = Math.max(bh * .12, bh * (c <= 0 ? .06 : c >= n ? 1 : (1 + Math.floor(c * 6 / n)) / 8));
      ctx.fillStyle = "#1C2E25"; rrect(ctx, x + k * (bw * 1.45), y - h, bw, h, 3); ctx.fill();
    });
    if (!solved) { ctx.fillStyle = "#9A948A"; ctx.font = font(700, bh * .55, "b"); ctx.textAlign = "left"; ctx.fillText("✗", x + cts.length * bw * 1.45 + 4, y - bh * .15); }
  }
  function info(r) {   // r: a round's numbers, null (the game's own card) or {grade} (a grade card)
    if (!r) return { title: "First Line", genre: "A daily opening-line puzzle", top: "FIRST LINE", name: "SET THE LINE", sub: "SIX PROOFS A DAY",
                     head: "Can you set today’s first line?", line: "An invented book’s opening, as loose type. Set it, pull proofs, open the book." };
    var g = r.grade;
    return { title: r.title || "First Line", genre: r.genre || "", page: r.page, top: r.page ? "PAGE " + r.page + " · FIRST LINE" : "FIRST LINE",
             name: g.name.toUpperCase(), sub: r.counts ? (r.solved ? r.counts.length : C.proofs) + " OF " + C.proofs + " PROOFS" : "DAILY OPENING LINE",
             head: g.name, line: r.counts ? (r.solved ? "Set in " + plural(r.counts.length, "proof", "proofs") : "Not set in six proofs") : g.line,
             counts: r.counts, n: r.n, solved: r.solved };
  }
  function drawStory(cv, r, host) {
    var ctx = cv.getContext("2d"), Wd = 1080, d = info(r), g = ctx.createLinearGradient(0, 0, 0, 1920);
    g.addColorStop(0, "#F3E7D6"); g.addColorStop(1, "#E6D3BB"); ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, 1920);
    ctx.textAlign = "center"; ctx.fillStyle = "#064530"; ctx.font = font(600, 46, "b"); spaced(ctx, 12); ctx.fillText("FIRST LINE", Wd / 2, 150); spaced(ctx, 0);
    ctx.fillStyle = "#8C5300"; ctx.font = font(500, 42, "d", true); ctx.fillText(d.page ? "Page " + d.page + " · a daily opening line" : "A daily opening-line puzzle", Wd / 2, 220);
    coverOnCtx(ctx, 280, 280, 520, 780, d.title, d.genre, d.page, .92);
    stampOnCtx(ctx, 560, 1235, 560, d.top, d.name, d.sub, 1);
    if (d.counts) barsOnCtx(ctx, Wd / 2 - (d.counts.length * 46 * 1.45) / 2, 1480, d.counts, d.n, d.solved, 46, 110);
    ctx.textAlign = "center"; ctx.fillStyle = "#282828"; ctx.font = font(600, 46, "b");
    wrapT(ctx, d.line, 900).slice(0, 2).forEach(function (t, k) { ctx.fillText(t, Wd / 2, (d.counts ? 1580 : 1500) + k * 58); });
    ctx.fillStyle = "#064530"; ctx.fillRect(0, 1740, Wd, 180);
    ctx.fillStyle = "#C9D6CD"; ctx.font = font(500, 32, "b"); ctx.fillText("Set today’s line at", Wd / 2, 1800);
    ctx.fillStyle = "#EF9A10"; ctx.font = font(600, 54, "d"); ctx.fillText((host || P.host || location.host) + "/first-line", Wd / 2, 1866);
    ctx.fillStyle = "#C9D6CD"; ctx.font = font(400, 24, "b"); ctx.fillText("Free · a new line every day · no sign-up", Wd / 2, 1902);
  }
  function drawLink(cv, r, host) {
    var ctx = cv.getContext("2d"), d = info(r), g = ctx.createLinearGradient(0, 0, 1200, 630);
    g.addColorStop(0, "#F3E7D6"); g.addColorStop(1, "#E6D3BB"); ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 630);
    coverOnCtx(ctx, 120, 34, 250, 372, d.title, d.genre, d.page, .44);
    stampOnCtx(ctx, 250, 510, 330, d.top, d.name, d.sub, .6);
    ctx.textAlign = "left"; var x = 520;
    ctx.fillStyle = "#064530"; ctx.font = font(600, 26, "b"); spaced(ctx, 7); ctx.fillText("FIRST LINE", x, 116); spaced(ctx, 0);
    ctx.fillStyle = "#5F5A52"; ctx.font = font(500, 28, "b"); ctx.fillText(d.page ? "Page " + d.page + " · my grade:" : r ? "A daily opening-line puzzle · grade:" : "A daily opening-line puzzle", x, 168);
    ctx.fillStyle = "#064530"; ctx.font = font(600, r ? 66 : 54, "d");
    var hl = wrapT(ctx, d.head, 620); hl.slice(0, 2).forEach(function (t, k) { ctx.fillText(t, x, 246 + k * 68); });
    var y = 246 + (Math.min(2, hl.length) - 1) * 68;
    if (d.counts) { barsOnCtx(ctx, x, y + 80, d.counts, d.n, d.solved, 18, 48); y += 70; }
    ctx.fillStyle = "#282828"; ctx.font = font(600, 30, "b");
    wrapT(ctx, d.line, 620).slice(0, 2).forEach(function (t, k) { ctx.fillText(t, x, y + 78 + k * 40); });
    ctx.fillStyle = "#5F5A52"; ctx.font = font(500, 23, "b"); ctx.fillText("Free · a new line every day · no sign-up", x, 520);
    ctx.fillStyle = "#8C5300"; ctx.font = font(600, 34, "d"); ctx.fillText((host || P.host || location.host) + "/first-line", x, 566);
  }
  function fontsReady() {
    if (!doc.fonts || !doc.fonts.load) return Promise.resolve();
    return Promise.all(["600 40px Lora", "700 40px Lora", "italic 500 40px Lora", "500 30px Hind", "600 30px Hind", "700 30px Hind", "600 30px Caveat"]
      .map(function (f) { return doc.fonts.load(f).catch(function () {}); }));
  }
  function roundInfo() { return { page: G.page, title: G.pz.title, genre: G.pz.genre, grade: G.grade, counts: counts(), n: G.n, solved: G.solved }; }
  function drawCards() { return fontsReady().then(function () { drawStory($("fl-story"), roundInfo()); }); }

  /* ---------------- talk to an editor (after the book opens; never blocks play) ---------------- */
  var form = $("fl-form"), errEl = $("fl-err"), goBtn = $("fl-go"), own = $("fl-own");
  own.addEventListener("input", function () { $("fl-own-n").textContent = (300 - own.value.length) + " characters left"; });
  function attribution(p) { if (W.ZealAttr && W.ZealAttr.fields) { var f = W.ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; } return p; }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!G || !G.grade) return;
    var name = $("fl-name").value.trim(), email = $("fl-email").value.trim(), stage = $("fl-stage").value, line = own.value.trim().slice(0, 300);
    var digits = $("fl-phone").value.replace(/\D/g, "").replace(/^0+/, ""), words = $("fl-words").value.replace(/[^\d]/g, "");
    if (!name) { errEl.textContent = "Please add your name."; $("fl-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("fl-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("fl-email").focus(); return; }
    if (!stage) { errEl.textContent = "Please tell us where your book is."; $("fl-stage").focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    var st = C.stages.filter(function (s) { return s.key === stage; })[0], hot = C.hot_stages.indexOf(stage) >= 0;
    var msg = "First Line p" + G.page + (G.daily ? "" : " (archive)") + " | " + G.grade.name + " " + (G.solved ? G.proofs.length : C.proofs) + "/" + C.proofs +
      " | stage: " + st.label + (words ? " | " + Number(words).toLocaleString("en-US") + " words" : "") + (hot ? " | HOT: " + st.label.toLowerCase() : "") +
      (line ? " | their first line: “" + line + "”" : "");
    var payload = attribution({ name: name, phone: $("fl-cc").value + digits, email: email, page: "first-line", form_type: "game_first_line",
      magnet: "First Line: talk to an editor", segment: hot ? "B" : "D", message: msg });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; return; }
        var done = doc.createElement("p"); done.className = "fl-form__done"; done.setAttribute("role", "status");
        done.textContent = "Thanks, " + name.split(" ")[0] + ". An editor will call you to talk it through.";
        form.appendChild(done); form.classList.add("is-sent");
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });

  /* ---------------- past pages ---------------- */
  var arch = $("fl-archive");
  function archiveList() {
    var plays = load().plays;
    $("fl-archive-list").innerHTML = D.archive.map(function (a) {
      var rec = plays[a.page], s = rec && rec.c ? E.grade(rec.c.length, !!rec.s).name : "Play";
      return '<li><button type="button" class="fl-arc-row" data-page="' + a.page + '"><span class="fl-arc-row__n">' + a.page + '</span><span><span class="fl-arc-row__t">' +
        esc(typo(a.title)) + '</span><span class="fl-arc-row__m">' + esc(a.genre) + " · " + esc(a.level) + '</span></span><span class="fl-arc-row__s">' + esc(s) + "</span></button></li>";
    }).join("");
  }
  function openArchive() { archiveList(); arch.hidden = false; arch.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" }); try { $("fl-archive-h").focus({ preventScroll: true }); } catch (e) { } }
  $("fl-past-open").addEventListener("click", openArchive);
  $("fl-past-open2").addEventListener("click", openArchive);
  $("fl-past-close").addEventListener("click", function () { arch.hidden = true; goToday(); });
  $("fl-archive-list").addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".fl-arc-row") : null;
    if (!b) return;
    var n = +b.getAttribute("data-page");
    fetch((P.api || "/first-line/api/page/") + n).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      arch.hidden = true; openPage(d.puzzle, n, false);
    });
  });

  /* ---------------- start, boot ---------------- */
  function validRec(rec, pz) { var n = F.tiles(pz).tiles.length; return rec && rec.c && rec.a && rec.a.length === n && rec.pid === pz.id; }
  function openPage(pz, page, daily) {
    var rec = load().plays[page];
    after.hidden = true; modeEl.hidden = true;
    desk.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
    if (validRec(rec, pz) && (daily ? rec.d : true)) { review(rec, pz, page, daily); return; }
    newRound(pz, page, daily);
    showJacket(pz, page, daily);
    if (!daily) mode("Page " + page + " from the archive. It doesn’t count towards your pages in a row.", true);
  }
  function goToday() { openPage(D.puzzle, D.today.page, true); }
  function begin() {
    var go = function () {
      jacketWrap.hidden = true; play.hidden = false; bookWrap.hidden = true;
      pileStack.innerHTML = ""; pileK.textContent = "Proof 0 of " + C.proofs;
      $("fl-run").innerHTML = "Page " + G.page + " &middot; <i>" + esc(typo(G.pz.title)) + "</i> &middot; " + esc(G.pz.genre) + " &middot; " + esc(G.pz.level);
      build(); after2();
      if (!RM) restart(play, "is-in");
      var top = play.getBoundingClientRect().top;   // the stick and the case should both be in view
      if (top < 0 || top > W.innerHeight * .3) play.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
      roving(firstCaseTile(), true);
      say("Page " + G.page + ". " + G.n + " tiles in the case. Set them in order, then pull a proof. " + C.proofs + " proofs.");
    };
    if (RM) { go(); return; }
    jacketWrap.classList.add("is-out"); setTimeout(go, 430);
  }
  (function boot() {
    var rec = load().plays[D.today.page];
    if (validRec(rec, D.puzzle) && rec.d) review(rec, D.puzzle, D.today.page, true);
    else { newRound(D.puzzle, D.today.page, true); showJacket(D.puzzle, D.today.page, true); }
    countdown(); setInterval(countdown, 30000);
    $("fl-past-open2").hidden = !D.archive.length;
  })();

  /* For the OG-image build script and QA. */
  W.FirstLine = {
    engine: E, state: function () { return G; },
    renderCard: function (kind, r, host) {
      var cv = doc.createElement("canvas"); cv.width = kind === "story" ? 1080 : 1200; cv.height = kind === "story" ? 1920 : 630;
      return fontsReady().then(function () { (kind === "story" ? drawStory : drawLink)(cv, r, host); return cv.toDataURL("image/png"); });
    }
  };
})();
