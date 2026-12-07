/* Zeal Publishers — first-party attribution + universal form capture.
 * Drop on any Zeal page (our Railway pages OR the WordPress site via the Zeal
 * Connector plugin). It (1) captures UTM/click-ids + referrer + landing page on
 * the first visit and remembers them (first-touch), (2) mints a persistent
 * visitor id, (3) attaches those as hidden fields to every form so /inbound
 * records exactly where each lead came from. No dependencies, no external calls. */
(function () {
  "use strict";
  var ATTR = "zeal_attr", VID = "zeal_vid", DAYS = 365;
  var UTMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term",
              "utm_content", "gclid", "fbclid"];

  function getCookie(name) {
    var m = document.cookie.match("(^|;)\\s*" + name + "\\s*=\\s*([^;]+)");
    return m ? decodeURIComponent(m.pop()) : "";
  }
  function setCookie(name, val, days) {
    var d = new Date();
    d.setTime(d.getTime() + days * 864e5);
    document.cookie = name + "=" + encodeURIComponent(val) +
      ";expires=" + d.toUTCString() + ";path=/;SameSite=Lax";
  }
  function uuid() {
    return "xxxxxxxxxxxx4xxx".replace(/x/g, function () {
      return ((Math.random() * 16) | 0).toString(16);
    }) + "-" + Date.now().toString(16);
  }

  // persistent visitor id
  var vid = getCookie(VID);
  if (!vid) { vid = uuid(); setCookie(VID, vid, DAYS); }

  // first-touch attribution — captured once, never overwritten
  var attr = {};
  try { attr = JSON.parse(getCookie(ATTR) || "{}"); } catch (e) { attr = {}; }
  if (!attr._t) {
    var q = new URLSearchParams(window.location.search);
    UTMS.forEach(function (k) { if (q.get(k)) attr[k] = q.get(k); });
    // Instagram's in-app browser sends no referrer, so it would look like direct traffic. A page that
    // knows its own source (/start, the bio link) passes it in window.ZEAL_FIRST_TOUCH; otherwise the
    // user agent ("... Instagram 312.0 ...") is enough to credit Instagram. Only on the first touch.
    var hint = window.ZEAL_FIRST_TOUCH || null;
    if (!attr.utm_source && hint && hint.utm_source) {
      ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) { if (hint[k]) attr[k] = hint[k]; });
    } else if (!attr.utm_source && /instagram/i.test(navigator.userAgent || "")) {
      attr.utm_source = "instagram"; attr.utm_medium = "social";
    }
    attr.landing_page = window.location.pathname + window.location.search;
    attr.referrer = document.referrer || "";
    attr._t = new Date().toISOString();
    setCookie(ATTR, JSON.stringify(attr), DAYS);
  }

  function fields() {
    var f = {
      aid: vid, visitor_id: vid,
      referrer: attr.referrer || document.referrer || "",
      landing_page: attr.landing_page || (location.pathname + location.search)
    };
    UTMS.forEach(function (k) { if (attr[k]) f[k] = attr[k]; });
    return f;
  }

  function attach(form) {
    if (!form || form.nodeName !== "FORM" || form.__zeal) return;
    form.__zeal = 1;
    var f = fields();
    Object.keys(f).forEach(function (k) {
      if (form.querySelector('[name="' + k + '"]')) return;
      var i = document.createElement("input");
      i.type = "hidden"; i.name = k; i.value = f[k];
      form.appendChild(i);
    });
  }
  function attachAll() {
    var forms = document.getElementsByTagName("form");
    for (var i = 0; i < forms.length; i++) attach(forms[i]);
  }

  if (document.readyState !== "loading") attachAll();
  else document.addEventListener("DOMContentLoaded", attachAll);
  // catch forms injected later (AJAX widgets / page builders) at submit time
  document.addEventListener("submit", function (e) { attach(e.target); }, true);

  window.ZealAttr = { vid: vid, attr: attr, fields: fields, attach: attach };

  // One page view per page per tab session, for Lead HQ's conversion-by-page table (POST /t/v, routes_geo).
  // Aggregate counts only: the server keeps "this page was viewed N times today", nothing about who.
  // sessionStorage (cleared when the tab closes) stops reloads counting twice. Skipped under Do Not Track.
  try {
    var dnt = navigator.doNotTrack === "1" || window.doNotTrack === "1";
    var vkey = "zv:" + location.pathname;
    if (!dnt && !sessionStorage.getItem(vkey)) {
      sessionStorage.setItem(vkey, "1");
      var body = JSON.stringify({ p: location.pathname });
      if (navigator.sendBeacon) navigator.sendBeacon("/t/v", new Blob([body], { type: "text/plain" }));
      else fetch("/t/v", { method: "POST", body: body, keepalive: true, credentials: "omit" });
    }
  } catch (e) { /* counting must never break a page */ }
})();
