/* First Line: rules engine (no DOM). Twin of portal/game_first_line.py: same tray form, same
 * targets, same seeded case order, same proof, grades, sparkline and share code. Loads in the
 * browser (window.FirstLineEngine) and in node (module.exports) for the parity test. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FirstLineEngine = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var BARS = "▁▂▃▄▅▆▇█", MISS = "✗", PROOFS = 6, END = ".?!";
  var B36 = "0123456789abcdefghijklmnopqrstuvwxyz";

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function lowerFirst(s) { return s && s[0] >= "A" && s[0] <= "Z" ? s[0].toLowerCase() + s.slice(1) : s; }
  function upperFirst(s) { return s && s[0] >= "a" && s[0] <= "z" ? s[0].toUpperCase() + s.slice(1) : s; }

  /* The line as loose type: tray texts in line order, the fixed end mark, keep-capital flag. */
  function tiles(pz) {
    var line = pz.line, keep = line.charAt(0) === "^";
    var parts = (keep ? line.slice(1) : line).split(" | "), end = "";
    var last = parts[parts.length - 1];
    if (last && END.indexOf(last[last.length - 1]) >= 0) { end = last[last.length - 1]; parts[parts.length - 1] = last.slice(0, -1); }
    if (!keep && parts.length) parts[0] = lowerFirst(parts[0]);
    return { tiles: parts, end: end, keep_cap: keep };
  }
  function display(text, slot) { return slot === 0 ? upperFirst(text) : text; }
  function targets(pz) {
    var t = tiles(pz).tiles, out = [t.slice()];
    (pz.alts || []).forEach(function (a) { out.push(a.map(function (k) { return t[k - 1]; })); });
    return out;
  }
  function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function isTarget(tg, arr) { for (var k = 0; k < tg.length; k++) if (same(tg[k], arr)) return true; return false; }

  /* The case order: indexes into the line's tiles; never a target. */
  function shuffle(pz) {
    var t = tiles(pz).tiles, tg = targets(pz), r = mulberry32(pz.id * 7919 + 101), order = [], i, j, x;
    for (i = 0; i < t.length; i++) order.push(i);
    for (var attempt = 0; attempt < 200; attempt++) {
      for (i = order.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); x = order[i]; order[i] = order[j]; order[j] = x; }
      if (!isTarget(tg, order.map(function (k) { return t[k]; }))) return order;
    }
    return order.slice(1).concat(order.slice(0, 1));
  }

  /* arr: the text in each slot (full). pins: the pinned text per slot, or null. */
  function proof(tg, arr, pins) {
    var n = arr.length, best = -1, bi = 0, i, k;
    for (k = 0; k < tg.length; k++) {
      var t = tg[k], ok = true;
      for (i = 0; i < pins.length; i++) if (pins[i] !== null && pins[i] !== undefined && t[i] !== pins[i]) { ok = false; break; }
      if (!ok) continue;
      var c = 0; for (i = 0; i < n; i++) if (arr[i] === t[i]) c++;
      if (c > best) { best = c; bi = k; }
    }
    var T = tg[bi], set = [], joined = [], count = 0, pairs = {};
    for (i = 0; i < n; i++) { set.push(arr[i] === T[i]); if (arr[i] === T[i]) count++; }
    for (i = 0; i < n - 1; i++) pairs[T[i] + "\u0000" + T[i + 1]] = true;
    for (i = 0; i < n - 1; i++) joined.push(!!pairs[arr[i] + "\u0000" + arr[i + 1]]);
    return { target: bi, set: set, joined: joined, count: count, solved: isTarget(tg, arr) };
  }

  function make(C) {
    function grade(proofs, solved) {
      if (!solved) return C.miss;
      for (var i = 0; i < C.grades.length; i++) if (proofs <= C.grades[i].max) return C.grades[i];
      return C.grades[C.grades.length - 1];
    }
    function bar(count, n) {
      if (count <= 0) return BARS[0];
      if (count >= n) return BARS[7];
      return BARS[1 + Math.floor(count * 6 / n)];
    }
    function sparkline(counts, n, solved) { return counts.map(function (c) { return bar(c, n); }).join("") + (solved ? "" : " " + MISS); }
    function shareText(page, counts, n, solved, host) {
      return "First Line · Page " + page + "\nProofs " + sparkline(counts, n, solved) + "  " +
        (solved ? counts.length : PROOFS) + "/" + PROOFS + "\n" + grade(counts.length, solved).name + "\n" + host + "/first-line";
    }
    function encode(page, counts) { return page + "-" + counts.map(function (c) { return B36[c]; }).join(""); }
    function countsOk(counts, n) {
      if (counts.length < 1 || counts.length > PROOFS) return false;
      for (var i = 0; i < counts.length; i++) {
        var c = counts[i];
        if (c > n || c === n - 1 || (i && c < counts[i - 1])) return false;
        if (c === n && i !== counts.length - 1) return false;
      }
      return counts[counts.length - 1] === n || counts.length === PROOFS;
    }
    /* puzzleFor(page) -> puzzle. Same validity rules as the server. */
    function decode(code, todayPage, puzzleFor) {
      var m = /^0*([1-9][0-9]{0,4})-([0-9A-Za-z]{1,6})$/.exec(String(code || "").trim());
      if (!m) return null;
      var page = +m[1];
      if (page > todayPage) return null;
      var counts = m[2].toLowerCase().split("").map(function (ch) { return parseInt(ch, 36); });
      var pz = puzzleFor(page), n = tiles(pz).tiles.length;
      if (!countsOk(counts, n)) return null;
      var solved = counts[counts.length - 1] === n;
      return { page: page, counts: counts, n: n, solved: solved, proofs: counts.length, grade: grade(counts.length, solved),
               code: encode(page, counts), spark: sparkline(counts, n, solved) };
    }
    return { C: C, grade: grade, bar: bar, sparkline: sparkline, shareText: shareText, encode: encode, countsOk: countsOk, decode: decode };
  }
  return { tiles: tiles, display: display, targets: targets, shuffle: shuffle, proof: proof, isTarget: isTarget,
           mulberry32: mulberry32, make: make, PROOFS: PROOFS };
});
