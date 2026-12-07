/* Zeal Publishers - the AI Book Check engine. Content (verbatim, dated rules) arrives as data from
 * portal/ai_use_content.py; this file only decides which rule each answer triggers. Browser global
 * (window.ZealAICheck) and Node module (scripts/check_ai_check.py runs its scenarios). */
(function (root) {
  "use strict";
  var USCO_RANK = ["pure", "disclose", "unknown", "assist", "clear", "na"];
  var OTHER = ["ingram", "d2d", "apple", "bn"];

  function create(C) {
    var PART = {};
    C.parts.forEach(function (p) { PART[p.id] = p; });
    function opt(partId, key) {
      var os = PART[partId].options;
      for (var i = 0; i < os.length; i++) if (os[i].key === key) return os[i];
      return null;
    }
    function whereLabel(k) {
      var os = C.where.options;
      for (var i = 0; i < os.length; i++) if (os[i].key === k) return os[i].label;
      return k;
    }
    function joinNames(a) {
      if (a.length < 2) return a.join("");
      return a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    }

    function complete(ans) {
      return C.parts.every(function (p) { return !!opt(p.id, ans[p.id]); }) && Array.isArray(ans.where) && ans.where.length > 0;
    }

    function evaluate(ans) {
      var parts = C.parts.map(function (p) {
        var o = opt(p.id, ans[p.id]);
        return { id: p.id, label: p.label, key: o.key, answer: o.label, kdp: o.kdp, status: C.kdp_status[o.kdp],
                 quotes: o.quotes.slice(), record: o.record };
      });
      var by = {}; parts.forEach(function (x) { by[x.id] = x; });
      var named = function (code) { return parts.filter(function (x) { return x.kdp === code; }).map(function (x) { return x.label; }); };
      var gen = named("generated"), unk = named("unknown"), pend = named("pending");
      var kdp = gen.length ? "generated" : (unk.length ? "unknown" : (pend.length ? "pending" : "clear"));
      var flagged = kdp === "generated" ? gen : (kdp === "unknown" ? unk : (kdp === "pending" ? pend : []));

      var textOpt = opt("text", ans.text), coverOpt = opt("cover", ans.cover), intOpt = opt("interior", ans.interior);
      var guild = textOpt.guild;
      var coverNote = coverOpt.guild === "cover";

      var usco = "na";
      [textOpt.usco, intOpt.usco].forEach(function (u) { if (USCO_RANK.indexOf(u) < USCO_RANK.indexOf(usco)) usco = u; });

      var next;
      if (by.text.kdp === "unknown") next = "text_unknown";
      else if (by.text.kdp === "generated") next = "text_generated";
      else if (by.cover.kdp === "generated" || by.interior.kdp === "generated") next = "image_generated";
      else if (by.translation.kdp === "generated") next = "translation_generated";
      else if (parts.some(function (x) { return x.kdp === "assisted"; })) next = "assisted";
      else next = "clear";

      var where = (ans.where || []).slice(), notes = [];
      var others = OTHER.filter(function (k) { return where.indexOf(k) >= 0; }).map(whereLabel);
      if (where.indexOf("unsure") >= 0 && !others.length) others = OTHER.map(whereLabel);
      if (where.indexOf("kdp") >= 0 || where.indexOf("unsure") >= 0) notes.push(C.platform_notes.kdp);
      if (others.length) notes.push(C.platform_notes.other.replace("{names}", joinNames(others)));
      if (where.indexOf("trad") >= 0) notes.push(C.platform_notes.trad);

      var quoteKeys = [];
      if (kdp === "generated") quoteKeys.push("kdp_disclose");
      parts.forEach(function (x) { x.quotes.forEach(function (q) { if (quoteKeys.indexOf(q) < 0) quoteKeys.push(q); }); });

      var trace = parts.filter(function (x) { return x.quotes.length; }).map(function (x) {
        var q = x.quotes.filter(function (k) { return k.indexOf("kdp_") === 0; })[0] || x.quotes[0];
        return { part: x.label, answer: x.answer, kdp: x.kdp, quote: q };
      });

      var risky = kdp === "generated" || by.text.kdp === "unknown";
      var hot = risky && C.hot_stages.indexOf(ans.stage) >= 0;

      return {
        parts: parts, kdp: kdp, flagged: flagged, headline: C.headlines[kdp], headline_line: C.headline_lines[kdp],
        guild: guild, guild_line: C.guild_verdicts[guild] || "", cover_note: coverNote,
        usco: usco, usco_line: C.usco_verdicts[usco] || C.usco_verdicts.clear,
        next: next, notes: notes, quote_keys: quoteKeys, trace: trace,
        record: parts.map(function (x) { return { label: x.label, line: x.record }; }),
        hot: hot
      };
    }

    function summary(ans, R) {
      var short = { none: "no AI", assisted: "assisted", generated: "AI-GENERATED", unknown: "UNKNOWN", pending: "none yet", na: "n/a" };
      var stage = C.stages.filter(function (s) { return s.key === ans.stage; })[0];
      var verdict = { generated: "DISCLOSE", unknown: "UNKNOWN", pending: "nothing yet", clear: "no disclosure" }[R.kdp];
      return [(R.hot ? "HOT: " : "") + "AI Book Check", "KDP: " + verdict + (R.flagged.length ? " (" + R.flagged.join(", ").toLowerCase() + ")" : ""),
        R.parts.map(function (x) { return x.id + " " + short[x.kdp]; }).join(", "),
        "Human Authored " + R.guild, "where " + (ans.where || []).map(whereLabel).join("/"),
        "publishing " + (stage ? stage.label : "n/a")].join(" | ");
    }

    return { evaluate: evaluate, summary: summary, complete: complete, opt: opt };
  }

  var api = { create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealAICheck = api;
})(typeof window !== "undefined" ? window : this);
