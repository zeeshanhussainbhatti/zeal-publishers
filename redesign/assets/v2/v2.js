/* Zeal Publishers V2: scroll-driven 3D motion for every page (GSAP + ScrollTrigger + Lenis). */
(function () {
  var d = document, html = d.documentElement;
  html.classList.add('v2');
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  var touch = window.matchMedia && matchMedia('(hover:none)').matches;

  // reading progress bar
  var bar = d.createElement('div'); bar.className = 'v2-progress'; d.body.appendChild(bar);
  function prog() { var h = d.documentElement.scrollHeight - innerHeight; bar.style.transform = 'scaleX(' + (h > 0 ? scrollY / h : 0) + ')'; }
  addEventListener('scroll', prog, { passive: true }); prog();

  if (calm || !window.gsap || !window.ScrollTrigger) { html.classList.add('v2-static'); return; }
  var gsap = window.gsap, ST = window.ScrollTrigger;
  gsap.registerPlugin(ST);

  // smooth scrolling on mouse/trackpad devices
  if (window.Lenis && !touch) {
    var lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1 });
    lenis.on('scroll', ST.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    d.addEventListener('click', function (e) {               // keep in-page links smooth
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || a.getAttribute('href').length < 2) return;
      var t = d.querySelector(a.getAttribute('href')); if (!t) return;
      e.preventDefault(); lenis.scrollTo(t, { offset: -90 });
    });
  }

  // split headings into words that rise in 3D
  function split(el) {
    if (el.dataset.split) return; el.dataset.split = '1';
    var walker = d.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      if (!n.nodeValue.trim()) return;
      var frag = d.createDocumentFragment();
      n.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(d.createTextNode(part)); return; }
        var o = d.createElement('span'); o.className = 'v2-w';
        var i = d.createElement('span'); i.className = 'v2-wi'; i.textContent = part;
        o.appendChild(i); frag.appendChild(o);
      });
      n.parentNode.replaceChild(frag, n);
    });
    return el.querySelectorAll('.v2-wi');
  }
  var heads = d.querySelectorAll('main h2:not(.sr-only), .page-hero h1, .hero h1');
  heads.forEach(function (h) {
    if (h.closest('.legacy, .form-card, .qcard, .v2-story, .faq-side .callcard')) return;
    var words = split(h); if (!words || !words.length) return;
    var inHero = h.closest('.hero, .page-hero');
    gsap.from(words, {
      yPercent: 115, rotateX: -75, opacity: 0, transformOrigin: '50% 100% -20px', duration: 1, ease: 'power4.out', stagger: 0.045,
      scrollTrigger: inHero ? null : { trigger: h, start: 'top 88%', once: true }, delay: inHero ? 0.1 : 0
    });
  });

  // eyebrows and lead paragraphs
  gsap.utils.toArray('main .eyebrow, main .lead').forEach(function (el) {
    if (el.closest('.legacy, .v2-story')) return;
    gsap.from(el, { y: 26, opacity: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
  });

  // cards arrive from depth, in batches
  var cardSel = '.svc, .pk, .tool, .hub-grid > a, .post-card, .rv-grid .rv, .cards .card, .cs-card, .related > a, .colophon > div, .promise .col, .proof-grid > div, .tab, .faq-list details, main details, .cs-steps li, .chips li';
  var cards = gsap.utils.toArray(cardSel).filter(function (el) { return !el.closest('.legacy, .v2-story'); });
  gsap.set(cards, { opacity: 0 });
  ST.batch(cards, {
    start: 'top 92%', once: true,
    onEnter: function (batch) {
      gsap.fromTo(batch, { opacity: 0, y: 80, z: -160, rotateX: 24, transformPerspective: 1000, transformOrigin: '50% 0%' },
        { opacity: 1, y: 0, z: 0, rotateX: 0, duration: 1.1, ease: 'power3.out', stagger: 0.09, clearProps: 'transform,transformPerspective' });
    }
  });

  // heroes: content drifts up and the visual tips back in 3D as you leave
  d.querySelectorAll('.hero, .page-hero').forEach(function (hero) {
    var grid = hero.querySelector('.hero-grid, .ph-grid, .contact-split'); if (!grid) return;
    var text = grid.firstElementChild, vis = grid.children[1];
    var tl = gsap.timeline({ scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
    if (text) tl.to(text, { yPercent: -14, opacity: .25, ease: 'none' }, 0);
    if (vis && !vis.hasAttribute('data-v2-hero')) tl.to(vis, { yPercent: 10, rotateX: 18, scale: .92, transformPerspective: 1200, ease: 'none' }, 0);
  });

  // inner-page hero books open with the scroll
  d.querySelectorAll('.hero-book .bk-open').forEach(function (book) {
    var hero = book.closest('.page-hero') || book;
    ST.create({
      trigger: hero, start: 'top top', end: 'bottom 30%', scrub: .6,
      onUpdate: function (s) {
        var p = s.progress, o = Math.min(1, p * 1.6), leaf = Math.max(0, Math.min(1, (p - .35) * 2.2));
        book.style.setProperty('--open', o.toFixed(3)); book.style.setProperty('--leaf', leaf.toFixed(3));
        book.style.setProperty('--by', (-28 + 22 * o).toFixed(1) + 'deg');
      }
    });
    // a gentle first opening on load, so the effect is noticed
    gsap.fromTo(book, { '--open': 0 }, { '--open': .18, duration: 1.4, delay: .6, ease: 'power2.out' });
  });

  // case study / local guide visuals turn with the scroll
  d.querySelectorAll('.cs-scene, .pl-scene').forEach(function (sc) {
    gsap.fromTo(sc, { rotateY: -18, rotateX: 6 }, { rotateY: 8, rotateX: -4, ease: 'none', scrollTrigger: { trigger: sc, start: 'top 80%', end: 'bottom top', scrub: true } });
  });

  // image parallax inside their frames
  gsap.utils.toArray('.post-card .pc-img img, .cs-media img, .hero-img img').forEach(function (img) {
    gsap.fromTo(img, { yPercent: -7, scale: 1.14 }, { yPercent: 7, scale: 1.14, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  // platforms strip slides sideways
  var plat = d.querySelector('.platforms ul');
  if (plat) gsap.fromTo(plat, { xPercent: 8 }, { xPercent: -8, ease: 'none', scrollTrigger: { trigger: plat, start: 'top bottom', end: 'bottom top', scrub: true } });

  // the closing call to action rises out of the page
  d.querySelectorAll('.cta .form-card, .cta-grid > div:first-child').forEach(function (el, i) {
    gsap.from(el, { y: 90, rotateX: 16, opacity: 0, transformPerspective: 1100, duration: 1.1, ease: 'power3.out', delay: i * .1, scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
  });
  // footer columns
  gsap.from('footer .f-grid > div', { y: 40, opacity: 0, stagger: .08, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: 'footer', start: 'top 92%', once: true } });

  // safety net: after a jump (End key, in-page link), anything already passed is shown at once
  var sweepT = 0;
  function sweep() {
    var bottom = innerHeight * 1.05;
    d.querySelectorAll('main h2 .v2-wi, ' + cardSel + ', main .eyebrow, main .lead, footer .f-grid > div').forEach(function (el) {
      if (el.closest('.legacy, .v2-story')) return;
      if (parseFloat(getComputedStyle(el).opacity) < .05 && el.getBoundingClientRect().top < bottom) {
        gsap.to(el, { opacity: 1, yPercent: 0, y: 0, z: 0, rotateX: 0, duration: .5, overwrite: true, clearProps: 'transform' });
      }
    });
  }
  addEventListener('scroll', function () { clearTimeout(sweepT); sweepT = setTimeout(sweep, 350); }, { passive: true });
  addEventListener('load', function () { ST.refresh(); setTimeout(sweep, 2500); });
})();
