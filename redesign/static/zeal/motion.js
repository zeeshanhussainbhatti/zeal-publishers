/* Zeal Publishers - motion + interaction layer for every public page.
 * Vanilla, dependency-free, progressive: every feature is opt-in through a data
 * attribute and the page is fully usable without this file. Transform/opacity only.
 *
 *   [data-header]            sticky header: .is-scrolled, hide-on-scroll-down
 *   [data-menu-toggle]       mobile menu (Esc closes, focus managed, scroll locked)
 *   [data-reveal]            reveal on scroll (fade-up | fade | left | right | scale | clip)
 *   [data-stagger]           children with data-reveal get a stagger index (--i)
 *   [data-split]             headline words rise in, line by line
 *   [data-mbar]              mobile call bar; hidden while any [data-mbar-hide] is on screen
 *   [data-tabs]              accessible tabs (arrow keys, Home/End)
 *   [data-scrolly]           scrollytelling: steps drive [data-scrolly-stage] data-step
 *                            (a step is active once its [data-scrolly-anchor] passes the line)
 *   [data-parallax="0.1"]    gentle parallax (skipped under reduced motion)
 *   [data-spotlight]         pointer-following highlight (--mx/--my)
 *   select[data-cc-guess]    phone country code guessed from timezone (+1 stays default)
 *   [data-collapse-toggle]   button that expands a [data-collapse] list (adds .is-open)
 *   [data-steps-auto="n"]    plays data-step 0..n-1 once on screen (compact story band)
 */
(function () {
  "use strict";
  var doc = document, root = doc.documentElement;
  var RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var IO = "IntersectionObserver" in window;
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  /* ---------- One rAF-throttled scroll loop for everything ---------- */
  var scrollFns = [], ticking = false;
  function onScroll(fn) { scrollFns.push(fn); }
  function runScroll() {
    ticking = false;
    var y = window.scrollY;
    for (var i = 0; i < scrollFns.length; i++) scrollFns[i](y);
  }
  function queue() { if (!ticking) { ticking = true; requestAnimationFrame(runScroll); } }
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);

  /* ---------- Header ---------- */
  var header = doc.querySelector("[data-header]");
  if (header) {
    var lastY = window.scrollY;
    onScroll(function (y) {
      header.classList.toggle("is-scrolled", y > 8);
      if (!RM && !header.classList.contains("is-open")) {
        if (y > 520 && y > lastY + 4) header.classList.add("is-hidden");
        else if (y < lastY - 4 || y < 520) header.classList.remove("is-hidden");
      }
      lastY = y;
    });
  }

  /* ---------- Mobile menu ---------- */
  var toggle = doc.querySelector("[data-menu-toggle]");
  if (header && toggle) {
    var menu = doc.getElementById(toggle.getAttribute("aria-controls"));
    var label = toggle.querySelector(".z-sr-only");
    var mq = matchMedia("(max-width: 1023px)");
    var setOpen = function (open, returnFocus) {
      header.classList.toggle("is-open", open);
      root.classList.toggle("z-menu-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (label) label.textContent = open ? "Close menu" : "Open menu";
      if (open) {
        var first = menu && menu.querySelector("a, button");
        if (first) setTimeout(function () { first.focus(); }, 60);
      } else if (returnFocus) toggle.focus();
    };
    toggle.addEventListener("click", function () { setOpen(!header.classList.contains("is-open"), false); });
    doc.addEventListener("keydown", function (e) {
      if (!header.classList.contains("is-open")) return;
      if (e.key === "Escape") setOpen(false, true);
      if (e.key === "Tab" && mq.matches) {            // keep focus inside the open menu
        var f = $$("a[href], button", header).filter(function (el) { return el.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && doc.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && doc.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    if (menu) menu.addEventListener("click", function (e) { if (e.target.closest("a")) setOpen(false, false); });
    var mqChange = function () { if (!mq.matches) setOpen(false, false); };
    if (mq.addEventListener) mq.addEventListener("change", mqChange); else if (mq.addListener) mq.addListener(mqChange);
  }

  /* ---------- Split words (text + inline markup stay in the DOM for readers) ---------- */
  function split(el) {
    var n = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (k) {
        if (k.nodeType === 3) {
          var frag = doc.createDocumentFragment();
          k.textContent.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(doc.createTextNode(p)); return; }
            var w = doc.createElement("span"), wi = doc.createElement("span");
            w.className = "z-w"; wi.className = "z-wi"; wi.style.setProperty("--wi", n++);
            wi.textContent = p; w.appendChild(wi); frag.appendChild(w);
          });
          node.replaceChild(frag, k);
        } else if (k.nodeType === 1 && k.tagName !== "BR" && !k.classList.contains("z-w")) {
          walk(k);
        }
      });
    })(el);
  }

  /* ---------- Reveal on scroll ---------- */
  $$("[data-stagger]").forEach(function (p) {
    $$("[data-reveal]", p).forEach(function (el, i) {
      if (!el.style.getPropertyValue("--i")) el.style.setProperty("--i", i);
    });
  });
  if (!RM) $$("[data-split]").forEach(split);
  var revealables = $$("[data-reveal], [data-split]");
  function reveal(el) { el.classList.add("is-in"); }
  if (RM || !IO) {
    revealables.forEach(reveal);
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { reveal(en.target); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    revealables.forEach(function (el) { io.observe(el); });
  }

  /* ---------- Mobile call bar ---------- */
  var bar = doc.querySelector("[data-mbar]");
  if (bar) {
    doc.body.classList.add("has-mbar");
    var hiders = 0, past = false;
    var upd = function () { bar.classList.toggle("is-visible", past && hiders === 0); };
    onScroll(function (y) { past = y > innerHeight * 0.6; upd(); });
    if (IO) {
      var hideEls = $$("[data-mbar-hide]");
      var hio = new IntersectionObserver(function (es) {
        es.forEach(function (e) { e.target.__zOn = e.isIntersecting; });
        hiders = hideEls.filter(function (el) { return el.__zOn; }).length;
        upd();
      });
      hideEls.forEach(function (el) { hio.observe(el); });
    }
  }

  /* ---------- Tabs ---------- */
  $$("[data-tabs]").forEach(function (box) {
    var tabs = $$("[role=tab]", box);
    function select(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute("aria-selected", on ? "true" : "false");
        x.tabIndex = on ? 0 : -1;
        var p = doc.getElementById(x.getAttribute("aria-controls"));
        if (p) p.hidden = !on;
      });
      box.style.setProperty("--tab-i", tabs.indexOf(t));
      if (focus) t.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(t, false); });
      t.addEventListener("keydown", function (e) {
        var j = null;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "Home") j = 0;
        if (e.key === "End") j = tabs.length - 1;
        if (j !== null) { e.preventDefault(); select(tabs[j], true); }
      });
    });
    var cur = tabs.filter(function (t) { return t.getAttribute("aria-selected") === "true"; })[0] || tabs[0];
    if (cur) select(cur, false);
  });

  /* ---------- Scrollytelling: text steps scroll natively, the stage follows ---------- */
  $$("[data-scrolly]").forEach(function (box) {
    var stage = box.querySelector("[data-scrolly-stage]");
    var steps = $$("[data-scrolly-step]", box);
    if (!stage || !steps.length) return;
    // The step under a detection line (fraction of the viewport) is active. On small
    // screens the sticky stage covers the top of the viewport, so the line moves lower.
    var line = parseFloat(box.getAttribute("data-scrolly-line")) || 0.5;
    var lineSm = parseFloat(box.getAttribute("data-scrolly-line-sm")) || line;
    var sm = matchMedia("(max-width: 899px)");
    var cur = -1;
    function activate(i) {
      if (i === cur) return;
      cur = i;
      stage.setAttribute("data-step", i);
      box.setAttribute("data-step", i);
      steps.forEach(function (s, j) { s.classList.toggle("is-active", j === i); });
    }
    activate(0);
    function update() {
      var y = innerHeight * (sm.matches ? lineSm : line), pick = 0;
      for (var j = 0; j < steps.length; j++) {
        var a = steps[j].querySelector("[data-scrolly-anchor]") || steps[j];
        if (a.getBoundingClientRect().top <= y) pick = j;
      }
      activate(pick);
      var r = box.getBoundingClientRect();             // continuous 0..1 progress for rails
      var p = (y - r.top) / Math.max(1, r.height);
      box.style.setProperty("--progress", Math.min(1, Math.max(0, p)).toFixed(4));
    }
    onScroll(update);
    update();
  });

  /* ---------- Gentle parallax (only while on screen) ---------- */
  if (!RM) {
    var px = $$("[data-parallax]");
    if (px.length) {
      var live = typeof Set === "function" ? new Set() : null;
      if (IO && live) {
        var pio = new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); });
        }, { rootMargin: "20% 0px 20% 0px" });
        px.forEach(function (el) { pio.observe(el); });
      }
      onScroll(function () {
        px.forEach(function (el) {
          if (live && !live.has(el)) return;
          var f = parseFloat(el.getAttribute("data-parallax")) || 0.1;
          var r = el.getBoundingClientRect();
          var off = (r.top + r.height / 2 - innerHeight / 2) * -f;
          el.style.transform = "translate3d(0," + off.toFixed(1) + "px,0)";
        });
      });
    }
  }

  /* ---------- Pointer spotlight (fine pointers only) ---------- */
  if (window.matchMedia && matchMedia("(pointer: fine)").matches) {
    $$("[data-spotlight]").forEach(function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left).toFixed(0) + "px");
        el.style.setProperty("--my", (e.clientY - r.top).toFixed(0) + "px");
      });
    });
  }

  /* ---------- Phone country code: +1 stays the default; only a clear timezone match changes it ---------- */
  $$("select[data-cc-guess]").forEach(function (sel) {
    try {
      var tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "");
      var map = { "Europe/London": "+44", "Australia/": "+61", "Pacific/Auckland": "+64",
        "Europe/Dublin": "+353", "Asia/Kolkata": "+91", "Asia/Calcutta": "+91", "Asia/Karachi": "+92",
        "Asia/Dubai": "+971", "Asia/Riyadh": "+966", "Africa/Lagos": "+234",
        "Africa/Johannesburg": "+27", "Europe/Berlin": "+49", "Europe/Paris": "+33",
        "Europe/Madrid": "+34", "Europe/Amsterdam": "+31", "America/Mexico_City": "+52",
        "Asia/Manila": "+63", "Asia/Singapore": "+65" };
      for (var k in map) {
        if (tz.indexOf(k) === 0) {
          for (var o = 0; o < sel.options.length; o++) {
            if (sel.options[o].value === map[k]) { sel.selectedIndex = o; break; }
          }
          break;
        }
      }
    } catch (e) { /* keep +1 */ }
  });

  /* ---------- Phone field: friendly validation message, digits check ---------- */
  $$("input[data-phone]").forEach(function (inp) {
    inp.addEventListener("input", function () { inp.setCustomValidity(""); });
    inp.addEventListener("invalid", function () {
      var d = inp.value.replace(/\D/g, "");
      inp.setCustomValidity(d.length < 7 ? "Please enter a phone number we can reach you on." : "");
    });
    var form = inp.form;
    if (form && !form.__zPhone) {
      form.__zPhone = 1;
      form.addEventListener("submit", function (e) {
        var d = inp.value.replace(/\D/g, "");
        if (d.length < 7) {
          e.preventDefault();
          inp.setCustomValidity("Please enter a phone number we can reach you on.");
          inp.reportValidity();
          return;
        }
        var btn = form.querySelector("[type=submit]");
        if (btn) { btn.setAttribute("aria-busy", "true"); btn.classList.add("is-busy"); }
      });
    }
  });

  /* ---------- Collapsible lists (package inclusions on phones): a real button ---------- */
  $$("[data-collapse-toggle]").forEach(function (btn) {
    var list = doc.getElementById(btn.getAttribute("aria-controls"));
    if (!list) return;
    var more = btn.querySelector("[data-more]"), less = btn.querySelector("[data-less]");
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") !== "true";
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      list.classList.toggle("is-open", open);
      if (more) more.hidden = open;
      if (less) less.hidden = !open;
    });
  });

  /* ---------- Auto-stepping stage (the compact manuscript -> book band) ----------
   * [data-steps-auto="5"] plays data-step 0..n-1 once it is on screen, then rests on
   * the last state. [data-steps-delay] sets ms per step. Reduced motion: final state. */
  $$("[data-steps-auto]").forEach(function (box) {
    var n = parseInt(box.getAttribute("data-steps-auto"), 10) || 5;
    var ms = parseInt(box.getAttribute("data-steps-delay"), 10) || 1700;
    var dots = $$("[data-step-dot]", box);
    function set(i) {
      box.setAttribute("data-step", i);
      dots.forEach(function (d, j) { d.classList.toggle("is-active", j === i); d.classList.toggle("is-done", j < i); });
    }
    if (RM || !IO) { set(n - 1); return; }
    set(0);
    var started = false;
    var sio = new IntersectionObserver(function (es) {
      if (started || !es[0].isIntersecting) return;
      started = true; sio.disconnect();
      var i = 0;
      var t = setInterval(function () { i++; set(i); if (i >= n - 1) clearInterval(t); }, ms);
    }, { threshold: 0.45 });
    sio.observe(box);
  });

  window.ZealMotion = { onScroll: onScroll, split: split, reducedMotion: RM };
  root.classList.add("z-motion-ready");
})();
