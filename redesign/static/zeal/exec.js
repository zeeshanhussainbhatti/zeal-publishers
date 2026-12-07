/* Zeal Publishers - the executive pillar (Job 28): the small live estimate and "Call me now".
 * The price runs on gw-engine.js (window.ZealGW), the same maths as the Ghostwriting Planner and
 * portal/ghostwriting_pricing.estimate (the server renders the default with the Python twin). Numbers arrive as data
 * in #xp-data (ghostwriting_pricing.config()); nothing is typed here. "Call me now" posts /inbound
 * (form_type=call_now): name and phone only. Vanilla, no libraries. */
(function () {
  "use strict";
  var doc = document;
  function $(id) { return doc.getElementById(id); }
  var holder = $("xp-data");
  if (!holder) return;
  var DATA = JSON.parse(holder.textContent);

  /* ---------------- the live price (pages x the per-page rate; the timeline never changes it) ---------------- */
  if (window.ZealGW && $("xp-est")) {
    var GW = window.ZealGW.create(DATA.gw), IV = DATA.gw.interviews;
    var pages = $("xp-pages"), sess = $("xp-sess"), out = $("xp-est-v"), note = $("xp-est-note");
    var lastType = null;
    function val(name) { var el = doc.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ""; }
    function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
    function sessIndex(n) { var k = 0; IV.forEach(function (s, i) { if (s.sessions <= n) k = i; }); return k; }
    function render() {
      var type = val("xp-type") || "founder", t = GW.type(type);
      if (type !== lastType) {           // a new kind of book: its own typical length and interviews
        pages.value = t.pages; sess.value = sessIndex(t.sessions); lastType = type;
      }
      var p = +pages.value, s = IV[+sess.value], tl = val("xp-time") || "standard";
      var e = GW.estimate(p, "standard", s.sessions, DATA.gw.revisions[0].rounds);
      $("xp-pages-o").textContent = num(p) + " pages";
      $("xp-sess-o").textContent = s.label;
      out.textContent = e.text;
      note.textContent = "A " + t.short.toLowerCase() + " of " + num(p) + " pages (about " + num(p * DATA.gw.page_words) + " words) with " +
        s.label + " interviews, standard research and two revision rounds" + (tl === "rush" ? ", on a rush timeline" : "") +
        ". The timeline doesn't change the price.";
    }
    doc.querySelectorAll('input[name="xp-type"], input[name="xp-time"]').forEach(function (r) { r.addEventListener("change", render); });
    pages.addEventListener("input", render);
    sess.addEventListener("input", render);
    render();
  }

  /* ---------------- Call me now ---------------- */
  function attribution(p) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; }
    return p;
  }
  doc.querySelectorAll("form[data-callnow]").forEach(function (form) {
    var msg = form.querySelector(".xp-callnow__msg"), btn = form.querySelector("button");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var name = form.elements.name.value.trim(), cc = form.elements.phone_cc.value;
      var digits = form.elements.phone.value.replace(/\D/g, "").replace(/^0+/, "");
      msg.classList.remove("is-err");
      if (!name) { msg.textContent = "Please add your name."; msg.classList.add("is-err"); form.elements.name.focus(); return; }
      if (digits.length < 7) { msg.textContent = "Please enter a phone number we can reach you on."; msg.classList.add("is-err"); form.elements.phone.focus(); return; }
      btn.disabled = true;
      fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attribution({ name: name, phone: cc + digits, page: DATA.page, form_type: "call_now",
          magnet: "Executive ghostwriting page", segment: "E", message: "CALL ME NOW | Executive ghostwriting page" })) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok) { msg.textContent = (d && d.error) || "That didn't go through. Please ring us instead."; msg.classList.add("is-err"); btn.disabled = false; return; }
          msg.textContent = DATA.callback.replace("{phone}", cc + " " + digits);
          btn.querySelector("span").textContent = "Call requested";
        })
        .catch(function () { msg.textContent = "Network error. Please ring us instead."; msg.classList.add("is-err"); btn.disabled = false; });
    });
  });
})();
