/* Draft to Shelf: the game engine (pure logic, no DOM).
 * Twin of portal/dts_engine.py. Both read ONLY the data in portal/game_draft_to_shelf.py
 * (handed to the page as the #dts-data JSON island) and follow the order documented
 * there, so a result code replays identically in the browser and on the server.
 * Loadable in a browser (window.DTSEngine) and in node (module.exports) for parity tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DTSEngine = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function make(G) {
    var AUTH = {}, BY_LETTER = {};
    G.authors.forEach(function (a) { AUTH[a.key] = a; BY_LETTER[a.letter] = a; });
    var SLOTS = {};
    G.rules.slots.forEach(function (s) { SLOTS[s.after] = s; });

    function view(opt, author) {
      var o = {}, k, ov = (opt.by_author || {})[author] || {};
      for (k in opt) if (k !== "by_author") o[k] = opt[k];
      for (k in ov) o[k] = ov[k];
      return o;
    }
    function has(s, f) { return s.flags[f] === true; }
    function cond(c, s) {
      if (!c) return true;
      for (var k in c) {
        var v = c[k], st;
        if (k === "flag" && !has(s, v)) return false;
        if (k === "not_flag" && has(s, v)) return false;
        if (k === "author" && v.indexOf(s.author) < 0) return false;
        if (k === "min") for (st in v) if (s[st] < v[st]) return false;
        if (k === "below") for (st in v) if (s[st] >= v[st]) return false;
        if (k === "any" && !v.some(function (x) { return cond(x, s); })) return false;
        if (k === "all" && !v.every(function (x) { return cond(x, s); })) return false;
      }
      return true;
    }
    function clamp(s) {
      s.quality = Math.max(0, Math.min(100, s.quality));
      s.reach = Math.max(0, Math.min(100, s.reach));
    }
    function newRun(author, seed) {
      var a = AUTH[author], rnd = mulberry32(seed >>> 0), R = [];
      for (var i = 0; i < 4; i++) R.push(rnd());
      return { author: author, seed: seed >>> 0, R: R, budget: a.budget, budget_start: a.budget, spent: 0,
               months: G.start.months, energy: a.energy, quality: 0, reach: 0, flags: {},
               reveal: "none", exhausted: false, picks: [], pickIdx: [], events: [], evIdx: [], shown: {} };
    }
    function cost(o, k) { return ((o.cost || {})[k]) || 0; }
    function affordable(s, o) { return cost(o, "budget") <= s.budget; }

    /* Apply one author-resolved option. Returns {lines, delta} for the UI. */
    function apply(s, o) {
      var before = snap(s), lines = [o.outcome || ""], roll = null;
      var spend = cost(o, "budget");
      s.budget -= spend; s.spent += Math.max(0, spend);
      s.months -= cost(o, "months");
      var e = s.energy - cost(o, "energy");
      if (e < 0 && !s.exhausted) {
        s.exhausted = true; s.flags.exhausted = true;
        s.quality += G.rules.exhausted_quality;
      }
      s.energy = Math.max(0, Math.min(G.start.energy_max, e));
      if (o.roll) { roll = o.roll[0] + Math.floor(s.R[0] * (o.roll[1] - o.roll[0] + 1)); s.quality += roll; }
      var add = o.add || {}, k;
      for (k in add) s[k] += add[k];
      clamp(s);
      (o.flags || []).forEach(function (f) { s.flags[f] = true; });
      if (o.reveal === "exact" || (o.reveal === "rough" && s.reveal === "none")) s.reveal = o.reveal;
      (o.bonus || []).forEach(function (b) {
        if (!cond(b["if"], s)) return;
        var ba = b.add || {};
        for (var bk in ba) s[bk] += ba[bk];
        clamp(s);
        lines.push(b.say || "");
      });
      return { lines: lines, before: before, after: snap(s), roll: roll };
    }
    function snap(s) {
      return { budget: s.budget, months: s.months, energy: s.energy, quality: s.quality, reach: s.reach };
    }
    /* After a chapter: reveal + lateness. Returns {late: n} when the lateness rule fired. */
    function afterChapter(s, key) {
      var r = G.rules, out = {};
      if (key === r.reveal_after) { out.revealed = s.reveal !== "exact"; s.reveal = "exact"; }
      if (key === r.late_after && s.months < 0) {
        s.flags.late = true;
        out.late = -s.months; out.lateReach = r.late_reach_per_month * (-s.months);
        s.reach -= out.lateReach; clamp(s);
      }
      return out;
    }
    function drawEvent(s, slot) {
      var pool = G.events.filter(function (e) {
        return e.slots.indexOf(slot.n) >= 0 && !s.shown[e.key] && cond(e["if"], s);
      });
      var total = slot.none_weight + pool.reduce(function (t, e) { return t + e.weight; }, 0);
      if (total <= 0) return null;
      var x = s.R[slot.n] * total, cum = slot.none_weight;
      if (x < cum) return null;
      for (var i = 0; i < pool.length; i++) { cum += pool[i].weight; if (x < cum) return pool[i]; }
      return pool.length ? pool[pool.length - 1] : null;
    }
    function ending(s) {
      for (var i = 0; i < G.endings.length; i++) if (cond(G.endings[i]["if"], s)) return G.endings[i];
      return G.endings[G.endings.length - 1];
    }
    function metrics(s) {
      return AUTH[s.author].metrics.map(function (m) {
        var n = Math.floor((m.q * s.quality + m.r * s.reach) / m.div);
        for (var f in m.flags) if (has(s, f)) n += m.flags[f];
        n = Math.max(0, n);
        return { n: n, label: n === 1 ? m.one : m.label };
      });
    }
    function qualityWord(q) {
      var w = G.quality_words[0][1];
      G.quality_words.forEach(function (p) { if (q >= p[0]) w = p[1]; });
      return w;
    }
    function encode(s) {
      return AUTH[s.author].letter + "-" + s.pickIdx.join("") + "-" + s.evIdx.join("") + "-" + (s.seed >>> 0).toString(36);
    }
    /* Replay a whole run from its parts. Throws on anything impossible. */
    function simulate(author, picks, evPicks, seed) {
      var s = newRun(author, seed), ei = 0;
      G.chapters.forEach(function (ch, ci) {
        var k = picks[ci];
        if (!(k >= 0 && k < ch.options.length)) throw new Error("bad chapter pick");
        var o = view(ch.options[k], author);
        if (!affordable(s, o)) throw new Error("over budget");
        s.picks.push(o.key); s.pickIdx.push(k);
        apply(s, o); afterChapter(s, ch.key);
        var sl = SLOTS[ch.key];
        if (sl) {
          var ev = drawEvent(s, sl);
          if (ev) {
            if (ei >= evPicks.length) throw new Error("missing event pick");
            var j = evPicks[ei++];
            if (!(j >= 0 && j < ev.options.length)) throw new Error("bad event pick");
            var eo = view(ev.options[j], author);
            if (!affordable(s, eo)) throw new Error("over budget (event)");
            s.shown[ev.key] = true; s.events.push([ev.key, eo.key]); s.evIdx.push(j);
            apply(s, eo);
          }
        }
      });
      if (ei !== evPicks.length) throw new Error("extra event picks");
      s.ending = ending(s); s.metrics = metrics(s);
      return s;
    }
    function decode(code) {
      var m = /^([a-z])-([0-9]{8})-([0-9]{0,3})-([0-9a-z]{1,7})$/.exec(String(code || "").trim().toLowerCase());
      if (!m) return null;
      var a = BY_LETTER[m[1]], seed = parseInt(m[4], 36);
      if (!a || seed > 0xFFFFFFFF) return null;
      try {
        var s = simulate(a.key, m[2].split("").map(Number), m[3] ? m[3].split("").map(Number) : [], seed);
        s.code = encode(s);
        return s;
      } catch (e) { return null; }
    }
    function shareLine(s) {
      var top = s.metrics.filter(function (m) { return m.n > 0; })[0];
      var p = ["My book: " + s.ending.name];
      if (top) p.push(top.n + " " + top.label);
      p.push(G.title);
      return p.join(" · ");
    }
    return { G: G, AUTH: AUTH, SLOTS: SLOTS, view: view, cond: cond, newRun: newRun, affordable: affordable,
             apply: apply, afterChapter: afterChapter, drawEvent: drawEvent, ending: ending,
             metrics: metrics, qualityWord: qualityWord, encode: encode, simulate: simulate,
             decode: decode, shareLine: shareLine, cost: cost };
  }
  return { make: make, mulberry32: mulberry32 };
});
