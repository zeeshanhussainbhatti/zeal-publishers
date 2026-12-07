/* Zeal Publishers: the site-wide "Call me now" strip (templates/public/_callnow_strip.html).
 * POST /inbound with form_type=call_now (score 99) and zeal-capture.js attribution, the same contract as the call-me-now
 * forms on the executive and Christian pages. Vanilla, no libraries. */
(function () {
  "use strict";
  var form = document.querySelector("form[data-callnow-strip]");
  if (!form) return;
  var msg = form.querySelector(".z-callstrip__msg"), btn = form.querySelector("button[type=submit]");
  var path = location.pathname.replace(/^\/+|\/+$/g, "") || "home";
  var title = (document.title || "").split("|")[0].trim().slice(0, 90);

  function attribution(p) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; }
    return p;
  }
  function say(text, err) { msg.textContent = text; msg.classList.toggle("is-err", !!err); }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (form.elements.website && form.elements.website.value) return;          // a bot filled the hidden field
    var name = form.elements.name.value.trim(), cc = form.elements.phone_cc.value;
    var digits = form.elements.phone.value.replace(/\D/g, "").replace(/^0+/, "");
    if (!name) { say("Please add your name.", true); form.elements.name.focus(); return; }
    if (digits.length < 7) { say("Please enter a phone number we can reach you on.", true); form.elements.phone.focus(); return; }
    btn.disabled = true;
    fetch("/inbound", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attribution({ name: name, phone: cc + digits, page: path, form_type: "call_now",
        magnet: "Call me now strip", message: "CALL ME NOW | " + (title || path) + " (/" + (path === "home" ? "" : path) + ")" }))
    })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (d) {
        if (!d || !d.ok) { say((d && d.error) || "That didn't go through. Please ring us instead.", true); btn.disabled = false; return; }
        say("Your call request is in. A publishing consultant will ring you on " + cc + " " + digits + " as soon as one is free.");
        btn.querySelector("span").textContent = "Call requested";
        // No gtag call here: static/zeal/gtag-events.js already sends generate_lead for every accepted POST /inbound.
      })
      .catch(function () { say("Network error. Please ring us instead.", true); btn.disabled = false; });
  });
})();
