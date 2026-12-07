/* Zeal Publishers: tells Google Analytics (and, through it, Google Ads) when a visit turns into an enquiry.
 * Loaded only when GOOGLE_TAG_ID is set (public/_layout.html). These events (plus the live chat's, below), never
 * anything the visitor typed:
 *   generate_lead  a lead reached POST /inbound: JS tools via fetch (counted only when the server accepts it),
 *                  plain forms with action="/inbound" on submit
 *   phone_click    a tap on any tel: link (the header, the mobile call bar, the footer, a tool)
 *   whatsapp_click a tap on any wa.me link (click-to-chat; only while a WhatsApp number is configured)
 * Mark generate_lead (and phone_click if wanted) as key events in GA4, then import them into Google Ads. */
(function () {
  if (typeof window.gtag !== "function") return;
  var page = location.pathname;

  function lead(formType, how) {
    window.gtag("event", "generate_lead", { form_type: formType || "form", page_path: page, method: how });
  }

  function isInbound(url) {
    try { return new URL(url, location.href).pathname === "/inbound"; } catch (e) { return false; }
  }

  // JS tools post JSON to /inbound with fetch; count the lead once the server has accepted it.
  if (window.fetch) {
    var realFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
      var p = realFetch.apply(this, arguments);
      if (method === "POST" && isInbound(url)) {
        var formType = "";
        try { formType = JSON.parse((init && init.body) || "{}").form_type || ""; } catch (e) {}
        p.then(function (res) {
          if (!res.ok) return;
          res.clone().json().then(function (d) { if (!d || d.ok !== false) lead(formType, "tool"); }, function () { lead(formType, "tool"); });
        }, function () {});
      }
      return p;
    };
  }

  // Plain forms that post straight to /inbound (landing pages): the page navigates, so send with a beacon.
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f || f.nodeName !== "FORM" || !isInbound(f.getAttribute("action") || "")) return;
    var ft = f.querySelector('[name="form_type"]');
    window.gtag("event", "generate_lead", { form_type: (ft && ft.value) || "form", page_path: page, method: "form", transport_type: "beacon" });
  }, true);

  // Live chat (portal/static/zeal/chat.js): chat_open, chat_message, chat_lead. Never what anyone typed. A chat lead is
  // also a generate_lead (form_type live_chat), so Google Ads counts it like every other enquiry; the chat posts to
  // /chat/api/lead, not /inbound, so it isn't counted twice.
  document.addEventListener("zeal:chat", function (e) {
    var name = e.detail && e.detail.event;
    // Talk to our AI (Job 22, chat-voice.js) adds voice_start and voice_turn: counts only, never a word or a sound.
    if (["chat_open", "chat_message", "chat_lead", "voice_start", "voice_turn"].indexOf(name) < 0) return;
    window.gtag("event", name, { page_path: page });
    if (name === "chat_lead") lead("live_chat", "chat");
  });

  // Phone taps, wherever the number is.
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="tel:"]') : null;
    if (a) window.gtag("event", "phone_click", { page_path: page, transport_type: "beacon" });
    // WhatsApp click-to-chat (templating.whatsapp_link): counted like a phone tap; the message itself is never sent here.
    var w = e.target && e.target.closest ? e.target.closest('a[href^="https://wa.me/"]') : null;
    if (w) window.gtag("event", "whatsapp_click", { page_path: page, transport_type: "beacon" });
  }, true);
})();
