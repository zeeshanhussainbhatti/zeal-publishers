/* Zeal Publishers - the Ghostwriting Plan's engine (Job 32, /ghostwriting-services#ghostwriting-plan).
 * Twin of portal/ghostwriting_plan.py: scripts/check_ghostwriting_pillar.py runs both on the same answers and the same
 * `today` and fails on any difference. The price itself is gw-engine.js (window.ZealGW), the SAME maths as the
 * Ghostwriting Cost & Payback Planner and ghostwriting_pricing.estimate: pages x the per-page rate ($7 to $20). Everything arrives as data (P =
 * ghostwriting_plan.config()); nothing is typed here. Browser global (window.ZealGWPlan) and Node module. */
(function (root) {
  "use strict";
  function create(P, gwApi) {
    var GW = (gwApi || root.ZealGW).create(P.gw);
    var BOOK = {}, LEN = {}, INV = {}, HAVE = {};
    P.books.forEach(function (b) { BOOK[b.key] = b; });
    P.lengths.forEach(function (l) { LEN[l.key] = l; });
    P.involve.forEach(function (i) { INV[i.key] = i; });
    P.have.forEach(function (h) { HAVE[h.key] = h; });

    function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
    function money(v) { return "$" + num(v); }
    function monthsAhead(target, today) {
      var m = /^(\d{4})-(\d{2})$/.exec(target || "");
      if (!m || +m[2] < 1 || +m[2] > 12) return null;
      var t = today ? new Date(today + "T00:00:00") : new Date();
      return (+m[1] - t.getFullYear()) * 12 + (+m[2] - (t.getMonth() + 1));
    }
    // The fourth tap -> the target month, "YYYY-MM" ("" for "no date yet" or an unknown key). Twin: target_for.
    function targetFor(when, today) {
      var w = null;
      P.when.forEach(function (x) { if (x.key === when) w = x; });
      if (!w || w.months === null) return "";
      var t = today ? new Date(today + "T00:00:00") : new Date();
      var m = t.getMonth() + w.months, y = t.getFullYear() + Math.floor(m / 12), mm = m % 12 + 1;
      return y + "-" + (mm < 10 ? "0" : "") + mm;
    }
    function isHot(involve, target, have, today) {
      var ahead = monthsAhead(target, today);
      var soon = ahead !== null && ahead >= 0 && ahead <= P.hot_months;
      return soon || (P.hot_involve.indexOf(involve) >= 0 && P.hot_have.indexOf(have) >= 0);
    }
    function normalise(a) {
      a = a || {};
      var target = String(a.target || "");
      return { book: BOOK[a.book] ? a.book : "unsure", length: LEN[a.length] ? a.length : "unsure",
               involve: INV[a.involve] ? a.involve : "for_me", have: HAVE[a.have] ? a.have : "idea",
               target: monthsAhead(target, "2026-01-01") !== null ? target : "" };
    }
    function hours(s) { return Math.floor(s * P.interview_minutes[0] / 60) + "-" + Math.floor(s * P.interview_minutes[1] / 60); }
    function pagesFor(type, length) {
      var t = GW.type(type), pos = (LEN[length] || LEN.unsure).pos, step = P.gw.page_step;
      return Math.round((t.min_pages + pos * (t.max_pages - t.min_pages)) / step) * step;
    }
    function editing(cat, words) {
      var r = P.efa[cat], lo = r.dev[0] + r.copy[0] + r.proof[0], hi = r.dev[1] + r.copy[1] + r.proof[1];
      return { edit_low: Math.floor((words * lo + 5000) / 10000) * 10, edit_high: Math.floor((words * hi + 5000) / 10000) * 10 };
    }
    function evaluate(a, today) {
      a = normalise(a);
      var book = BOOK[a.book], inv = INV[a.involve], ahead = monthsAhead(a.target, today);
      var timeline = (ahead !== null && ahead >= 0 && ahead < P.rush_months) ? "rush" : "standard";
      var out = { book: a.book, type: book.type, route: inv.route, timeline: timeline, months: ahead, pages: null,
                  words: null, sessions: null, hours: "", total: null, rate_cents: null, rate: "", price: "", pub_low: null,
                  pub_high: null, coach: null, hot: isHot(a.involve, a.target, a.have, today) };
      if (book.type) {
        var t = GW.type(book.type), pages = pagesFor(book.type, a.length);
        var e = GW.estimate(pages, "standard", t.sessions, P.gw.revisions[0].rounds);
        out.pages = pages; out.words = e.words; out.sessions = t.sessions; out.hours = hours(t.sessions);
        out.total = e.total; out.rate_cents = e.rate_cents; out.rate = e.rate; out.price = e.text;
        out.pub_low = t.min_price; out.pub_high = t.max_price;
      } else if (a.book === "unsure") {
        out.price = "$" + P.gw.min_rate + "-$" + P.gw.max_rate + " a page";
      }
      if (inv.route === "coach") {
        var c = { hour_lo: P.coach_hour[0], hour_hi: P.coach_hour[1], cat: book.cat, edit_low: null, edit_high: null };
        if (out.words) { var ed = editing(book.cat, out.words); c.edit_low = ed.edit_low; c.edit_high = ed.edit_high; }
        out.coach = c;
      }
      return out;
    }
    function summary(a, r) {
      a = normalise(a);
      var est = r.total !== null ? money(r.total) + " @ " + r.rate + "/p"
              : (a.book === "unsure" ? "$" + P.gw.min_rate + "-$" + P.gw.max_rate + "/p" : "-");
      var parts = [(r.hot ? "HOT: " : "") + "GW Plan", a.book, r.pages ? r.pages + "p" : "-", a.involve,
                   "have " + a.have, "date " + (a.target || "-"), "est " + est];
      return parts.join(" | ").slice(0, P.summary_max);
    }
    return { evaluate: evaluate, summary: summary, normalise: normalise, monthsAhead: monthsAhead, targetFor: targetFor, money: money, num: num,
             pagesFor: pagesFor, editing: editing, hours: hours,
             book: function (k) { return BOOK[k]; }, involve: function (k) { return INV[k]; }, length: function (k) { return LEN[k]; },
             plan: function (k) { return P.plans[k] || []; } };
  }
  var api = { create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZealGWPlan = api;
})(typeof window !== "undefined" ? window : this);
