/* The Red Pen: rules engine (no DOM). Twin of portal/game_red_pen.py: same parser, same
 * option order, same score and share code. Loads in the browser (window.RedPenEngine) and in
 * node (module.exports) for the parity test. Content comes from the page's JSON island. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RedPenEngine = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var WS = " \t\n\r\f\v";
  var PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  var SYM = { 2: "●", 1: "◐", 0: "○" };

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function spanRe() { return /\{(\d+)(\*?):([^{}]*)\}/g; }

  /* Markup -> tokens [{pre, core, post, e, alt, s}]. Throws on stray braces / a word in two spans. */
  function parse(text) {
    var atoms = [], meta = [], i = 0, m, k, re = spanRe();
    while ((m = re.exec(text))) {
      for (k = i; k < m.index; k++) atoms.push([text[k], -1]);
      meta.push([+m[1], m[2] === "*"]);
      for (k = 0; k < m[3].length; k++) atoms.push([m[3][k], meta.length - 1]);
      i = m.index + m[0].length;
    }
    for (k = i; k < text.length; k++) atoms.push([text[k], -1]);
    for (k = 0; k < atoms.length; k++) if (atoms[k][0] === "{" || atoms[k][0] === "}") throw new Error("stray brace (a span that does not parse)");
    var tokens = [], word = [];
    function join(a, b) { var s = ""; for (var j = a; j < b; j++) s += word[j][0]; return s; }
    function flush() {
      if (!word.length) return;
      var sp = -1, many = false, j;
      for (j = 0; j < word.length; j++) if (word[j][1] >= 0) { if (sp >= 0 && word[j][1] !== sp) many = true; sp = word[j][1]; }
      if (many) throw new Error("one word touches two spans: " + join(0, word.length));
      if (sp < 0) tokens.push({ pre: "", core: join(0, word.length), post: "", e: 0, alt: false, s: -1 });
      else {
        var k0 = -1, k1 = -1;
        for (j = 0; j < word.length; j++) if (word[j][1] === sp) { if (k0 < 0) k0 = j; k1 = j; }
        tokens.push({ pre: join(0, k0), core: join(k0, k1 + 1), post: join(k1 + 1, word.length), e: meta[sp][0], alt: meta[sp][1], s: sp });
      }
      word = [];
    }
    for (k = 0; k < atoms.length; k++) {
      if (WS.indexOf(atoms[k][0]) >= 0) flush(); else word.push(atoms[k]);
    }
    flush();
    return tokens;
  }
  function spans(text) {
    var out = [], m, re = spanRe();
    while ((m = re.exec(text))) out.push({ n: +m[1], alt: m[2] === "*", words: m[3] });
    return out;
  }
  function cleanText(pz) {
    return pz.text.replace(spanRe(), function (_, n, star, words) { return star === "*" ? words : pz.errors[+n - 1].fix; });
  }
  function wordCount(text) { return text.split(/[ \t\n\r\f\v]+/).filter(Boolean).length; }

  /* The three fixes for error i of a puzzle, in the order everyone sees. */
  function options(pid, i, err) {
    var perm = PERMS[Math.floor(mulberry32(pid * 1009 + i * 31 + 7)() * 6)];
    var pool = [err.fix, err.decoys[0], err.decoys[1]];
    return { opts: perm.map(function (k) { return pool[k]; }), right: perm.indexOf(0) };
  }

  function make(C) {
    function score(outcomes, spilled) {
      var found = 0, clean = 0;
      outcomes.forEach(function (o) { if (o >= 1) found++; if (o === 2) clean++; });
      var points = found * 2 + clean, g = C.grades[C.grades.length - 1];
      for (var j = 0; j < C.grades.length; j++) if (points >= C.grades[j].min) { g = C.grades[j]; break; }
      return { found: found, clean: clean, points: points, max: outcomes.length * 3, grade: g, spotless: spilled === 0 && found >= 1 };
    }
    function inkFor(n) { return n + C.ink_extra; }
    function shareMarks(outcomes) {
      return outcomes.slice().sort(function (a, b) { return b - a; }).map(function (o) { return SYM[o]; }).join(" ");
    }
    function encode(page, outcomes, spilled) { return page + "-" + outcomes.join("") + "-" + spilled; }
    /* puzzleFor(page) -> puzzle or null. Same validity rules as the server. */
    function decode(code, todayPage, puzzleFor) {
      var m = /^([1-9][0-9]{0,4})-([0-2]{1,9})-([0-9]{1,2})$/.exec(String(code || "").trim());
      if (!m) return null;
      var page = +m[1], outs = m[2].split("").map(Number), spilled = +m[3];
      if (page > todayPage) return null;
      var pz = puzzleFor(page);
      if (!pz) return null;
      var ink = inkFor(pz.errors.length);
      if (outs.length !== pz.errors.length || spilled > ink) return null;
      if (outs.every(function (o) { return o >= 1; }) && spilled >= ink) return null;
      var r = score(outs, spilled);
      r.page = page; r.outcomes = outs; r.spilled = spilled; r.ink = ink; r.code = encode(page, outs, spilled);
      r.marks = shareMarks(outs);
      return r;
    }
    return { C: C, score: score, inkFor: inkFor, shareMarks: shareMarks, encode: encode, decode: decode };
  }
  return { parse: parse, spans: spans, cleanText: cleanText, wordCount: wordCount, options: options,
           mulberry32: mulberry32, make: make };
});
