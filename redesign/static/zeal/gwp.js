/* Zeal Publishers - the Ghostwriting Plan (Job 32, /ghostwriting-services#ghostwriting-plan): the page. Logic lives in
 * gwp-engine.js (twin: portal/ghostwriting_plan.py) on top of gw-engine.js (the SAME estimate as the Ghostwriting Cost &
 * Payback Planner); copy and every figure arrive in the #gw-data island from portal/ghostwriting_content.py through
 * ghostwriting_plan.config(). Vanilla, no libraries.
 *
 * Four taps, no typing: the kind of book, its length (skipped for a picture book), how involved, the date. Each tap moves
 * on by itself; Back goes back. The free result shows Zeal's per-page price for the book, the client's time and the
 * route that fits.
 * PRIVACY: the answers stay in this page. The gate sends /inbound only name, phone, email, the book, how involved, the
 * target month, what exists already (for the HOT rule) and a summary of 220 characters or fewer (engine.summary: keys
 * only, no free text). Motion: transform/opacity only; prefers-reduced-motion = final states, no auto-advance delay. */
(function () {
  "use strict";
  var doc = document;
  function $(id) { return doc.getElementById(id); }
  var holder = $("gw-data");
  if (!holder || !window.ZealGWPlan || !window.ZealGW) return;
  var DATA = JSON.parse(holder.textContent);
  var P = DATA.gp, PG = DATA.page;
  var E = window.ZealGWPlan.create(P);
  var RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var A = { book: "", length: "", involve: "", when: "", target: "", have: "idea" };
  var R = null, lead = null, step = 0, started = false, timer = null;

  /* ---------------- helpers ---------------- */
  function h(tag, attrs, kids) {
    var el = doc.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === "text") el.textContent = attrs[k];
      else el.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null && c !== "") el.appendChild(typeof c === "string" ? doc.createTextNode(c) : c); });
    return el;
  }
  function clear(el) { el.textContent = ""; return el; }
  function scrollTo(el) { if (el) el.scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "start" }); }
  function attribution(p) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k in f) if (p[k] == null) p[k] = f[k]; }
    return p;
  }
  function post(url, payload) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
  }
  function link(href, text) { return h("a", { href: href, text: text }); }
  function monthName(target) {
    var m = /^(\d{4})-(\d{2})$/.exec(target || "");
    return m ? MONTHS[+m[2] - 1] + " " + m[1] : "";
  }
  function gwType(key) { var out = null; P.gw.types.forEach(function (t) { if (t.key === key) out = t; }); return out; }
  function lower(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function perPage() { return "$" + P.gw.min_rate + "-$" + P.gw.max_rate + " a page"; }

  /* ---------------- the four taps ---------------- */
  var ALL = [
    { key: "book", title: "What kind of book is it?", hint: function () { return "Pick the closest. “Not sure yet” shows the per-page price."; },
      list: function () { return P.books; }, cls: "gw-cards--3" },
    { key: "length", title: "How long should it be?",
      hint: function () {
        var t = gwType(E.book(A.book).type);
        return t ? "A typical " + lower(t.short) + " runs " + t.min_pages + "-" + t.max_pages + " manuscript pages, about " + P.gw.page_words + " words a page." : "A rough idea is enough; it is scoped on the call.";
      },
      list: function () {
        var type = E.book(A.book).type;
        return P.lengths.map(function (l) {
          var hint = type ? (l.key === "unsure" ? "We'll use a typical length" : "About " + E.pagesFor(type, l.key) + " pages") : "";
          return { key: l.key, label: l.label, hint: hint };
        });
      }, cls: "gw-cards--2" },
    { key: "involve", title: "How involved do you want to be?", hint: function () { return "Every route keeps the ideas, the stories and the final say with you."; },
      list: function () { return P.involve; }, cls: "gw-cards--3" },
    { key: "when", title: "When would you like the manuscript finished?", hint: function () { return "Most books take about 3-6 months to a finished manuscript."; },
      list: function () { return P.when; }, cls: "gw-cards--3" },
  ];
  function steps() { return ALL.filter(function (s) { return !(s.key === "length" && A.book === "children"); }); }

  var stage = $("gw-stage");
  function dots() {
    var S = steps(), d = clear($("gw-dots"));
    S.forEach(function (_, i) { d.appendChild(h("li", { "class": i < step ? "is-done" : i === step ? "is-now" : "" })); });
    $("gw-count").textContent = "Tap " + (step + 1) + " of " + S.length;
    $("gw-back").hidden = step === 0;
  }
  function show(i) {
    if (timer) { clearTimeout(timer); timer = null; }
    var S = steps();
    step = Math.max(0, Math.min(i, S.length - 1));
    var Q = S[step];
    clear(stage);
    var head = h("h3", { "class": "gw-q__t", id: "gw-q-t", tabindex: "-1", text: Q.title });
    var wrap = h("div", { "class": "gw-cards " + (Q.cls || ""), role: "radiogroup", "aria-labelledby": "gw-q-t" });
    Q.list().forEach(function (o) {
      var on = A[Q.key] === o.key;
      var b = h("button", { type: "button", "class": "gw-card" + (on ? " is-on" : ""), role: "radio", "aria-checked": String(on), "data-k": o.key },
        [h("span", { "class": "gw-card__l", text: o.label }), o.hint ? h("span", { "class": "gw-card__s", text: o.hint }) : null]);
      b.addEventListener("click", function () {
        A[Q.key] = o.key;
        if (Q.key === "book" && o.key === "children") A.length = "unsure";
        wrap.querySelectorAll(".gw-card").forEach(function (x) {
          var y = x.getAttribute("data-k") === o.key; x.classList.toggle("is-on", y); x.setAttribute("aria-checked", String(y));
        });
        timer = setTimeout(function () { timer = null; if (step < steps().length - 1) show(step + 1); else finish(); }, RM ? 0 : 220);
      });
      wrap.appendChild(b);
    });
    stage.appendChild(h("div", { "class": "gw-q__in" + (RM ? "" : " is-in") }, [head, h("p", { "class": "gw-q__hint", text: Q.hint() }), wrap]));
    dots();
    if (started) head.focus({ preventScroll: true });
    started = true;
  }
  $("gw-back").addEventListener("click", function () { if (step > 0) show(step - 1); });
  show(0);

  /* ---------------- the free result ---------------- */
  function rangeCard() {
    var book = E.book(A.book), k = $("gw-r-k"), v = $("gw-r-range"), note = clear($("gw-r-note"));
    if (A.book === "novel") {
      k.textContent = "Novels"; v.textContent = perPage();
      note.appendChild(doc.createTextNode("Novels are priced per manuscript page like any book we write, and a ghostwriter scopes yours on a free call: genre, length, what exists already and how close to your own prose it must stay."));
      return;
    }
    if (A.book === "children") {
      k.textContent = "Picture books"; v.textContent = "Plan the art first";
      note.appendChild(doc.createTextNode("The words of a picture book are short; the illustration is the main cost. "));
      note.appendChild(link("/childrens-book-publishing", "Children's book publishing"));
      note.appendChild(doc.createTextNode(" is quoted after a free call, with the illustration priced by page count and complexity."));
      return;
    }
    k.textContent = A.book === "unsure" ? "Zeal's ghostwriting price" : "Your price";
    v.textContent = R.price;
    if (A.book === "unsure") {
      note.textContent = "Per manuscript page, about " + P.gw.page_words + " words. Pick a kind of book to see the price for its usual length.";
      return;
    }
    var t = gwType(book.type);
    var s = "For about " + R.pages + " pages (" + E.num(R.words) + " words) with standard research, the usual " + R.sessions +
      " recorded interviews and two revision rounds: " + R.rate + " a page.";
    if (R.timeline === "rush") s += " Your date is under " + P.rush_months + " months away, so the work is planned as a rush; that doesn't change the price.";
    s += " A typical " + lower(t.short) + " runs " + t.min_pages + "-" + t.max_pages + " pages: " + E.money(t.min_price) + "-" + E.money(t.max_price) + " at " + perPage() + ".";
    note.textContent = s;
  }
  function timeText() {
    var s;
    if (R.route === "coach") s = "You write every word, with coaching sessions as you go and the editing at the end.";
    else if (R.sessions) s = "About " + R.sessions + " recorded interviews of " + P.interview_minutes[0] + "-" + P.interview_minutes[1] + " minutes: " + R.hours + " hours of talking, plus reading drafts." + (R.route === "ghost_with" ? " Your own pages count as material, so fewer may be needed." : "");
    else if (A.book === "children") s = "Planned spread by spread rather than by interview.";
    else if (A.book === "novel") s = "Interviews plus your notes or draft; the number is scoped on the call.";
    else s = "Usually " + P.gw.types[0].sessions + " to 12 recorded interviews of " + P.interview_minutes[0] + "-" + P.interview_minutes[1] + " minutes, depending on the book.";
    if (A.target) {
      var m = R.months;
      s += " Your date: " + monthName(A.target) + ", " + m + " month" + (m === 1 ? "" : "s") + " away. ";
      s += R.timeline === "rush" ? "That is a compressed schedule: more writer hours per week, planned as a rush." : P.timeline_note;
    } else {
      s += " No date yet. " + P.timeline_note;
    }
    return s;
  }
  function coachText() {
    var c = R.coach;
    if (!c) return "";
    var s = " Coaching runs $" + c.hour_lo + "-$" + c.hour_hi + " an hour at the EFA's 2026 medians";
    if (c.edit_low) s += "; a developmental edit, copyedit and proofread of about " + E.num(R.words) + " words (" + R.pages + " pages) come to about " + E.money(c.edit_low) + "-" + E.money(c.edit_high);
    else s += "; editing is priced by the word";
    return s + ".";
  }
  function finish() {
    A.target = E.targetFor(A.when);
    A.have = $("gw-have").value || "idea";
    R = E.evaluate(A);
    rangeCard();
    $("gw-r-time").textContent = timeText();
    var route = P.routes[R.route];
    $("gw-r-route").textContent = route[0];
    $("gw-r-route-t").textContent = route[1] + coachText();
    $("gw-q").hidden = true;
    $("gw-result").hidden = false;
    $("gw-gate").hidden = !!lead;
    if (lead) render();                              // changed answers after unlocking: a fresh plan
    scrollTo($("gw-result")); $("gw-r-range").focus({ preventScroll: true });
  }
  function edit() { $("gw-result").hidden = true; $("gw-review").hidden = true; $("gw-q").hidden = false; show(0); scrollTo($("ghostwriting-plan")); }
  $("gw-edit").addEventListener("click", edit);
  $("gw-edit2").addEventListener("click", edit);

  /* ---------------- the gate ---------------- */
  var form = $("gw-form"), errEl = $("gw-err"), goBtn = $("gw-go");
  function busy(on) { goBtn.disabled = on; if (on) goBtn.setAttribute("aria-busy", "true"); else goBtn.removeAttribute("aria-busy"); }
  function payload(extra) {
    return attribution(Object.assign({ page: PG.slug, magnet: "Ghostwriting Plan", segment: "E",
      book: A.book, involve: A.involve, target: A.target, have: A.have }, extra));
  }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("gw-name").value.trim(), email = $("gw-email").value.trim();
    var digits = $("gw-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    if (!name) { errEl.textContent = "Please add your name."; $("gw-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("gw-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("gw-email").focus(); return; }
    errEl.textContent = ""; busy(true);
    A.have = $("gw-have").value || "idea";
    R = E.evaluate(A);                               // "what you have" is part of the HOT rule
    var phone = $("gw-cc").value + digits;
    post("/inbound", payload({ name: name, phone: phone, email: email, form_type: "ghostwriting_plan", message: E.summary(A, R) }))
      .then(function (d) {
        busy(false);
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; return; }
        lead = { id: d.lead_id, name: name, email: email, cc: $("gw-cc").value, digits: digits, phone: phone };
        $("gw-gate").hidden = true;
        render();
        scrollTo($("gw-review")); $("gw-k-title").focus({ preventScroll: true });
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; busy(false); });
  });

  /* ---------------- the unlocked plan ---------------- */
  function row(dl, k, v) { dl.appendChild(h("div", null, [h("dt", { text: k }), h("dd", null, [v])])); }
  function render() {
    var book = E.book(A.book), inv = E.involve(A.involve), len = E.length(A.length), route = P.routes[R.route];
    $("gw-k-date").textContent = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    $("gw-k-title").textContent = "Your Ghostwriting Plan: " + lower(book.label);
    var dl = clear($("gw-k-dl"));
    row(dl, "Kind of book", book.label);
    if (R.pages) row(dl, "Length", "About " + R.pages + " manuscript pages, " + E.num(R.words) + " words (" + lower(len.label) + ")");
    row(dl, "How involved", inv.label + " (" + inv.hint + ")");
    row(dl, "What you have", (P.have.filter(function (x) { return x.key === A.have; })[0] || P.have[0]).label);
    row(dl, "Your date", A.target ? monthName(A.target) + " (" + R.months + " month" + (R.months === 1 ? "" : "s") + " away)" : "No date yet");
    if (R.total !== null) row(dl, "Your price", R.price + ": standard research, " + R.sessions + " interviews and two revision rounds. More research, interviews or rounds raise the rate, up to $" + P.gw.max_rate + " a page.");
    else if (A.book === "unsure") row(dl, "Zeal's price", perPage() + "; pick a kind of book for a figure");
    else row(dl, "Your price", A.book === "novel" ? perPage() + ", scoped on a free call" : "Quoted after a free call; the illustration is the main cost");
    row(dl, "Timeline", R.timeline === "rush" ? "Rush: under " + P.rush_months + " months to your date, planned around it (the price doesn't change)" : P.timeline_note);
    if (R.sessions) row(dl, "Recorded interviews", "About " + R.sessions + ", " + P.interview_minutes[0] + "-" + P.interview_minutes[1] + " minutes each (" + R.hours + " hours)");
    row(dl, "The route that fits", route[0] + ". " + route[1] + coachText());
    row(dl, "Next", "A free call with a ghostwriter: press Call me now below, or ring " + PG.phone_display + ".");

    var qs = clear($("gw-k-qs"));
    P.questions.forEach(function (q) { qs.appendChild(h("li", { text: q })); });

    var plan = E.plan(A.book), pl = clear($("gw-k-plan")), none = $("gw-k-plan-none");
    plan.forEach(function (s) {
      var ul = h("ul", { role: "list" });
      s.prompts.forEach(function (p) { ul.appendChild(h("li", { text: p })); });
      pl.appendChild(h("li", null, [h("b", { text: "Session " + s.n + ": " + s.title }), ul]));
    });
    none.hidden = plan.length > 0;
    pl.hidden = plan.length === 0;
    clear(none);
    if (!plan.length && A.book === "children") {
      none.appendChild(doc.createTextNode("Picture books are planned spread by spread rather than by interview: "));
      none.appendChild(link("/childrens-book-publishing", "see children's book publishing"));
      none.appendChild(doc.createTextNode("."));
    } else if (!plan.length) {
      none.textContent = "Pick a kind of book (Change my answers, below) and the interview plan for it appears here.";
    }

    $("gw-k-fine").textContent = "Zeal's per-page ghostwriting price ($" + P.gw.min_rate + " to $" + P.gw.max_rate + " a manuscript page), through the same engine as the Ghostwriting Cost & Payback Planner; coaching and editing at the Editorial Freelancers Association's 2026 medians. The exact quote comes after a free call. " + PG.brand + " · " + PG.phone_display + ".";

    var wa = $("gw-wa-after");
    if (wa && PG.whatsapp) {
      var msg = "Hi Zeal! I just made my Ghostwriting Plan: " + lower(book.label) + (R.pages ? ", about " + R.pages + " pages" : "") +
        ", " + lower(inv.label) + (A.target ? ", finished by " + monthName(A.target) : "") + (R.total !== null ? ". My price: " + R.price : "") + ". Can we talk?";
      wa.setAttribute("href", "https://wa.me/" + PG.whatsapp + "?text=" + encodeURIComponent(msg));
    }
    $("gw-review").hidden = false;
  }

  /* ---------------- after: call me now (the plan), the inline forms, print ---------------- */
  var callBtn = $("gw-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var done = $("gw-callnow-done");
    post("/inbound", payload({ name: lead.name, phone: lead.phone, email: lead.email, form_type: "call_now", message: "CALL ME NOW | " + E.summary(A, R) }))
      .then(function (d) {
        done.hidden = false;
        if (!d || !d.ok) { done.textContent = (d && d.error) || "That didn't go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = P.call_done.replace("{phone}", lead.cc + " " + lead.digits);
        callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });
  doc.querySelectorAll("form[data-callnow]").forEach(function (f) {
    var msg = f.querySelector(".gw-callnow__msg"), btn = f.querySelector("button"), src = f.getAttribute("data-src") || "page";
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var name = f.elements.name.value.trim(), cc = f.elements.phone_cc.value, digits = f.elements.phone.value.replace(/\D/g, "").replace(/^0+/, "");
      msg.classList.remove("is-err");
      if (!name) { msg.textContent = "Please add your name."; msg.classList.add("is-err"); f.elements.name.focus(); return; }
      if (digits.length < 7) { msg.textContent = "Please enter a phone number we can reach you on."; msg.classList.add("is-err"); f.elements.phone.focus(); return; }
      btn.disabled = true;
      post("/inbound", attribution({ name: name, phone: cc + digits, page: PG.slug, form_type: "call_now", magnet: "Ghostwriting services page", segment: "E",
        message: "CALL ME NOW | Ghostwriting services page (" + src + ")" + (R ? " | " + E.summary(A, R) : "") }))
        .then(function (d) {
          if (!d || !d.ok) { msg.textContent = (d && d.error) || "That didn't go through. Please ring us instead."; msg.classList.add("is-err"); btn.disabled = false; return; }
          msg.textContent = P.call_done.replace("{phone}", cc + " " + digits);
          btn.querySelector("span").textContent = "Call requested";
        })
        .catch(function () { msg.textContent = "Network error. Please ring us instead."; msg.classList.add("is-err"); btn.disabled = false; });
    });
  });
  $("gw-print").addEventListener("click", function () { window.print(); });
})();
