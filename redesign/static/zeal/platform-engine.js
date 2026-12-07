/* Zeal Publishers - the 2026 Platform Price & Spine Planner engine (Job 12). Facts and copy arrive as data from
 * portal/platform_content.py (official KDP, IngramSpark and B&N Press pages, dated); this file only does the
 * arithmetic the platforms publish. Pure functions, shared by /book-royalty-calculator and
 * /book-cover-size-calculator. Browser global (window.ZealPlatform) and Node module
 * (scripts/check_platform_planner.py runs it against values worked straight from the official formulas).
 *
 * Rounding: money to the cent (half up) at each step we show, inches to 3 decimals for display only (the
 * template geometry keeps full precision). IngramSpark's market access fee rounds down, as in its own
 * example ($20.00 -> $0.37). Minimum list prices round up, so the royalty never dips below zero. */
(function (root) {
  "use strict";
  var EPS = 1e-6;
  function r2(x) { return Math.round(x * 100 + (x >= 0 ? EPS : -EPS)) / 100; }
  function floor2(x) { return Math.floor(x * 100 + EPS) / 100; }
  function ceil2(x) { return Math.ceil(x * 100 - EPS) / 100; }
  function r3(x) { return Math.round(x * 1000 + EPS) / 1000; }
  function money(x) {
    if (x === null || x === undefined || isNaN(x)) return "n/a";
    var neg = x < 0, s = Math.abs(r2(x)).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "−$" : "$") + s;
  }
  function inch(x) { return r3(x).toFixed(3); }
  function fill(t, o) { return t.replace(/\{(\w+)\}/g, function (_, k) { return o[k] !== undefined ? o[k] : "{" + k + "}"; }); }

  function create(C) {
    var K = C.kdp, EB = C.ebook, IS = C.ingram, BN = C.bn, CV = C.cover;

    /* ---------------- trims, ink, page ranges ---------------- */
    function trims(format) { return format === "hardcover" ? C.hc_trims : C.pb_trims; }
    function trim(format, key) { var t = trims(format); for (var i = 0; i < t.length; i++) if (t[i].key === key) return t[i]; return null; }
    function isLarge(t) { return t.w > K.large_w || t.h > K.large_h; }
    function trimLabel(t) { return t.w + " x " + t.h; }
    function inks(format) { return format === "hardcover" ? C.hc_inks : C.ink_order; }
    function pageRange(format, ink, key) { var t = trim(format, key); return t && t.pages[ink] ? t.pages[ink] : null; }

    /* ---------------- KDP printing cost (Amazon.com) ---------------- */
    function bandsFor(format, ink) {
      var P = C.print_cost[format];
      if (ink === "bw_white" || ink === "bw_cream") return P.bw;
      return P[ink] || null;
    }
    function printCost(format, ink, key, pages) {
      var t = trim(format, key), out = { ok: false, src: C.print_src[format] };
      if (!t) { out.error = "trim"; return out; }
      var range = pageRange(format, ink, key);
      if (!range) { out.error = "ink"; return out; }
      out.range = range;
      if (!(pages >= range[0] && pages <= range[1])) { out.error = "pages"; return out; }
      var bands = bandsFor(format, ink), large = isLarge(t), band = null;
      for (var i = 0; i < bands.length; i++) if (pages >= bands[i].pages[0] && pages <= bands[i].pages[1]) band = bands[i];
      if (!band) {   // a page count KDP's table skips (e.g. 41 premium color, 113 groundwood, 109 hardcover black)
        out.error = "gap";
        out.gap = { a: bands[0].pages[0] + "-" + bands[0].pages[1], b: bands[1].pages[0] + "-" + bands[1].pages[1] };
        return out;
      }
      var fp = large ? band.large : band.reg;
      out.ok = true; out.large = large; out.fixed = fp[0]; out.per = fp[1]; out.band = band.pages;
      out.fixedOnly = fp[1] === 0;
      out.cost = r2(fp[0] + pages * fp[1]);
      return out;
    }

    /* ---------------- KDP print royalty, Expanded Distribution, minimum price ---------------- */
    function kdpRate(price) { return price >= K.high_min - EPS ? K.rate_high : K.rate_low; }
    function kdpRoyalty(price, cost) { return r2(kdpRate(price) * price - cost); }
    function edRoyalty(price, cost) { return r2(K.ed_rate * price - cost); }
    function minList(cost) {
      var low = ceil2(cost / K.rate_low);
      if (low <= K.low_max + EPS) return low;
      return Math.max(K.high_min, ceil2(cost / K.rate_high));
    }

    /* ---------------- IngramSpark ---------------- */
    function isPrint(format, ink, key, pages) {
      // IngramSpark's 2026 rate card: cost per page x pages + cost per unit. null = type IngramSpark's own figure.
      var t = trim(format, key), paper = C.inks[ink] && C.inks[ink].is, out = { ok: false, src: "is_rate" };
      if (!t || !paper) { out.why = "paper"; return out; }
      if (t.w > t.h) { out.why = "landscape"; return out; }
      var rows = IS.rate[format] && IS.rate[format][paper];
      if (!rows) { out.why = "paper"; return out; }
      var maxT = IS.trim_max[format][paper === "creme" ? "creme" : "white"], minT = IS.trim_min[format];
      if (t.w > maxT[0] + EPS || t.h > maxT[1] + EPS || t.w < minT[0] - EPS || t.h < minT[1] - EPS) { out.why = "trim"; return out; }
      if (!(pages >= rows.pages[0] && pages <= rows.pages[1])) { out.why = "pages"; return out; }
      var size = t.w < IS.small_below ? "small" : "large", row = rows[size];
      if (!row) { out.why = "row"; out.size = size; return out; }
      out.ok = true; out.size = size; out.unit = row[0]; out.per = row[1];
      out.cost = r2(row[0] + pages * row[1]);
      return out;
    }
    function isComp(price, discountPct, cost) {
      var wholesale = r2(price * (1 - discountPct / 100)), fee = floor2(price * IS.fee);
      return { wholesale: wholesale, fee: fee, comp: r2(wholesale - cost - fee) };
    }

    /* ---------------- B&N Press ---------------- */
    function bnPrint(price, cost) { return cost === null || cost === undefined || cost === "" ? null : r2(BN.print_rate * price - cost); }
    function bnEbook(price) { return price >= BN.ebook_min - EPS ? r2(BN.ebook_rate * price) : null; }

    /* ---------------- KDP ebook (Amazon.com, no VAT on US sales) ---------------- */
    function delivery(mb) { return Math.max(EB.delivery_min, r2(EB.delivery_per_mb * mb)); }
    function min35(mb) { for (var i = 0; i < EB.min35.length; i++) { var c = EB.min35[i]; if (c[0] === null || mb < c[0]) return c[1]; } return 2.99; }
    function maxEbook70(printPrice) { return floor2(EB.below_print * printPrice); }
    function ebook(price, mb, printPrice) {
      var d = delivery(mb), inBand = price >= EB.band70[0] - EPS && price <= EB.band70[1] + EPS;
      var cap = printPrice ? maxEbook70(printPrice) : null, under = cap === null || price <= cap + EPS;
      var r70 = r2(EB.r70 * (price - d)), r35 = r2(EB.r35 * price), ok70 = inBand && under;
      return { delivery: d, r70: r70, r35: r35, eligible70: ok70, inBand: inBand, cap20: cap, under20: under,
               rate: ok70 ? EB.r70 : EB.r35, royalty: ok70 ? r70 : r35, min: min35(mb),
               valid: price >= min35(mb) - EPS && price <= EB.max35 + EPS };
    }

    /* ---------------- the free calculator: everything for one state ---------------- */
    function evaluate(s) {
      var R = { format: s.format, price: s.price, tips: [], errors: [] };
      if (s.format === "ebook") {
        var e = ebook(s.price, s.mb, s.printPrice || null);
        R.ebook = e; R.kdp = e.royalty; R.kdpRate = e.rate;
        R.bn = bnEbook(s.price);
        if (!e.valid) R.errors.push(s.price > EB.max35 ? "eb_max" : "eb_min");
        if (e.inBand && e.cap20 !== null && !e.under20) R.tips.push(fill(C.tips.eb_20_fail, { price: money(s.price), print: money(s.printPrice), max: money(e.cap20) }));
        else if (e.cap20 !== null) R.tips.push(fill(C.tips.eb_20, { max: money(e.cap20), print: money(s.printPrice) }));
        if (s.price > EB.band70[1] + EPS) R.tips.push(fill(C.tips.eb_over, { a: money(ebook(12.99, s.mb, null).r70), b: money(ebook(13.99, s.mb, null).r35) }));
        if (s.price < EB.band70[0] - EPS) R.tips.push(fill(C.tips.eb_under, { b: money(ebook(2.99, s.mb, null).r70) }));
        if (e.eligible70) R.tips.push(fill(C.tips.eb_delivery, { d: money(e.delivery), mb: s.mb }));
        R.tips.push(fill(C.tips.eb_min35, { mb: s.mb, min: money(e.min) }));
        R.tips.push(C.tips.eb_band);
        R.ownCopies = own(s.own, R.kdp);
        return R;
      }
      var pc = printCost(s.format, s.ink, s.trim, s.pages);
      R.print = pc;
      if (!pc.ok) {
        R.errors.push(pc.error);
        if (pc.error === "gap") R.tips.push(fill(C.tips.gap, { pages: s.pages, a: pc.gap.a, b: pc.gap.b }));
        return R;
      }
      var t = trim(s.format, s.trim);
      R.min = minList(pc.cost); R.belowMin = s.price < R.min - EPS; R.overMax = s.price > K.max_list + EPS;
      R.kdpRate = kdpRate(s.price); R.kdp = kdpRoyalty(s.price, pc.cost);
      R.ed = s.format === "paperback" ? edRoyalty(s.price, pc.cost) : null;
      var isp = isPrint(s.format, s.ink, s.trim, s.pages);
      R.isPrint = isp;
      var typed = s.isCost !== null && s.isCost !== undefined && s.isCost !== "";
      var isCost = typed ? +s.isCost : (C.is_prefill && isp.ok ? isp.cost : null);
      R.isCost = isCost; R.isCostTyped = typed;
      R.is = isCost === null ? null : isComp(s.price, s.isDisc, isCost);
      var bnCost = (s.bnCost !== null && s.bnCost !== undefined && s.bnCost !== "") ? +s.bnCost : null;
      R.bnCost = bnCost; R.bn = bnPrint(s.price, bnCost); R.bnFloorOk = s.price >= BN.print_floor - EPS;
      // tips, most useful first
      if (R.belowMin) R.tips.push(fill(C.tips.floor, { min: money(R.min), cost: money(pc.cost), rate: Math.round(100 * (R.min <= K.low_max ? K.rate_low : K.rate_high)) }));
      if (R.overMax) R.tips.push(C.tips.over_max);
      var at998 = kdpRoyalty(9.98, pc.cost), at999 = kdpRoyalty(9.99, pc.cost);
      if (R.min <= K.low_max + EPS && s.price <= K.low_max + EPS) {
        R.tips.push(fill(C.tips.step, { a: money(at998), b: money(at999), pct: at998 > 0 ? Math.round(100 * (at999 - at998) / at998) : "∞" }));
      } else if (R.min <= K.low_max + EPS && s.price >= K.high_min - EPS && s.price < 10.99 - EPS) {
        R.tips.push(fill(C.tips.step_down, { price: money(s.price), a: money(at998), b: money(R.kdp) }));
      }
      if (!R.bnFloorOk) R.tips.push(C.tips.bn_floor);
      if (pc.fixedOnly && s.format === "paperback" && (s.ink === "bw_white" || s.ink === "bw_cream")) R.tips.push(fill(C.tips.fixed_band, { cost: money(pc.cost) }));
      if (pc.large && !pc.fixedOnly) {
        var reg = bandsFor(s.format, s.ink).filter(function (b) { return s.pages >= b.pages[0] && s.pages <= b.pages[1]; })[0];
        R.tips.push(fill(C.tips.large, { trim: trimLabel(t), pp: money3(pc.per), pp_reg: money3(reg.reg[1]) }));
      }
      if (pc.large && t.w < IS.small_below) R.tips.push(fill(C.tips.is_small, { trim: trimLabel(t) }));
      if (s.isDisc < IS.discount_wide[0] || s.isDisc > IS.discount_wide[1]) R.tips.push(fill(C.tips.is_disc, { d: s.isDisc }));
      if (R.ed !== null && R.ed < 0) R.tips.push(fill(C.tips.ed_neg, { price: money(s.price), cost: money(pc.cost) }));
      if (s.format === "paperback") R.tips.push(C.tips.is_ed); else R.tips.push(C.tips.hc_ed);
      R.ownCopies = own(s.own, R.kdp);
      return R;
    }
    function money3(x) { return "$" + String(Math.round(x * 10000) / 10000); }   // per-page costs: $0.012, $0.0255
    function own(cost, royalty) {   // copies to earn back a cost the author typed in (no projection of sales)
      if (!(cost > 0) || !(royalty > 0)) return null;
      return Math.ceil(cost / royalty - EPS);
    }

    /* ---------------- the price ladder ---------------- */
    function ladder(s) {
      var rows = [], gates = [], floor, i;
      function rungs(from, n) { var out = []; for (var j = 0; j < n; j++) out.push(r2(from + j)); return out; }
      if (s.format === "ebook") {
        var lo = min35(s.mb), start = Math.max(0.99, Math.ceil(lo - 0.99 - EPS) + 0.99), cap = s.printPrice ? maxEbook70(s.printPrice) : null;
        if (s.price > start + 17) start = Math.ceil(s.price - 10 - 0.99 - EPS) + 0.99;
        var ps = rungs(start, 18);
        if (ps.indexOf(r2(s.price)) < 0 && s.price >= lo) ps.push(r2(s.price));
        ps.forEach(function (p) { var e = ebook(p, s.mb, s.printPrice || null); rows.push({ price: p, royalty: e.royalty, rate: e.rate, you: p === r2(s.price) }); });
        floor = { price: lo, label: "KDP's lowest ebook price at " + s.mb + " MB", src: "kdp_eb_list" };
        gates.push({ at: EB.band70[0], label: "KDP's 70% band starts", src: "kdp_eb_list", side: "up" });
        gates.push({ at: EB.band70[1], label: "70% band ends (since July 7, 2026)", src: "kdp_eb_list", side: "down" });
        if (cap !== null) gates.push({ at: cap, label: "20% below your " + money(s.printPrice) + " paperback", src: "kdp_eb_pricing", side: "down" });
      } else {
        var pc = printCost(s.format, s.ink, s.trim, s.pages);
        if (!pc.ok) return { rows: [], gates: [], floor: null, max: 0, ok: false };
        var m = minList(pc.cost), b = Math.ceil(m - 0.99 - EPS) + 0.99;
        if (s.price > b + 15) b = Math.ceil(s.price - 10 - 0.99 - EPS) + 0.99;
        var list = rungs(b, 16).filter(function (p) { return p <= K.max_list; });
        if (m <= K.low_max && list.indexOf(9.99) >= 0) list.push(9.98);
        if (list.indexOf(r2(s.price)) < 0 && s.price >= m && s.price <= K.max_list) list.push(r2(s.price));
        list.forEach(function (p) { rows.push({ price: p, royalty: kdpRoyalty(p, pc.cost), rate: kdpRate(p), you: p === r2(s.price) }); });
        floor = { price: m, label: "KDP's minimum list price for this book", src: "kdp_print_price" };
        if (m <= K.low_max) gates.push({ at: K.high_min, label: "KDP's 60% rate starts", src: s.format === "hardcover" ? "kdp_hc_royalty" : "kdp_pb_royalty", side: "up" });
        gates.push({ at: BN.print_floor, label: "B&N Press print minimum", src: "bn_price", side: "up" });
      }
      rows.sort(function (x, y) { return y.price - x.price; });
      var hi = rows.length ? rows[0].price : 0, lo2 = rows.length ? rows[rows.length - 1].price : 0;
      gates = gates.filter(function (g) { return g.at >= lo2 - EPS && g.at <= hi + EPS; });
      var max = 0; for (i = 0; i < rows.length; i++) max = Math.max(max, rows[i].royalty);
      return { rows: rows, gates: gates, floor: floor, max: max, ok: true };
    }

    /* ---------------- the cover (KDP paperback) ---------------- */
    function spine(ink, pages) { return pages * C.inks[ink].spine; }
    function spineText(pages) { return pages >= CV.spine_text_cc ? "yes" : (pages === CV.spine_text_min ? "borderline" : "no"); }
    function cover(key, pages, ink) {
      var t = trim("paperback", key), range = pageRange("paperback", ink, key), out = { ok: false };
      if (!t || !range) { out.error = "ink"; return out; }
      out.range = range;
      if (!(pages >= range[0] && pages <= range[1])) { out.error = "pages"; return out; }
      var b = CV.bleed, sp = spine(ink, pages), W = b + t.w + sp + t.w + b, H = b + t.h + b;
      var g = CV.safe, fv = CV.fold_var, x1 = b + t.w, x2 = x1 + sp;   // fold lines
      var bc = CV.barcode;
      out.ok = true; out.trim = t; out.spine = sp; out.width = W; out.height = H; out.bleed = b;
      out.spineText = spineText(pages); out.spineFactor = C.inks[ink].spine;
      out.rects = [   // inches from the top-left corner of the cover file
        { id: "file", x: 0, y: 0, w: W, h: H, label: "Full cover with bleed", src: "cv_width" },
        { id: "back", x: b, y: b, w: t.w, h: t.h, label: "Back cover", src: "cv_width" },
        { id: "spine", x: x1, y: b, w: sp, h: t.h, label: "Spine", src: C.inks[ink].spine_q },
        { id: "front", x: x2, y: b, w: t.w, h: t.h, label: "Front cover", src: "cv_width" },
        { id: "safe_back", x: b + g, y: b + g, w: t.w - g - fv, h: t.h - 2 * g, label: "Safe area", src: "text_safe" },
        { id: "safe_front", x: x2 + fv, y: b + g, w: t.w - g - fv, h: t.h - 2 * g, label: "Safe area", src: "text_safe" },
        { id: "barcode", x: x1 - CV.barcode_gap - bc[0], y: b + t.h - CV.barcode_gap - bc[1], w: bc[0], h: bc[1], label: "Barcode area", src: "bc_size" }
      ];
      if (sp > 2 * CV.spine_text_gap) out.rects.push({ id: "safe_spine", x: x1 + CV.spine_text_gap, y: b + g, w: sp - 2 * CV.spine_text_gap, h: t.h - 2 * g, label: "Spine text area", src: "st_margin" });
      return out;
    }

    /* ---------------- leads ---------------- */
    function hot(g) { return !!g && C.gate.hot_needs.indexOf(g.need) >= 0 && C.gate.hot_timing.indexOf(g.timing) >= 0; }
    function summary(page, s, g) {
      var parts = [(hot(g) ? "HOT: " : "") + "Platform Planner", page === "cover" ? "cover size page" : "royalty page"];
      if (page === "cover") {
        var c = cover(s.trim, s.pages, s.ink);
        parts.push("paperback " + s.trim + " " + s.pages + "p " + C.inks[s.ink].short);
        if (c.ok) parts.push("spine " + inch(c.spine) + " in", "wrap " + inch(c.width) + " x " + inch(c.height) + " in", "spine text " + c.spineText);
      } else if (s.format === "ebook") {
        var R = evaluate(s);
        parts.push("ebook " + s.mb + " MB", "list " + money(s.price), "KDP " + money(R.kdp) + " at " + Math.round(R.kdpRate * 100) + "%",
                   "B&N " + money(R.bn), s.printPrice ? "paperback " + money(s.printPrice) : "no print price");
      } else {
        var Q = evaluate(s);
        parts.push(s.format + " " + s.trim + " " + s.pages + "p " + C.inks[s.ink].short, "list " + money(s.price));
        if (Q.print && Q.print.ok) {
          parts.push("print " + money(Q.print.cost), "KDP " + money(Q.kdp));
          if (Q.ed !== null) parts.push("ED " + money(Q.ed));
          parts.push("IS " + (Q.is ? money(Q.is.comp) + " (" + s.isDisc + "%)" : "n/a"), "B&N " + (Q.bn === null ? "no print cost" : money(Q.bn)));
        }
      }
      var need = C.gate.needs.filter(function (n) { return g && n.key === g.need; })[0];
      var when = C.gate.timing.filter(function (n) { return g && n.key === g.timing; })[0];
      parts.push("needs " + (need ? need.label : "n/a"), "publishing " + (when ? when.label : "n/a"));
      return parts.join(" | ");
    }

    return { r2: r2, floor2: floor2, ceil2: ceil2, r3: r3, money: money, inch: inch, fill: fill,
             trims: trims, trim: trim, isLarge: isLarge, trimLabel: trimLabel, inks: inks, pageRange: pageRange,
             printCost: printCost, kdpRate: kdpRate, kdpRoyalty: kdpRoyalty, edRoyalty: edRoyalty, minList: minList,
             isPrint: isPrint, isComp: isComp, bnPrint: bnPrint, bnEbook: bnEbook,
             delivery: delivery, min35: min35, maxEbook70: maxEbook70, ebook: ebook,
             evaluate: evaluate, ladder: ladder, spine: spine, spineText: spineText, cover: cover,
             hot: hot, summary: summary };
  }

  var api = { create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealPlatform = api;
})(typeof window !== "undefined" ? window : this);
