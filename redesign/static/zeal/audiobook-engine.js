/* Zeal Publishers - the Audiobook Cost & Path Planner engine. Facts and copy arrive as data from
 * portal/audiobook_content.py (official pages, dated); this file only does the arithmetic and decides
 * which production path fits. Browser global (window.ZealAudiobook) and Node module
 * (scripts/check_audiobook.py runs its scenarios). */
(function (root) {
  "use strict";
  var ORDER_BY_BUDGET = {
    yes: ["p4p_ex", "p4p_wide", "rsp", "rs", "vv"],
    part: ["rsp", "p4p_ex", "rs", "vv", "p4p_wide"],
    no: ["rs", "vv", "rsp", "p4p_ex", "p4p_wide"]
  };
  var RANK = { fits: 0, cond: 1, no: 2 };

  function create(C) {
    function hours(words) { return Math.round(10 * Math.max(0, words) / C.words_per_hour) / 10; }
    function cost(h, rate) { return Math.round(h * rate); }
    function money(n) { return "$" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

    function daysLeft(now) {
      // Days left in 2026, counting today; null once the year is over (the countdown switches off).
      var end = new Date(C.legacy_year_end + "T23:59:59");
      var d = now || new Date();
      if (d > end) return null;
      var today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      var last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      return Math.round((last - today) / 86400000) + 1;
    }

    function judge(key, a, c) {
      var P = C.paths[key], st = "fits", why = [];
      function no(r) { st = "no"; why.push(C.reasons[r].replace("{cost}", money(c))); }
      function cond(r) { if (st !== "no") st = "cond"; why.push(C.reasons[r].replace("{cost}", money(c))); }
      if (P.voice === "human" && a.voice === "ai") no("human_only");
      if (P.voice === "ai" && a.voice === "human") no("ai_only");
      if (P.exclusive && a.wide === "yes") no("exclusive_vs_wide");
      if (P.upfront === "cost") { if (a.budget === "no") no("needs_cost"); else if (a.budget === "part") cond("needs_cost"); }
      if (P.upfront === "reduced" && a.budget === "no") cond("needs_some");
      if (key === "vv") {
        if (a.existing !== "no") no("vv_existing");
        if (a.select === "none") no("vv_ebook");
        if (a.vv === "no") no("vv_invite"); else if (a.vv === "unsure") cond("vv_check");
        if (a.wide === "yes" && a.select === "yes") cond("vv_select_wide");
      } else if (a.existing !== "no") cond("existing");
      var kp;
      if (P.kplus === "acx") kp = a.select === "yes" ? "acx_yes" : (a.select === "no" ? "acx_select" : "acx_noebook");
      else if (P.kplus === "vv") kp = a.select === "yes" ? "vv_yes" : "vv_no";
      else kp = "no";
      var up = P.upfront === "cost" ? money(c) + " upfront (your rate)" : (P.upfront === "reduced" ? "A reduced fee you agree" :
               (P.upfront === "free" ? "Free" : "$0 upfront"));
      return { key: key, name: P.name, short: P.short, who: P.who, royalty: P.royalty, upfront: up, status: st,
               reasons: why, kplus: C.kplus_lines[kp], kplus_key: kp, quotes: P.quotes.slice() };
    }

    function evaluate(a, words, rate) {
      var h = hours(words), c = cost(h, rate);
      var paths = C.path_order.map(function (k) { return judge(k, a, c); });
      var by = {}; paths.forEach(function (p) { by[p.key] = p; });
      var order = (ORDER_BY_BUDGET[a.budget] || ORDER_BY_BUDGET.yes).slice();
      if (a.voice === "ai") order = ["vv"].concat(order.filter(function (k) { return k !== "vv"; }));
      var best = null;
      ["fits", "cond"].forEach(function (want) {
        if (best) return;
        for (var i = 0; i < order.length; i++) if (by[order[i]].status === want) { best = order[i]; return; }
      });
      var ranked = paths.slice().sort(function (x, y) {
        if (x.key === best) return -1; if (y.key === best) return 1;
        return RANK[x.status] - RANK[y.status] || order.indexOf(x.key) - order.indexOf(y.key);
      });
      var legacy = a.existing === "legacy" ? "legacy" : (a.existing === "new" ? "new" : (a.existing === "unsure" ? "unsure" : null));
      var cta = legacy === "legacy" || legacy === "unsure" ? "legacy" : (best === "vv" ? "free" : "produce");
      var hot = a.existing === "no" && a.voice !== "ai" && (a.budget === "yes" || a.budget === "part") &&
                C.hot_stages.indexOf(a.stage) >= 0;
      return { hours: h, cost: c, cost_text: money(c), paths: ranked, best: best,
               best_name: best ? by[best].name : null, legacy: legacy, cta: cta, hot: hot };
    }

    function summary(a, R, words, rate) {
      var st = { fits: "fits", cond: "if", no: "no" };
      var stage = C.stages.filter(function (s) { return s.key === a.stage; })[0];
      return [(R.hot ? "HOT: " : "") + "Audiobook Planner",
        words + "w = " + R.hours + "h", "rate $" + rate + "/h = " + R.cost_text,
        "best " + (R.best_name || "none"),
        R.paths.map(function (p) { return p.key + " " + st[p.status]; }).join(", "),
        "existing " + a.existing, "voice " + a.voice, "budget " + a.budget, "wide " + a.wide, "select " + a.select,
        "vv " + a.vv, "timing " + (stage ? stage.label : "n/a")].join(" | ");
    }

    return { hours: hours, cost: cost, money: money, daysLeft: daysLeft, evaluate: evaluate, summary: summary };
  }

  var api = { create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealAudiobook = api;
})(typeof window !== "undefined" ? window : this);
