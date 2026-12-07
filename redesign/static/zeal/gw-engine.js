/* Zeal Publishers - the ghostwriting price, as a small shared engine (Job 25; per-page since Job 34, 2026-11-18).
 * The numbers arrive as data: portal/ghostwriting_pricing.py config(). estimate() mirrors
 * ghostwriting_pricing.estimate() line for line: rate = $7 + research + interviews + revision rounds (whole cents),
 * price = pages x rate, half-up to the nearest $10 in integer maths, so both twins agree on every half.
 * scripts/check_ghostwriter_calculator.py runs both on every input. The kind of book and the timeline never enter
 * the price. Used by the calculator (gwc.js), the executive pillar (exec.js) and the Ghostwriting Plan
 * (gwp-engine.js). Browser global (window.ZealGW) and Node module. */
(function (root) {
  "use strict";
  function create(D) {
    var TYPES = {};
    D.types.forEach(function (t) { TYPES[t.key] = t; });
    // The step for a value: exact match, else the largest step at or below it (interviews: 12 or more = 12).
    function step(list, field, val) {
      var best = list[0];
      for (var k = 0; k < list.length; k++) {
        if (list[k][field] === val) return list[k];
        if (typeof val === "number" && list[k][field] <= val) best = list[k];
      }
      return best;
    }
    function rateCents(research, sessions, revisions) {
      return D.base_cents + step(D.research, "key", research || "standard").cents +
        step(D.interviews, "sessions", sessions == null ? 2 : +sessions).cents +
        step(D.revisions, "rounds", revisions == null ? 2 : +revisions).cents;
    }
    function roundPrice(cents) {
      var unit = D.round_to * 100;
      return Math.floor((cents + unit / 2) / unit) * D.round_to;
    }
    function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
    function money(v) { return "$" + num(v); }
    function rateText(c) { return c % 100 === 0 ? "$" + (c / 100) : "$" + Math.floor(c / 100) + "." + (c % 100 < 10 ? "0" : "") + (c % 100); }
    // estimate(pages, research = "standard", sessions = 2, revisions = 2)
    function estimate(pages, research, sessions, revisions) {
      pages = Math.floor(+pages);
      var rc = rateCents(research, sessions, revisions), total = roundPrice(pages * rc);
      return { pages: pages, words: pages * D.page_words, rate_cents: rc, rate: rateText(rc), total: total,
               text: "about " + money(total) + " (" + rateText(rc) + " a page)" };
    }
    function bandText(lo, hi) { return money(lo) + "-" + money(hi); }
    return { estimate: estimate, rateCents: rateCents, rateText: rateText, roundPrice: roundPrice, money: money,
             num: num, bandText: bandText, type: function (k) { return TYPES[k]; } };
  }
  var api = { create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealGW = api;
})(typeof window !== "undefined" ? window : this);
