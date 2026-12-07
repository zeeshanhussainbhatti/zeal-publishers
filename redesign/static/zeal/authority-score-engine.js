/* Zeal Publishers - the Authority Readiness Score engine (browser twin of portal/authority_score.py).
 * Rules in one place; the two must agree exactly (parity test). Works as a browser global
 * (window.ZealAuthority) and as a Node module (the parity check). Content arrives as data
 * (config() from the server), never hard-coded here. */
(function (root) {
  "use strict";
  var ARCH_ORDER = ["proof", "stage", "audience", "content"];
  var ARCH_BY_DIM = { proof: "hidden_expert", stage: "natural_headliner", audience: "trusted_voice", content: "method_maker" };
  var WEAK_ORDER = ["proof", "revenue", "audience", "stage", "content"];

  function level(score) { return score <= 7 ? 0 : (score <= 14 ? 1 : 2); }

  function create(C) {
    var dims = C.dimensions.map(function (d) { return d.key; });
    var scored = C.roles.filter(function (r) { return !r.route; });
    var nq = C.questions.length;
    var max = {};
    dims.forEach(function (d) {
      max[d] = 3 * C.questions.filter(function (q) { return q.dim === d; }).length;
    });

    function result(role, answers) {
      var pts = {}, ds = {}, total = 0;
      dims.forEach(function (d) { pts[d] = 0; });
      C.questions.forEach(function (q, i) { pts[q.dim] += answers[i]; });
      dims.forEach(function (d) { ds[d] = Math.floor((40 * pts[d] + max[d]) / (2 * max[d])); total += ds[d]; });
      var tier = null;
      for (var t = 0; t < C.tiers.length; t++) { if (total >= C.tiers[t].min) { tier = C.tiers[t]; break; } }
      var minDim = Math.min.apply(null, dims.map(function (d) { return ds[d]; }));
      var arch;
      if (total >= 75 && minDim >= 10) { arch = "category_builder"; }
      else {
        var best = ARCH_ORDER[0];
        for (var k = 1; k < ARCH_ORDER.length; k++) { if (ds[ARCH_ORDER[k]] > ds[best]) best = ARCH_ORDER[k]; }
        arch = ds[best] >= 12 ? ARCH_BY_DIM[best] : "rising_authority";
      }
      var weakest = WEAK_ORDER[0];
      for (var w = 1; w < WEAK_ORDER.length; w++) { if (ds[WEAK_ORDER[w]] < ds[weakest]) weakest = WEAK_ORDER[w]; }
      var reads = {};
      dims.forEach(function (d) { reads[d] = C.reads[d][level(ds[d])]; });
      return {
        role: role, role_key: scored[role].key, role_label: scored[role].label,
        answers: answers.slice(), dims: ds, total: total,
        tier: tier.key, tier_name: tier.name, tier_line: tier.line,
        archetype: arch, archetype_name: C.archetypes[arch].name, archetype_line: C.archetypes[arch].line,
        weakest: weakest, reads: reads,
        steps: [C.steps.tier[tier.key], C.steps.weakest[weakest], C.steps.book]
      };
    }

    function isHot(total, q) {
      if (total >= 75) return true;
      var t = q.timeline, inv = q.investment, rev = q.revenue_band;
      if ((t === 0 || t === 1) && (inv === 1 || inv === 2 || inv === 3)) return true;
      return rev === 2 || rev === 3;
    }

    function encode(role, answers) { return String(role) + answers.join(""); }

    function decode(code) {
      if (typeof code !== "string" || code.length !== nq + 1 || !/^[0-9]+$/.test(code)) return null;
      var role = +code[0], answers = code.slice(1).split("").map(Number);
      if (role >= scored.length || answers.some(function (a) { return a > 3; })) return null;
      var r = result(role, answers);
      r.code = code;
      return r;
    }

    return { result: result, isHot: isHot, encode: encode, decode: decode, level: level, dims: dims, scored: scored, nq: nq };
  }

  var api = { create: create, level: level };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealAuthority = api;
})(typeof window !== "undefined" ? window : this);
