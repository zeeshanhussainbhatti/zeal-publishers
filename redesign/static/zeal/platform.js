/* Zeal Publishers - the 2026 Platform Price & Spine Planner (Job 12). Spec: strategy/TOOL_PLATFORM_PLANNER.md.
 * One script for both pages (#pf-data says which): /book-royalty-calculator and /book-cover-size-calculator.
 * Facts and copy: the #pf-data island (portal/platform_content.py, official pages, dated). Logic:
 * platform-engine.js. Flow: free, instant numbers -> phone gate (POST /inbound, form_type=platform_planner) ->
 * the spec sheet (royalty page) or the print-ready cover template (cover page) + call me now.
 * The PDFs are written here by hand (no library): Helvetica, WinAnsi, vector guides at the exact size.
 * Per-copy numbers only; nothing is projected. */
(function () {
  "use strict";
  var doc = document, $ = function (id) { return doc.getElementById(id); };
  var island = $("pf-data");
  if (!island || !window.ZealPlatform) return;
  var D = JSON.parse(island.textContent), C = D.config, P = D.page, KIND = P.kind;
  var E = window.ZealPlatform.create(C), money = E.money, inch = E.inch;
  var RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var KEY = "zeal_pf_v1", LKEY = "zeal_pf_lead";

  /* ---------------- state (this device only) ---------------- */
  var S = { format: "paperback", pb: { trim: "6x9", pages: 200, ink: "bw_white" }, hc: { trim: "6x9", pages: 300, ink: "bw_white" },
            price: { paperback: 14.99, ebook: 4.99, hardcover: 24.99 }, mb: 2, printPrice: "", isDisc: 55, isCost: "", bnCost: "",
            own: "", gated: { royalty: false, cover: false }, need: "", timing: "" };
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && saved.pb && saved.price) { for (var k in saved) if (Object.prototype.hasOwnProperty.call(S, k)) S[k] = saved[k]; }
  } catch (e) { /* first visit */ }
  var lead = null;
  try { lead = JSON.parse(sessionStorage.getItem(LKEY) || "null"); } catch (e) { lead = null; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode: fine */ } }
  if (KIND === "cover") S.format = S.format === "ebook" || S.format === "hardcover" ? S.format : "paperback";
  function book() { return S.format === "hardcover" ? S.hc : S.pb; }
  function st() {
    var b = KIND === "cover" ? S.pb : book();
    return { format: KIND === "cover" ? "paperback" : S.format, trim: b.trim, pages: +b.pages, ink: b.ink,
             price: +S.price[KIND === "cover" ? "paperback" : S.format], mb: +S.mb || 0.1,
             printPrice: S.printPrice === "" ? null : +S.printPrice, isDisc: +S.isDisc, isCost: S.isCost, bnCost: S.bnCost,
             own: S.own === "" ? null : +S.own };
  }

  /* ---------------- helpers ---------------- */
  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function ver(key) {
    var s = C.sources[key]; if (!s) return doc.createTextNode("");
    var a = el("a", "pf-ver", "Verified " + s.verified_label); a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.title = s.name; return a;
  }
  function put(node, parts) {   // parts: strings and nodes
    node.textContent = "";
    parts.forEach(function (p) { if (p === null || p === undefined) return; node.appendChild(typeof p === "string" ? doc.createTextNode(p) : p); });
  }
  function pct(r) { return Math.round(r * 100) + "%"; }
  function scrollTo(node) {
    var y = node.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, y), behavior: RM ? "auto" : "smooth" });
  }
  function num(input) { var v = input.value.trim(); return v === "" ? "" : +v; }
  function inkLabel(k) { return C.inks[k].label; }
  function trimName(t) { return t.w + " x " + t.h; }
  function srcName(k) { return C.sources[k] ? C.sources[k].name : ""; }

  function fillTrims(sel, format, cur) {
    sel.textContent = "";
    E.trims(format).forEach(function (t) {
      var o = el("option", null, trimName(t) + (E.isLarge(t) ? "  (large trim at KDP)" : "")); o.value = t.key; if (t.key === cur) o.selected = true; sel.appendChild(o);
    });
  }
  function fillInks(sel, format, trimKey, cur) {
    sel.textContent = "";
    E.inks(format).forEach(function (k) {
      var r = E.pageRange(format, k, trimKey), o = el("option", null, inkLabel(k) + (r ? "" : "  (not at this trim)"));
      o.value = k; o.disabled = !r; if (k === cur) o.selected = true; sel.appendChild(o);
    });
  }
  function rangeNote(format, ink, trimKey) {
    var r = E.pageRange(format, ink, trimKey);
    return r ? "KDP prints " + r[0] + "-" + r[1] + " pages for this trim and ink." : "";
  }

  /* ======================================================================================
   * THE ROYALTY PAGE
   * ====================================================================================== */
  function royaltyPage() {
    var tabs = Array.prototype.slice.call(doc.querySelectorAll(".pf-tab"));
    var trimSel = $("pf-trim"), inkSel = $("pf-ink"), pagesIn = $("pf-pages"), priceN = $("pf-price-n"), priceR = $("pf-price-r");
    var mbIn = $("pf-mb"), ppIn = $("pf-pprice"), isd = $("pf-isd"), isc = $("pf-isc"), bnc = $("pf-bnc"), ownIn = $("pf-own");
    var prevBars = {};

    function showFor(format) {
      Array.prototype.forEach.call(doc.querySelectorAll("[data-only]"), function (n) {
        var only = n.getAttribute("data-only");
        n.hidden = !(only === format || (only === "print" && format !== "ebook"));
      });
      tabs.forEach(function (t) {
        var on = t.getAttribute("data-format") === format;
        t.setAttribute("aria-selected", on ? "true" : "false"); t.tabIndex = on ? 0 : -1;
        if (on) $("pf-calc-body").setAttribute("aria-labelledby", t.id);
      });
      $("pf-c-ed").hidden = format !== "paperback";
      var r = format === "ebook" ? [0.99, 29.99] : (format === "hardcover" ? [9.99, 79.99] : [2.99, 59.99]);
      priceR.min = r[0]; priceR.max = r[1];
      $("pf-price-note").textContent = format === "ebook" ? "US list price on Amazon.com. KDP allows up to $200 on the 35% option."
        : "US list price on Amazon.com, before any tax. KDP allows up to $250.";
    }
    function syncInputs() {
      var b = book();
      if (S.format !== "ebook") {
        fillTrims(trimSel, S.format, b.trim);
        if (!E.pageRange(S.format, b.ink, b.trim)) b.ink = E.inks(S.format).filter(function (k) { return E.pageRange(S.format, k, b.trim); })[0];
        fillInks(inkSel, S.format, b.trim, b.ink);
        pagesIn.value = b.pages;
      }
      mbIn.value = S.mb; ppIn.value = S.printPrice; isd.value = S.isDisc; isc.value = S.isCost; bnc.value = S.bnCost; ownIn.value = S.own;
      priceN.value = (+S.price[S.format]).toFixed(2);
      priceR.value = Math.min(+priceR.max, Math.max(+priceR.min, Math.round(+S.price[S.format] - 0.99) + 0.99));
    }
    function fillRange(r) { r.style.setProperty("--p", (100 * (r.value - r.min) / (r.max - r.min)).toFixed(1) + "%"); }

    function calc() {
      var s = st(), R = E.evaluate(s);
      save(); fillRange(priceR);
      if (s.format !== "ebook") $("pf-pages-note").textContent = rangeNote(s.format, s.ink, s.trim);
      renderPrint(s, R); renderCards(s, R); renderTips(R); renderOwn(s, R); renderLadder(s);
      if (S.gated.royalty) renderSheet(s, R);
    }

    function renderPrint(s, R) {
      if (s.format === "ebook") return;
      var p = R.print, line = $("pf-print");
      if (!p.ok) {
        line.className = "pf-print is-bad";
        var why = p.error === "pages" ? "KDP prints " + p.range[0] + "-" + p.range[1] + " pages for this trim and ink." :
                  (p.error === "gap" ? "KDP's printing table skips " + s.pages + " pages for this ink." : "This ink isn't available at this trim.");
        put(line, [why + " ", ver(C.print_src[s.format])]);
        return;
      }
      line.className = "pf-print";
      var how = p.fixedOnly ? money(p.fixed) + " fixed (" + p.band[0] + "-" + p.band[1] + " pages)" : money(p.fixed) + " + " + s.pages + " × $" + p.per + " a page";
      put(line, ["KDP printing cost ", el("b", null, money(p.cost)), " = " + how + (p.large ? ", large trim" : ", regular trim") + ". ", ver(C.print_src[s.format])]);
    }

    function card(id, v, f, metaKeys, cls) {
      var vEl = $("pf-" + id + "-v"), fEl = $("pf-" + id + "-f"), mEl = $("pf-" + id + "-m");
      vEl.className = "pf-card__v" + (cls ? " " + cls : "");
      vEl.textContent = v; fEl.textContent = f;
      put(mEl, metaKeys.map(function (k) { return ver(k); }));
    }
    function renderCards(s, R) {
      var bad = R.errors.length > 0;
      if (s.format === "ebook") {
        var e = R.ebook;
        $("pf-kdp-rate").textContent = pct(e.rate);
        card("kdp", bad ? "-" : money(e.royalty),
             bad ? (s.price > C.ebook.max35 ? "KDP's ebook maximum is $200." : "KDP's lowest price at " + s.mb + " MB is " + money(e.min) + ".")
                 : (e.eligible70 ? "0.70 × (" + money(s.price) + " − " + money(e.delivery) + " delivery)" : "0.35 × " + money(s.price) + (e.inBand ? " (not 20% below your paperback)" : " (outside $2.99-$12.99)")),
             ["kdp_eb_royalty"], bad ? "is-dim" : "");
        $("pf-bn-rate").textContent = "70%";
        card("bn", R.bn === null ? "-" : money(R.bn), R.bn === null ? "B&N Press pays from $0.99." : "0.70 × " + money(s.price), ["bn_terms"]);
        card("is", "85%", "of the net revenue IngramSpark receives, whatever the retailer. Retailers' shares aren't published, so there's no per-copy figure.", ["is_pricing"], "is-word");
        return;
      }
      if (!R.print.ok) {
        ["kdp", "ed", "is", "bn"].forEach(function (id) { card(id, "-", "Fix the page count or ink first.", []); });
        $("pf-kdp-rate").textContent = ""; return;
      }
      var c = R.print.cost;
      $("pf-kdp-rate").textContent = pct(R.kdpRate);
      $("pf-bn-rate").textContent = "55%";
      var kdpBad = R.belowMin || R.overMax;
      card("kdp", money(R.kdp), (R.kdpRate === 0.6 ? "0.60" : "0.50") + " × " + money(s.price) + " − " + money(c) + " printing" +
           (R.belowMin ? ". Below KDP's minimum of " + money(R.min) + "." : (R.overMax ? ". Above KDP's $250 maximum." : "")),
           [s.format === "hardcover" ? "kdp_hc_royalty" : "kdp_pb_royalty"], kdpBad ? "is-dim" : (R.kdp < 0 ? "is-neg" : ""));
      if (s.format === "paperback") card("ed", money(R.ed), "0.40 × " + money(s.price) + " − " + money(c) + " printing", ["kdp_pb_royalty"], R.ed < 0 ? "is-neg" : "");
      // IngramSpark
      var ip = R.isPrint, note = $("pf-isc-note");
      isc.placeholder = ip.ok ? ip.cost.toFixed(2) : "type it";
      if (R.isCostTyped) put(note, ["Your figure. Clear it to use IngramSpark's 2026 rate card."]);
      else if (ip.ok && C.is_prefill) put(note, ["From IngramSpark's 2026 rate card: $" + ip.unit + " + " + s.pages + " × $" + ip.per + " (" + ip.size + " trim, list rate). ",
          "Replace it with your figure from its ", link("is_calc", "Print & Ship Calculator"), ". ", ver("is_rate")]);
      else put(note, [isWhy(ip) + " Type the figure from IngramSpark's ", link("is_calc", "Print & Ship Calculator"), "."]);
      if (R.is) card("is", money(R.is.comp), money(R.is.wholesale) + " wholesale (" + s.isDisc + "% off) − " + money(R.isCost) + " printing − " + money(R.is.fee) + " fee (1.875%)",
                     ["is_comp"], R.is.comp < 0 ? "is-neg" : "");
      else card("is", "-", "Needs IngramSpark's print cost for this book.", ["is_comp"], "is-dim");
      // B&N Press
      if (R.bn === null) card("bn", "-", "Type B&N Press's print cost below.", ["bn_terms"], "is-dim");
      else card("bn", money(R.bn), "0.55 × " + money(s.price) + " − " + money(R.bnCost) + " printing" + (R.bnFloorOk ? "" : ". Under B&N's $14.99 print minimum: it won't list this price."),
                ["bn_terms"], !R.bnFloorOk ? "is-dim" : (R.bn < 0 ? "is-neg" : ""));
      if (R.bn === null && !R.bnFloorOk) $("pf-bn-f").textContent = "Under B&N's $14.99 print minimum: it won't list this price.";
    }
    function link(key, text) { var a = el("a", null, text); a.href = C.sources[key].url; a.target = "_blank"; a.rel = "noopener"; return a; }
    function isWhy(ip) {
      return ({ paper: "IngramSpark's rate card has no matching row for this paper.", landscape: "IngramSpark's rate card lists landscape only for its top color tier.",
                trim: "This trim is outside IngramSpark's published size range for this paper.", pages: "This page count is outside IngramSpark's rate-card range.",
                row: "IngramSpark's rate card has no " + (ip.size || "") + " row for this paper." })[ip.why] || "";
    }
    function renderTips(R) {
      var ul = $("pf-tips"); ul.textContent = "";
      R.tips.slice(0, 6).forEach(function (t) { ul.appendChild(el("li", null, t)); });
      $("pf-tips-box").hidden = !R.tips.length;
    }
    function renderOwn(s, R) {
      var out = $("pf-own-out");
      if (R.ownCopies) { out.hidden = false; out.textContent = R.ownCopies.toLocaleString("en-US") + " copies at KDP's " + money(R.kdp) + " a copy earn back your " + money(s.own) + ". That's arithmetic on your own number, not a sales forecast."; }
      else out.hidden = true;
    }

    /* ---------------- the ladder ---------------- */
    function renderLadder(s) {
      var L = E.ladder(s), ol = $("pf-ladder"), next = {};
      ol.textContent = "";
      if (!L.ok || !L.rows.length) { ol.appendChild(el("li", "pf-lad-empty", "Fix the page count or ink above to see the ladder.")); return; }
      var max = L.max > 0 ? L.max : 1, items = [];
      L.rows.forEach(function (r, i) { items.push({ pos: i, row: r }); });
      L.gates.forEach(function (g) {
        var pos;
        if (g.side === "down") { for (pos = 0; pos < L.rows.length && L.rows[pos].price > g.at + 1e-9; pos++); pos -= 0.5; }
        else { for (pos = L.rows.length - 1; pos >= 0 && L.rows[pos].price < g.at - 1e-9; pos--); pos += 0.5; }
        items.push({ pos: pos, gate: g });
      });
      items.sort(function (a, b) { return a.pos - b.pos; });
      var bars = [];
      items.forEach(function (it) {
        var li = el("li", it.gate ? "pf-lgate" : "pf-rung-li");
        if (it.gate) {
          li.appendChild(el("span", "pf-lgate__t", it.gate.label + " · " + money(it.gate.at)));
          li.appendChild(ver(it.gate.src));
        } else {
          var r = it.row, b = el("button", "pf-rung" + (r.rate >= 0.6 ? " is-hi" : "") + (r.you ? " is-you" : "") + (r.royalty < 0 ? " is-neg" : ""));
          b.type = "button"; b.setAttribute("data-price", r.price);
          b.setAttribute("aria-label", "List price " + money(r.price) + ": KDP pays " + money(r.royalty) + " a copy at " + pct(r.rate) + (r.you ? " (your price)" : ""));
          if (r.you) b.setAttribute("aria-current", "true");
          b.appendChild(el("span", "pf-rung__p", money(r.price)));
          var t = el("span", "pf-rung__t"), bar = el("i"); t.appendChild(bar); b.appendChild(t);
          b.appendChild(el("span", "pf-rung__v", money(r.royalty)));
          b.appendChild(el("span", "pf-rung__r", pct(r.rate)));
          var to = Math.max(0, r.royalty) / max, from = prevBars[r.price] !== undefined ? prevBars[r.price] : 0;
          next[r.price] = to;
          bar.style.transform = "scaleX(" + (RM ? to : from).toFixed(4) + ")";
          bars.push([bar, to]);
          b.addEventListener("click", function () { setPrice(r.price); });
          li.appendChild(b);
        }
        ol.appendChild(li);
      });
      if (L.floor) {
        var f = el("li", "pf-floor");
        f.appendChild(el("span", "pf-floor__t", "Ground floor: " + L.floor.label + ", " + money(L.floor.price)));
        f.appendChild(ver(L.floor.src));
        ol.appendChild(f);
      }
      prevBars = next;
      if (!RM) requestAnimationFrame(function () { requestAnimationFrame(function () { bars.forEach(function (x) { x[0].style.transform = "scaleX(" + x[1].toFixed(4) + ")"; }); }); });
    }

    /* ---------------- events ---------------- */
    function setPrice(p) { S.price[S.format] = Math.round(p * 100) / 100; priceN.value = (+p).toFixed(2); priceR.value = Math.round(p - 0.99) + 0.99; calc(); }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { S.format = t.getAttribute("data-format"); showFor(S.format); syncInputs(); calc(); });
      t.addEventListener("keydown", function (ev) {
        var d = ev.key === "ArrowRight" ? 1 : (ev.key === "ArrowLeft" ? -1 : 0); if (!d) return;
        ev.preventDefault(); var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click();
      });
    });
    trimSel.addEventListener("change", function () { book().trim = trimSel.value; syncInputs(); calc(); });
    inkSel.addEventListener("change", function () { book().ink = inkSel.value; calc(); });
    pagesIn.addEventListener("input", function () { var v = parseInt(pagesIn.value, 10); if (!isNaN(v)) { book().pages = v; calc(); } });
    Array.prototype.forEach.call(doc.querySelectorAll(".pf-step__b"), function (b) {
      b.addEventListener("click", function () { var v = (+book().pages || 0) + (+b.getAttribute("data-step")); book().pages = Math.max(1, v); pagesIn.value = book().pages; calc(); });
    });
    priceN.addEventListener("input", function () { var v = parseFloat(priceN.value); if (!isNaN(v) && v > 0) { S.price[S.format] = v; priceR.value = Math.round(v - 0.99) + 0.99; calc(); } });
    priceR.addEventListener("input", function () { S.price[S.format] = +priceR.value; priceN.value = (+priceR.value).toFixed(2); calc(); });
    mbIn.addEventListener("input", function () { var v = parseFloat(mbIn.value); if (!isNaN(v) && v > 0) { S.mb = v; calc(); } });
    ppIn.addEventListener("input", function () { S.printPrice = num(ppIn); calc(); });
    isd.addEventListener("input", function () { var v = parseFloat(isd.value); if (!isNaN(v)) { S.isDisc = Math.max(0, Math.min(100, v)); calc(); } });
    isc.addEventListener("input", function () { S.isCost = num(isc); calc(); });
    bnc.addEventListener("input", function () { S.bnCost = num(bnc); calc(); });
    ownIn.addEventListener("input", function () { S.own = num(ownIn); calc(); });

    /* ---------------- the spec sheet (after the gate) ---------------- */
    function sheetRows(s, R) {
      var rows = [], b = function (h, v, f, src) { rows.push({ h: h, v: v, f: f, src: src }); };
      if (s.format === "ebook") {
        var e = R.ebook;
        b("KDP delivery cost (70% option)", money(e.delivery), s.mb + " MB × $0.15 per MB, at least $0.01", "kdp_eb_pricing");
        b("KDP royalty per copy on Amazon.com", money(e.royalty), e.eligible70 ? "0.70 × (" + money(s.price) + " − " + money(e.delivery) + ")" : "0.35 × " + money(s.price), "kdp_eb_royalty");
        b("KDP's 70% price band", "$2.99-$12.99", "Since July 7, 2026 (it was $2.99-$9.99)", "kdp_eb_list");
        b("KDP's lowest list price at this file size", money(e.min), "35% option: under 3 MB $0.99, under 10 MB $1.99, else $2.99", "kdp_eb_list");
        if (e.cap20 !== null) b("Highest ebook price for 70% next to your paperback", money(e.cap20), "0.80 × " + money(s.printPrice) + ", rounded down (at least 20% below)", "kdp_eb_pricing");
        b("B&N Press royalty per copy", R.bn === null ? "n/a" : money(R.bn), R.bn === null ? "B&N Press pays 70% from $0.99" : "0.70 × " + money(s.price), "bn_terms");
        b("IngramSpark ebook", "85% of net revenue", "of what IngramSpark receives from the retailer; no per-copy figure is published", "is_pricing");
      } else if (R.print && R.print.ok) {
        var p = R.print;
        b("KDP printing cost", money(p.cost), p.fixedOnly ? money(p.fixed) + " fixed" : money(p.fixed) + " fixed + " + s.pages + " × $" + p.per + " per page" + (p.large ? " (large trim)" : " (regular trim)"), C.print_src[s.format]);
        b("KDP royalty per copy on Amazon.com", money(R.kdp), (R.kdpRate === 0.6 ? "0.60" : "0.50") + " × " + money(s.price) + " − " + money(p.cost), s.format === "hardcover" ? "kdp_hc_royalty" : "kdp_pb_royalty");
        b("KDP minimum list price", money(R.min), money(p.cost) + " ÷ " + (R.min <= C.kdp.low_max ? "0.50" : "0.60") + ", rounded up", "kdp_print_price");
        b("KDP maximum list price", "$250.00", "Amazon.com", "kdp_print_price");
        if (s.format === "paperback") b("KDP Expanded Distribution per copy", money(R.ed), "0.40 × " + money(s.price) + " − " + money(p.cost), "kdp_pb_royalty");
        else b("KDP Expanded Distribution", "n/a", "Not available for hardcovers", "kdp_print_price");
        b("IngramSpark print cost", R.isCost === null ? "not entered" : money(R.isCost), R.isCostTyped ? "typed by you from IngramSpark's calculator" : (R.isPrint.ok ? "2026 rate card: $" + R.isPrint.unit + " + " + s.pages + " × $" + R.isPrint.per + " (list rate)" : "no rate-card row: use IngramSpark's calculator"), R.isCostTyped ? "is_calc" : "is_rate");
        b("IngramSpark compensation per copy", R.is ? money(R.is.comp) : "n/a", R.is ? money(R.is.wholesale) + " wholesale (" + s.isDisc + "% discount) − " + money(R.isCost) + " printing − " + money(R.is.fee) + " market access fee (1.875%, rounded down)" : "needs a print cost", "is_comp");
        b("B&N Press print cost", R.bnCost === null ? "not entered" : money(R.bnCost), "from B&N Press's Quick Quote tool (no formula published)", "bn_price");
        b("B&N Press royalty per copy", R.bn === null ? "n/a" : money(R.bn), (R.bn === null ? "needs a print cost" : "0.55 × " + money(s.price) + " − " + money(R.bnCost)) + (R.bnFloorOk ? "" : "; under the $14.99 print minimum, so not listable"), "bn_terms");
      }
      if (R.ownCopies) b("Copies to earn back your own costs", R.ownCopies.toLocaleString("en-US"), money(s.own) + " ÷ " + money(R.kdp) + " KDP royalty, rounded up", null);
      return rows;
    }
    function bookLine(s) {
      if (s.format === "ebook") return "Ebook, " + s.mb + " MB, list price " + money(s.price) + " on Amazon.com" + (s.printPrice ? ", paperback at " + money(s.printPrice) : "") + ".";
      var t = E.trim(s.format, s.trim);
      return (s.format === "hardcover" ? "Hardcover" : "Paperback") + ", " + trimName(t) + " in, " + s.pages + " pages, " + inkLabel(s.ink).toLowerCase() + ", list price " + money(s.price) + " on Amazon.com.";
    }
    function renderSheet(s, R) {
      $("pf-sum").textContent = bookLine(s) + " Rules checked " + C.verified_label + ".";
      var ol = $("pf-sheet"); ol.textContent = "";
      sheetRows(s, R).forEach(function (r) {
        var li = el("li", "pf-srow");
        li.appendChild(el("span", "pf-srow__h", r.h)); li.appendChild(el("b", "pf-srow__v", r.v)); li.appendChild(el("span", "pf-srow__f", r.f));
        if (r.src) { var c = el("span", "pf-srow__s"); c.appendChild(doc.createTextNode(srcName(r.src) + " · ")); c.appendChild(ver(r.src)); li.appendChild(c); }
        ol.appendChild(li);
      });
      var need = S.need && C.cta[S.need] ? S.need : "cover", c = C.cta[need];
      $("pf-cta-h").textContent = c.h; $("pf-cta-p").textContent = c.p; $("pf-cta-label").textContent = c.cta; $("pf-cta-go").setAttribute("href", c.href);
    }
    $("pf-pdf").addEventListener("click", function () {
      var s = st(), R = E.evaluate(s), rows = sheetRows(s, R);
      download(specSheetPdf(bookLine(s), rows, R.tips), "my-book-numbers-" + (s.format === "ebook" ? "ebook" : s.trim + "-" + s.pages + "p") + ".pdf");
    });

    showFor(S.format); syncInputs(); calc();
    return { calc: calc, after: function () { calc(); } };
  }

  /* ======================================================================================
   * THE COVER PAGE
   * ====================================================================================== */
  function coverPage() {
    var trimSel = $("pf-trim"), inkSel = $("pf-ink"), pagesIn = $("pf-pages"), pagesR = $("pf-pages-r"), board = $("pf-board");
    var shownSpine = null, raf = 0;
    function sync() {
      var b = S.pb;
      fillTrims(trimSel, "paperback", b.trim);
      if (!E.pageRange("paperback", b.ink, b.trim)) b.ink = "bw_white";
      fillInks(inkSel, "paperback", b.trim, b.ink);
      var r = E.pageRange("paperback", b.ink, b.trim);
      pagesIn.min = pagesR.min = r[0]; pagesIn.max = pagesR.max = r[1];
      pagesIn.value = b.pages; pagesR.value = b.pages;
      $("pf-pages-note").textContent = rangeNote("paperback", b.ink, b.trim);
    }
    function fillRange() { pagesR.style.setProperty("--p", (100 * (pagesR.value - pagesR.min) / (pagesR.max - pagesR.min)).toFixed(1) + "%"); }
    function calc() {
      save(); fillRange();
      var s = st(), c = E.cover(s.trim, s.pages, s.ink);
      if (!c.ok) {
        $("pf-spine").textContent = "-"; $("pf-wrap").textContent = "-";
        $("pf-spine-f").textContent = c.error === "pages" ? "KDP prints " + c.range[0] + "-" + c.range[1] + " pages for this trim and paper." : "Not available at this trim.";
        return;
      }
      $("pf-spine").textContent = inch(c.spine);
      $("pf-spine-f").textContent = s.pages + " pages × " + c.spineFactor + " in";
      put($("pf-spine-v"), [ver(C.inks[s.ink].spine_q === "sp_groundwood" ? "kdp_pb_guide" : "kdp_cover")]);
      $("pf-wrap").textContent = inch(c.width) + " × " + inch(c.height);
      $("pf-wrap-f").textContent = "0.125 + " + c.trim.w + " + " + inch(c.spine) + " + " + c.trim.w + " + 0.125 wide; 0.125 + " + c.trim.h + " + 0.125 tall";
      put($("pf-wrap-v"), [ver("kdp_cover")]);
      var stx = { yes: ["Allowed", "KDP prints spine text from 79 pages; keep it 0.0625 in from each fold."],
                  borderline: ["Borderline", "KDP says at least 79 pages, and also \"more than 79\". Add a page, or leave the spine blank."],
                  no: ["Not allowed", "Under 79 pages: KDP rejects covers with spine text."] }[c.spineText];
      $("pf-st").textContent = stx[0]; $("pf-st-u").textContent = stx[1];
      $("pf-st-box").className = "pf-stat pf-stat--" + c.spineText;
      animateSpine(c);
      if (S.gated.cover) $("pf-sum").textContent = "Paperback, " + trimName(c.trim) + " in, " + s.pages + " pages, " + inkLabel(s.ink).toLowerCase() +
        ". Full cover " + inch(c.width) + " × " + inch(c.height) + " in, spine " + inch(c.spine) + " in, bleed 0.125 in. Rules checked " + C.verified_label + ".";
    }
    function animateSpine(c) {
      cancelAnimationFrame(raf);
      var from = shownSpine === null || RM ? c.spine : shownSpine, to = c.spine, t0 = performance.now();
      (function tick(t) {
        var k = RM ? 1 : Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - k, 3), sp = from + (to - from) * e;
        drawBoard(c, sp); shownSpine = sp;
        if (k < 1) raf = requestAnimationFrame(tick);
      })(t0);
    }
    function drawBoard(c, sp) {
      var t = c.trim, b = c.bleed, W = 2 * b + 2 * t.w + sp, H = 2 * b + t.h, x1 = b + t.w, x2 = x1 + sp;
      var px = Math.max(240, board.clientWidth || 600), small = px < 520;
      var fs = 12 / (px / (W + 1.2)), padX = Math.max(0.3, fs * 1.7), padT = fs * 2.2 + 0.1, padB = fs * (small ? 3.6 : 2) + 0.2;
      var vw = W + 2 * padX, ppi = px / vw; fs = 12 / ppi;
      var o = [], g = C.cover.safe, fv = C.cover.fold_var, bc = C.cover.barcode;
      function R(x, y, w, h, a) { o.push('<rect x="' + x.toFixed(4) + '" y="' + y.toFixed(4) + '" width="' + Math.max(0, w).toFixed(4) + '" height="' + Math.max(0, h).toFixed(4) + '" ' + a + "/>"); }
      function T(x, y, s, a, txt) { o.push('<text x="' + x.toFixed(4) + '" y="' + y.toFixed(4) + '" font-size="' + s.toFixed(4) + '" ' + a + ">" + esc(txt) + "</text>"); }
      function L(xa, ya, xb, yb, a) { o.push('<line x1="' + xa.toFixed(4) + '" y1="' + ya.toFixed(4) + '" x2="' + xb.toFixed(4) + '" y2="' + yb.toFixed(4) + '" ' + a + "/>"); }
      var lw = 1.2 / ppi;
      o.push('<defs><pattern id="pf-hatch" width="' + (6 / ppi).toFixed(4) + '" height="' + (6 / ppi).toFixed(4) + '" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="' + (6 / ppi).toFixed(4) + '" height="' + (6 / ppi).toFixed(4) + '" fill="#FBE5BF"/><line x1="0" y1="0" x2="0" y2="' + (6 / ppi).toFixed(4) + '" stroke="#EF9A10" stroke-width="' + (2 / ppi).toFixed(4) + '"/></pattern></defs>');
      // bleed band, then the panels
      R(0, 0, W, H, 'fill="url(#pf-hatch)"');
      R(b, b, t.w, t.h, 'fill="#EEDFCC"');
      R(x1, b, sp, t.h, 'fill="#04301F"');
      R(x2, b, t.w, t.h, 'fill="#064530"');
      // front artwork (ours, abstract): a rising sun and title bars
      var cx = x2 + t.w / 2;
      o.push('<circle cx="' + cx.toFixed(4) + '" cy="' + (b + t.h * 0.58).toFixed(4) + '" r="' + (t.w * 0.28).toFixed(4) + '" fill="#EF9A10" opacity=".92"/>');
      R(x2 + t.w * 0.18, b + t.h * 0.2, t.w * 0.64, t.h * 0.055, 'fill="#FAF9F5" rx="' + (0.02).toFixed(3) + '"');
      R(x2 + t.w * 0.28, b + t.h * 0.29, t.w * 0.44, t.h * 0.03, 'fill="#C9D6CD"');
      R(x2 + t.w * 0.3, b + t.h * 0.86, t.w * 0.4, t.h * 0.03, 'fill="#FAF9F5"');
      // back cover blurb lines
      for (var i = 0; i < 7; i++) R(b + t.w * 0.14, b + t.h * (0.2 + i * 0.06), t.w * (i === 6 ? 0.42 : 0.72), t.h * 0.018, 'fill="#B9A487"');
      // spine title (only when spine text is allowed)
      if (c.spineText !== "no" && sp > 0.12) {
        R(x1 + sp * 0.3, b + t.h * 0.22, sp * 0.4, t.h * 0.42, 'fill="#EF9A10" rx="' + (sp * 0.2).toFixed(4) + '"');
      }
      // guides: trim, folds, safe zones, spine text area, barcode
      R(b, b, 2 * t.w + sp, t.h, 'fill="none" stroke="#282828" stroke-width="' + lw.toFixed(4) + '"');
      var dash = 'stroke-dasharray="' + (5 / ppi).toFixed(4) + " " + (4 / ppi).toFixed(4) + '"';
      L(x1, -0.18, x1, H + 0.18, 'stroke="#C42A29" stroke-width="' + lw.toFixed(4) + '" ' + dash);
      L(x2, -0.18, x2, H + 0.18, 'stroke="#C42A29" stroke-width="' + lw.toFixed(4) + '" ' + dash);
      var sdash = 'stroke-dasharray="' + (3 / ppi).toFixed(4) + " " + (3 / ppi).toFixed(4) + '"';
      R(b + g, b + g, t.w - g - fv, t.h - 2 * g, 'fill="none" stroke="#2F6FDB" stroke-width="' + lw.toFixed(4) + '" ' + sdash);
      R(x2 + fv, b + g, t.w - g - fv, t.h - 2 * g, 'fill="none" stroke="#9EC2FF" stroke-width="' + lw.toFixed(4) + '" ' + sdash);
      if (sp > 2 * C.cover.spine_text_gap) R(x1 + C.cover.spine_text_gap, b + g, sp - 2 * C.cover.spine_text_gap, t.h - 2 * g, 'fill="none" stroke="#9EC2FF" stroke-width="' + lw.toFixed(4) + '" ' + sdash);
      var bx = x1 - C.cover.barcode_gap - bc[0], by = b + t.h - C.cover.barcode_gap - bc[1];
      R(bx, by, bc[0], bc[1], 'fill="#FFFFFF" stroke="#8C5300" stroke-width="' + lw.toFixed(4) + '"');
      for (var j = 0; j < 22; j++) R(bx + 0.18 + j * 0.075, by + 0.18, (j % 3 === 0 ? 0.04 : 0.022), bc[1] - 0.46, 'fill="#282828"');
      // labels outside the cover: width on top, height on the right, spine above the spine
      var ta = 'font-family="Hind, Arial, sans-serif" font-weight="600" fill="#064530"';
      var dy = -fs * 0.75, ly = H + fs * 1.5 + 0.18, rx = W + fs * 0.9;
      L(0, dy, W, dy, 'stroke="#064530" stroke-width="' + lw.toFixed(4) + '"');
      L(0, dy - fs * 0.35, 0, dy + fs * 0.35, 'stroke="#064530" stroke-width="' + lw.toFixed(4) + '"'); L(W, dy - fs * 0.35, W, dy + fs * 0.35, 'stroke="#064530" stroke-width="' + lw.toFixed(4) + '"');
      T(W / 2, dy - fs * 0.45, fs, ta + ' text-anchor="middle"', "Full cover " + inch(W) + " in");
      T(x1 + sp / 2, ly, fs, ta + ' text-anchor="middle" fill="#C42A29"', "Spine " + inch(sp) + " in");
      if (!small) {
        T(b + t.w / 2, ly, fs * 0.92, ta + ' text-anchor="middle"', "Back " + t.w + " in");
        T(x2 + t.w / 2, ly, fs * 0.92, ta + ' text-anchor="middle"', "Front " + t.w + " in");
        T(rx, H / 2, fs * 0.92, ta + ' text-anchor="middle" transform="rotate(90 ' + rx.toFixed(4) + " " + (H / 2).toFixed(4) + ')"', inch(H) + " in tall");
      } else T(W / 2, ly + fs * 1.3, fs * 0.9, ta + ' text-anchor="middle"', inch(H) + " in tall, " + t.w + " in front and back");
      board.innerHTML = '<svg viewBox="' + (-padX).toFixed(4) + " " + (-padT).toFixed(4) + " " + vw.toFixed(4) + " " + (H + padT + padB).toFixed(4) + '" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">' + o.join("") + "</svg>";
      board.setAttribute("aria-label", "Your cover laid flat: " + inch(W) + " by " + inch(H) + " inches, with a " + inch(sp) + " inch spine, 0.125 inch bleed, safe zones and the barcode area on the back cover.");
    }
    trimSel.addEventListener("change", function () { S.pb.trim = trimSel.value; sync(); calc(); });
    inkSel.addEventListener("change", function () { S.pb.ink = inkSel.value; sync(); calc(); });
    function setPages(v) {
      var r = E.pageRange("paperback", S.pb.ink, S.pb.trim) || [24, 828];
      S.pb.pages = v; pagesIn.value = v; pagesR.value = Math.max(r[0], Math.min(r[1], v)); calc();
    }
    pagesIn.addEventListener("input", function () { var v = parseInt(pagesIn.value, 10); if (!isNaN(v)) { S.pb.pages = v; pagesR.value = v; calc(); } });
    pagesR.addEventListener("input", function () { setPages(+pagesR.value); });
    Array.prototype.forEach.call(doc.querySelectorAll(".pf-step__b"), function (b) {
      b.addEventListener("click", function () { setPages(Math.max(1, (+S.pb.pages || 0) + (+b.getAttribute("data-step")))); });
    });
    var rz = 0;
    window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { var s = st(), c = E.cover(s.trim, s.pages, s.ink); if (c.ok) drawBoard(c, c.spine); }, 120); });
    $("pf-tpl-pdf").addEventListener("click", function () {
      var s = st(), c = E.cover(s.trim, s.pages, s.ink); if (!c.ok) return;
      download(templatePdf(c, s), "kdp-cover-template-" + s.trim + "-" + s.pages + "p-" + s.ink + ".pdf");
    });
    $("pf-tpl-png").addEventListener("click", function () {
      var s = st(), c = E.cover(s.trim, s.pages, s.ink); if (!c.ok) return;
      templatePng(c, s, function (blob, dpi) { download(blob, "kdp-cover-template-" + s.trim + "-" + s.pages + "p-" + s.ink + "-" + dpi + "dpi.png"); });
    });
    sync(); calc();
    return { calc: calc, after: function () { calc(); } };
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  /* ======================================================================================
   * PDF + PNG (hand-written: no library, no network)
   * ====================================================================================== */
  var WIN = { "‘": 145, "’": 146, "“": 147, "”": 148, "-": 150, "-": 151, "×": 215, "÷": 247, "·": 183, "−": 45, "…": 133, "é": 233, "è": 232, "•": 149 };
  var HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  function winStr(s) {
    var out = "";
    for (var i = 0; i < s.length; i++) { var ch = s.charAt(i), c = ch.charCodeAt(0); out += c < 128 ? ch : (WIN[ch] ? String.fromCharCode(WIN[ch]) : (c < 256 ? ch : "?")); }
    return out;
  }
  function pdfText(s) { return "(" + winStr(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")"; }
  function textW(s, size, bold) {
    var w = 0, t = winStr(s);
    for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); w += (c >= 32 && c <= 126 ? HW[c - 32] : 556); }
    return w / 1000 * size * (bold ? 1.06 : 1);
  }
  function wrap(s, size, maxW, bold) {
    var words = String(s).split(/\s+/), lines = [], cur = "";
    var parts = [];
    words.forEach(function (w) {   // a word wider than the line (a URL) is cut into pieces that fit
      while (textW(w, size, bold) > maxW && w.length > 1) { var n = w.length; while (n > 1 && textW(w.slice(0, n), size, bold) > maxW) n--; parts.push(w.slice(0, n)); w = w.slice(n); }
      parts.push(w);
    });
    parts.forEach(function (w) { var t = cur ? cur + " " + w : w; if (textW(t, size, bold) > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (v) { return v.toFixed(3); }).join(" "); }
  function buildPdf(pages, title) {   // pages: [{w, h, ops}] in points; returns a Blob
    var objs = [], n = 0;
    function add(s) { objs.push(s); return ++n; }
    var cat = add(null), pagesObj = add(null);
    var f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    var f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    var kids = [];
    pages.forEach(function (p) {
      var body = p.ops.join("\n");
      var content = add("<< /Length " + body.length + " >>\nstream\n" + body + "\nendstream");
      kids.push(add("<< /Type /Page /Parent " + pagesObj + " 0 R /MediaBox [0 0 " + p.w.toFixed(2) + " " + p.h.toFixed(2) + "] /Resources << /Font << /F1 " + f1 + " 0 R /F2 " + f2 + " 0 R >> >> /Contents " + content + " 0 R >>"));
    });
    objs[cat - 1] = "<< /Type /Catalog /Pages " + pagesObj + " 0 R >>";
    objs[pagesObj - 1] = "<< /Type /Pages /Kids [" + kids.map(function (k) { return k + " 0 R"; }).join(" ") + "] /Count " + kids.length + " >>";
    var info = add("<< /Title " + pdfText(title) + " /Producer (Zeal Publishers Platform Planner) /Creator (zealpublishers.com) >>");
    var out = "%PDF-1.4\n%âãÏÓ\n", offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
    var xref = out.length;
    out += "xref\n0 " + (n + 1) + "\n0000000000 65535 f \n" + offs.map(function (o) { return ("0000000000" + o).slice(-10) + " 00000 n \n"; }).join("");
    out += "trailer\n<< /Size " + (n + 1) + " /Root " + cat + " 0 R /Info " + info + " 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    var bytes = new Uint8Array(out.length);
    for (var i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return new Blob([bytes], { type: "application/pdf" });
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob), a = doc.createElement("a");
    a.href = url; a.download = name; doc.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function today() { var d = new Date(); return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); }

  /* ---------------- the spec sheet PDF (US Letter) ---------------- */
  function specSheetPdf(bookLine, rows, tips) {
    var pages = [], ops = null, y = 0, PW = 612, PH = 792, M = 54, CW = PW - 2 * M;
    function newPage() {
      ops = []; pages.push({ w: PW, h: PH, ops: ops }); y = PH - M;
      ops.push(rgb("#064530") + " rg", "0 " + (PH - 10) + " " + PW + " 10 re f");
      ops.push(rgb("#EF9A10") + " rg", "0 " + (PH - 13) + " " + PW + " 3 re f");
    }
    function text(s, size, bold, color, x) {
      ops.push(rgb(color || "#282828") + " rg", "BT /" + (bold ? "F2" : "F1") + " " + size + " Tf 1 0 0 1 " + (x || M).toFixed(2) + " " + y.toFixed(2) + " Tm " + pdfText(s) + " Tj ET");
    }
    function para(s, size, bold, color, indent, lead) {
      wrap(s, size, CW - (indent || 0), bold).forEach(function (l) { if (y < M + 40) newPage(); text(l, size, bold, color, M + (indent || 0)); y -= lead || size * 1.35; });
    }
    function rule(color) { ops.push(rgb(color || "#D9CFC0") + " RG", "0.6 w", M + " " + y.toFixed(2) + " m " + (PW - M) + " " + y.toFixed(2) + " l S"); }
    newPage(); y -= 18;
    text("ZEAL PUBLISHERS  ·  PLATFORM PLANNER", 8.5, true, "#8C5300"); y -= 26;
    text("My book's numbers", 24, true, "#064530"); y -= 22;
    para(bookLine, 11, false, "#282828"); y -= 2;
    para("Per-copy figures from each platform's published formula. Rules checked " + C.verified_label + "; sheet made " + today() + ".", 9, false, "#5F5A52");
    y -= 8; rule("#064530"); y -= 20;
    rows.forEach(function (r) {
      if (y < M + 70) newPage();
      text(r.h, 10.5, true, "#064530");
      var vw = textW(r.v, 13, true); text(r.v, 13, true, "#282828", PW - M - vw); y -= 15;
      para(r.f, 9, false, "#5F5A52", 0, 12);
      if (r.src) { var s = C.sources[r.src]; para("Source: " + s.name + " (verified " + s.verified_label + ") " + s.url, 7.5, false, "#8C5300", 0, 10); }
      y -= 6; rule(); y -= 16;
    });
    if (tips && tips.length) {
      if (y < M + 90) newPage();
      text("What the rules say about this book", 11, true, "#064530"); y -= 16;
      tips.slice(0, 6).forEach(function (t) { para("•  " + t, 9, false, "#282828", 0, 12.5); y -= 2; });
      y -= 6;
    }
    if (y < M + 60) newPage();
    rule("#064530"); y -= 16;
    para("Money is rounded to the nearest cent at each step (KDP says it rounds royalties and delivery costs to two decimal places). Per copy only: this sheet doesn't forecast sales or earnings. Not affiliated with Amazon, Barnes & Noble or Ingram. Not financial, tax or legal advice.", 7.5, false, "#5F5A52", 0, 10);
    para("Zeal Publishers  ·  zealpublishers.com/book-royalty-calculator", 7.5, true, "#064530", 0, 10);
    return buildPdf(pages, "My book's numbers");
  }

  /* ---------------- the cover template: one drawing list, two backends ---------------- */
  function templateOps(c, s) {
    var t = c.trim, b = c.bleed, sp = c.spine, W = c.width, H = c.height, x1 = b + t.w, x2 = x1 + sp, g = C.cover.safe, fv = C.cover.fold_var;
    var bc = C.cover.barcode, bx = x1 - C.cover.barcode_gap - bc[0], by = b + t.h - C.cover.barcode_gap - bc[1];
    var fsz = Math.max(0.085, Math.min(0.14, t.w / 52)), ops = [];
    function rect(x, y, w, h, o) { ops.push({ k: "rect", x: x, y: y, w: w, h: h, fill: o.fill, stroke: o.stroke, lw: o.lw || 0.6, dash: o.dash }); }
    function line(xa, ya, xb, yb, o) { ops.push({ k: "line", x1: xa, y1: ya, x2: xb, y2: yb, stroke: o.stroke, lw: o.lw || 0.6, dash: o.dash }); }
    function text(x, y, str, o) { ops.push({ k: "text", x: x, y: y, s: str, size: o.size || fsz, color: o.color || "#282828", bold: !!o.bold, anchor: o.anchor || "start", rot: o.rot || 0 }); }
    rect(0, 0, W, H, { fill: "#FDEBD0" });                       // bleed: trimmed off
    rect(b, b, 2 * t.w + sp, t.h, { fill: "#FFFFFF" });
    rect(b, b, 2 * t.w + sp, t.h, { stroke: "#282828", lw: 0.75 });   // trim line
    line(x1, 0, x1, H, { stroke: "#C42A29", lw: 0.75, dash: [4, 3] });  // spine folds
    line(x2, 0, x2, H, { stroke: "#C42A29", lw: 0.75, dash: [4, 3] });
    rect(b + g, b + g, t.w - g - fv, t.h - 2 * g, { stroke: "#2F6FDB", lw: 0.6, dash: [2, 2] });   // safe areas
    rect(x2 + fv, b + g, t.w - g - fv, t.h - 2 * g, { stroke: "#2F6FDB", lw: 0.6, dash: [2, 2] });
    if (c.spineText !== "no" && sp > 2 * C.cover.spine_text_gap) rect(x1 + C.cover.spine_text_gap, b + g, sp - 2 * C.cover.spine_text_gap, t.h - 2 * g, { stroke: "#2F6FDB", lw: 0.6, dash: [2, 2] });
    rect(bx, by, bc[0], bc[1], { fill: "#FFF7EA", stroke: "#8C5300", lw: 0.75 });
    text(bx + bc[0] / 2, by + bc[1] / 2 - fsz * 0.2, "BARCODE AREA", { anchor: "middle", bold: true, color: "#8C5300" });
    text(bx + bc[0] / 2, by + bc[1] / 2 + fsz * 1.1, "2 x 1.2 in, keep clear", { anchor: "middle", color: "#8C5300", size: fsz * 0.85 });
    text(b + t.w / 2, b + g + fsz * 2.2, "BACK COVER", { anchor: "middle", bold: true, color: "#064530" });
    text(x2 + t.w / 2, b + g + fsz * 2.2, "FRONT COVER", { anchor: "middle", bold: true, color: "#064530" });
    text(b + t.w / 2, b * 0.72, "BLEED 0.125 in: everything outside the black line is trimmed off", { anchor: "middle", size: Math.min(fsz * 0.75, b * 0.55), color: "#8C5300" });
    var spineLabel = c.spineText === "no" ? "SPINE " + inch(sp) + " in  ·  no spine text under 79 pages" : "SPINE " + inch(sp) + " in  ·  text area 0.0625 in from each fold";
    var ssz = Math.min(fsz, sp * 0.55);
    if (sp >= fsz * 1.3) text(x1 + sp / 2 - ssz * 0.36, b + t.h / 2, spineLabel, { anchor: "middle", rot: 90, size: ssz, color: "#C42A29", bold: true });
    else text(x1 + sp / 2, H - b * 0.35, "SPINE " + inch(sp) + " in", { anchor: "middle", size: Math.min(fsz * 0.75, b * 0.5), color: "#C42A29", bold: true });
    var info = ["KDP paperback cover template", trimName(t) + " in  ·  " + s.pages + " pages  ·  " + inkLabel(s.ink).toLowerCase(),
                "Full cover " + inch(W) + " x " + inch(H) + " in  ·  spine " + inch(sp) + " in  ·  bleed 0.125 in",
                "Spine = " + s.pages + " x " + c.spineFactor + " in (KDP). Width = bleed + back + spine + front + bleed.",
                "Blue dashes: safe zones (0.125 in inside the trim, 0.0625 in from the folds). Red dashes: spine folds.",
                "Guide layer only: hide it before you export. Check your file in KDP's previewer.",
                "Made " + today() + " with Zeal Publishers' cover size calculator (rules checked " + C.verified_label + ")."];
    var iy = b + t.h * 0.42;
    info.forEach(function (l, i) { text(x2 + t.w / 2, iy + i * fsz * 1.6, l, { anchor: "middle", size: i === 0 ? fsz * 1.15 : fsz * 0.82, bold: i === 0, color: i === 0 ? "#064530" : "#5F5A52" }); });
    return ops;
  }
  function templatePdf(c, s) {
    var ops = templateOps(c, s), W = c.width * 72, H = c.height * 72, out = [];
    function X(x) { return (x * 72).toFixed(3); }
    function Y(y) { return (H - y * 72).toFixed(3); }
    ops.forEach(function (o) {
      if (o.k === "rect") {
        if (o.fill) out.push(rgb(o.fill) + " rg", X(o.x) + " " + (H - (o.y + o.h) * 72).toFixed(3) + " " + (o.w * 72).toFixed(3) + " " + (o.h * 72).toFixed(3) + " re f");
        if (o.stroke) out.push(rgb(o.stroke) + " RG", o.lw + " w", o.dash ? "[" + o.dash.join(" ") + "] 0 d" : "[] 0 d", X(o.x) + " " + (H - (o.y + o.h) * 72).toFixed(3) + " " + (o.w * 72).toFixed(3) + " " + (o.h * 72).toFixed(3) + " re S");
      } else if (o.k === "line") {
        out.push(rgb(o.stroke) + " RG", o.lw + " w", o.dash ? "[" + o.dash.join(" ") + "] 0 d" : "[] 0 d", X(o.x1) + " " + Y(o.y1) + " m " + X(o.x2) + " " + Y(o.y2) + " l S");
      } else if (o.k === "text") {
        var pt = o.size * 72, w = textW(o.s, pt, o.bold), dx = o.anchor === "middle" ? -w / 2 : (o.anchor === "end" ? -w : 0);
        var m = o.rot === 90 ? "0 -1 1 0 " + (o.x * 72).toFixed(3) + " " + (H - o.y * 72 - dx).toFixed(3) : "1 0 0 1 " + (o.x * 72 + dx).toFixed(3) + " " + Y(o.y);
        out.push(rgb(o.color) + " rg", "BT /" + (o.bold ? "F2" : "F1") + " " + pt.toFixed(2) + " Tf " + m + " Tm " + pdfText(o.s) + " Tj ET");
      }
    });
    return buildPdf([{ w: W, h: H, ops: out }], "KDP cover template " + trimName(c.trim) + " " + s.pages + "p");
  }
  function templatePng(c, s, done) {
    var dpi = Math.min(300, Math.floor(Math.sqrt(16000000 / (c.width * c.height))));   // stays under mobile canvas limits
    var cv = doc.createElement("canvas"), W = Math.round(c.width * dpi), H = Math.round(c.height * dpi);
    cv.width = W; cv.height = H;
    var x = cv.getContext("2d"), k = dpi / 72;
    templateOps(c, s).forEach(function (o) {
      x.save();
      if (o.k === "rect") {
        if (o.fill) { x.fillStyle = o.fill; x.fillRect(o.x * dpi, o.y * dpi, o.w * dpi, o.h * dpi); }
        if (o.stroke) { x.strokeStyle = o.stroke; x.lineWidth = o.lw * k; x.setLineDash(o.dash ? o.dash.map(function (d) { return d * k; }) : []); x.strokeRect(o.x * dpi, o.y * dpi, o.w * dpi, o.h * dpi); }
      } else if (o.k === "line") {
        x.strokeStyle = o.stroke; x.lineWidth = o.lw * k; x.setLineDash(o.dash ? o.dash.map(function (d) { return d * k; }) : []);
        x.beginPath(); x.moveTo(o.x1 * dpi, o.y1 * dpi); x.lineTo(o.x2 * dpi, o.y2 * dpi); x.stroke();
      } else if (o.k === "text") {
        x.fillStyle = o.color; x.font = (o.bold ? "700 " : "400 ") + (o.size * dpi).toFixed(1) + "px Helvetica, Arial, sans-serif";
        x.textAlign = o.anchor === "middle" ? "center" : (o.anchor === "end" ? "right" : "left"); x.textBaseline = "alphabetic";
        x.translate(o.x * dpi, o.y * dpi); if (o.rot === 90) x.rotate(Math.PI / 2);
        x.fillText(o.s.replace(/−/g, "-"), 0, 0);
      }
      x.restore();
    });
    cv.toBlob(function (blob) {
      if (!blob || !blob.arrayBuffer) { done(blob, dpi); return; }
      blob.arrayBuffer().then(function (buf) { done(withDpi(new Uint8Array(buf), dpi), dpi); }, function () { done(blob, dpi); });
    }, "image/png");
  }
  function withDpi(png, dpi) {   // insert a pHYs chunk (pixels per metre) right after IHDR
    var ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    var at = 8 + 25, out = new Uint8Array(png.length + 21);   // signature (8) + IHDR chunk (25)
    out.set(png.subarray(0, at), 0); out.set(chunk, at); out.set(png.subarray(at), at + 21);
    return new Blob([out], { type: "image/png" });
  }
  var CRC = null;
  function crc32(bytes) {
    if (!CRC) { CRC = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    var x = 0xFFFFFFFF; for (var i = 0; i < bytes.length; i++) x = CRC[(x ^ bytes[i]) & 255] ^ (x >>> 8);
    return (x ^ 0xFFFFFFFF) >>> 0;
  }

  /* ======================================================================================
   * THE GATE (both pages) + call me now
   * ====================================================================================== */
  var page = KIND === "cover" ? coverPage() : royaltyPage();
  function attribution(payload) {
    if (window.ZealAttr && ZealAttr.fields) { var f = ZealAttr.fields(); for (var k2 in f) if (payload[k2] == null) payload[k2] = f[k2]; }
    return payload;
  }
  var form = $("pf-form"), errEl = $("pf-err"), goBtn = $("pf-go");
  var PAGE = KIND === "cover" ? "book-cover-size-calculator" : "book-royalty-calculator";
  var MAGNET = KIND === "cover" ? "Platform Planner: cover template" : "Platform Planner: spec sheet";
  function showReport(focus) {
    $("pf-gatesec").hidden = true; $("pf-report").hidden = false;
    page.after();
    $("pf-callnow").hidden = !lead;
    if (focus) { scrollTo($("pf-report")); $("pf-r-h").focus({ preventScroll: true }); }
  }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("pf-name").value.trim(), email = $("pf-email").value.trim();
    var digits = $("pf-phone").value.replace(/\D/g, "").replace(/^0+/, "");
    var need = form.querySelector('input[name="need"]:checked'), when = form.querySelector('input[name="timing"]:checked');
    if (!name) { errEl.textContent = "Please add your name."; $("pf-name").focus(); return; }
    if (digits.length < 7) { errEl.textContent = "Please enter a phone number we can reach you on."; $("pf-phone").focus(); return; }
    if (email && email.indexOf("@") < 1) { errEl.textContent = "That email looks off. Fix it or leave it blank."; $("pf-email").focus(); return; }
    if (!need) { errEl.textContent = "Please pick what you need next."; form.querySelector('input[name="need"]').focus(); return; }
    if (!when) { errEl.textContent = "Please pick when you're publishing."; form.querySelector('input[name="timing"]').focus(); return; }
    errEl.textContent = ""; goBtn.disabled = true; goBtn.setAttribute("aria-busy", "true");
    S.need = need.value; S.timing = when.value; save();
    var phone = $("pf-cc").value + digits;
    var payload = attribution({ name: name, phone: phone, email: email, page: PAGE, form_type: "platform_planner", magnet: MAGNET,
                                message: E.summary(KIND, st(), { need: S.need, timing: S.timing }) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        goBtn.disabled = false; goBtn.removeAttribute("aria-busy");
        if (!d || !d.ok) { errEl.textContent = (d && d.error) || "Something went wrong. Please try again."; return; }
        lead = { name: name, email: email, cc: $("pf-cc").value, digits: digits, phone: phone };
        try { sessionStorage.setItem(LKEY, JSON.stringify(lead)); } catch (e) { /* fine */ }
        S.gated[KIND] = true; save();
        showReport(true);
      })
      .catch(function () { errEl.textContent = "Network error. Please try again."; goBtn.disabled = false; goBtn.removeAttribute("aria-busy"); });
  });
  $("pf-again").addEventListener("click", function () { scrollTo($("pf-calc")); });
  $("pf-cta-go").addEventListener("click", function () {
    if ((this.getAttribute("href") || "").indexOf("/contact") !== 0) return;
    try {
      sessionStorage.setItem("zeal_prefill", JSON.stringify({ name: lead ? lead.name : "", email: lead ? lead.email : "", cc: lead ? lead.cc : "", phone: lead ? lead.digits : "",
        notes: "Platform Planner: " + E.summary(KIND, st(), { need: S.need, timing: S.timing }).slice(0, 300) }));
    } catch (e) { /* the booking still works without the prefill */ }
  });
  var callBtn = $("pf-callnow");
  callBtn.addEventListener("click", function () {
    if (!lead) return;
    callBtn.disabled = true;
    var payload = attribution({ name: lead.name, phone: lead.phone, email: lead.email, page: PAGE, form_type: "call_now", magnet: MAGNET,
                                message: "CALL ME NOW | " + E.summary(KIND, st(), { need: S.need, timing: S.timing }) });
    fetch("/inbound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var done = $("pf-callnow-done");
        if (!d || !d.ok) { done.hidden = false; done.textContent = (d && d.error) || "That didn’t go through. Please ring us instead."; callBtn.disabled = false; return; }
        done.textContent = P.callback_confirmation.replace("{phone}", lead.cc + " " + lead.digits);
        done.hidden = false; callBtn.querySelector("span").textContent = "Call requested";
      })
      .catch(function () { var done = $("pf-callnow-done"); done.hidden = false; done.textContent = "Network error. Please ring us instead."; callBtn.disabled = false; });
  });
  if (S.gated[KIND]) showReport(false);
})();
