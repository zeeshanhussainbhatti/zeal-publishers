/* Zeal Publishers redesign: shared behaviour (no dependencies). */
(function () {
  var d = document;
  d.documentElement.classList.add('rv-on');

  // Mobile menu
  var b = d.querySelector('.burger'), m = d.getElementById('mmenu');
  if (b && m) b.addEventListener('click', function () { var o = m.classList.toggle('open'); b.setAttribute('aria-expanded', o); });

  // Tabs (ARIA, arrow keys)
  var tabs = [].slice.call(d.querySelectorAll('[role=tab]'));
  function sel(t) {
    tabs.forEach(function (x) {
      var on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
      var p = d.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !on;
    });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { sel(t); });
    t.addEventListener('keydown', function (e) {
      var k = e.key, n = null;
      if (k === 'ArrowDown' || k === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
      if (k === 'ArrowUp' || k === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
      if (n) { e.preventDefault(); sel(n); n.focus(); }
    });
  });

  // Ghostwriting estimator: $7 base + research + interviews + revisions, capped at $20
  // (matches the published example: standard research, 8 interviews, 4 rounds = $13/page)
  var f = d.getElementById('gwcalc');
  function money(n) { return '$' + n.toLocaleString('en-US'); }
  function calc() {
    var p = +f.pages.value, v = function (n) { return +f.querySelector('input[name=' + n + ']:checked').value; };
    var rate = Math.min(20, 7 + v('res') + v('int') + v('rev'));
    d.getElementById('pagesOut').textContent = p + ' pages';
    d.getElementById('words').textContent = (p * 250).toLocaleString('en-US');
    d.getElementById('rate').textContent = money(rate);
    d.getElementById('total').textContent = money(rate * p);
  }
  if (f) { f.addEventListener('input', calc); calc(); }

  // Reveal on scroll
  var els = d.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el) { io.observe(el); });
  } else els.forEach(function (el) { el.classList.add('in'); });

  // Table of contents: highlight the section in view
  var toc = d.querySelectorAll('.toc a');
  if (toc.length && 'IntersectionObserver' in window) {
    var map = {};
    toc.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var tio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { toc.forEach(function (a) { a.classList.remove('on'); }); var a = map[e.target.id]; if (a) a.classList.add('on'); }
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    Object.keys(map).forEach(function (id) { var h = d.getElementById(id); if (h) tio.observe(h); });
  }

  // Blog filters
  var fb = d.querySelectorAll('.filters button');
  fb.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var c = btn.getAttribute('data-f');
      fb.forEach(function (x) { x.setAttribute('aria-pressed', x === btn); });
      d.querySelectorAll('.post-card').forEach(function (p) {
        p.hidden = !(c === 'all' || (p.getAttribute('data-cat') || '').indexOf(c) > -1);
      });
    });
  });
})();

/* 3D: pointer parallax on the homepage scene + card tilt (mouse devices only) */
(function () {
  var d = document;
  var fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (!fine || calm) return;

  var scene = d.querySelector('.scene'), hero = d.querySelector('.hero');
  if (scene && hero) {
    var raf = 0;
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () { scene.style.setProperty('--mx', x.toFixed(3)); scene.style.setProperty('--my', y.toFixed(3)); });
    });
    hero.addEventListener('pointerleave', function () { scene.style.setProperty('--mx', 0); scene.style.setProperty('--my', 0); });
  }

  var sel = '.svc, .pk, .hub-grid a, .post-card, .tool, .related a, .cards .card, .rv-grid .rv, .colophon div';
  d.querySelectorAll(sel).forEach(function (el) {
    if (el.closest('.legacy')) return;
    var max = el.offsetWidth > 480 ? 2 : 4;
    el.classList.add('tilt');
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ty', ((x - .5) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--tx', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    });
    el.addEventListener('pointerleave', function () { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
  });
})();

/* Homepage hero book opens as the page scrolls */
(function () {
  var d = document, scene = d.querySelector('.scene'), hero = d.querySelector('.hero');
  if (!scene || !hero) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  var raf = 0;
  function update() {
    raf = 0;
    var o, vh = window.innerHeight;
    if (window.innerWidth <= 900) {
      // phones: the scene sits below the text, so open it as the scene itself scrolls into view
      var sr = d.querySelector('.stage').getBoundingClientRect();
      o = Math.min(1, Math.max(0, (vh * 0.42 - sr.top) / (vh * 0.3)));  // starts once the book is mid-screen
    } else {
      var r = hero.getBoundingClientRect();
      o = Math.min(1, Math.max(0, -r.top / (r.height * 0.38)));
    }
    scene.style.setProperty('--o', o.toFixed(3));
    var hint = d.querySelector('.open-hint'); if (hint) hint.style.setProperty('--o', o.toFixed(3));
  }
  window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
  update();
})();

/* Inner hero books: tap or Enter also opens them */
document.querySelectorAll('.hero-book').forEach(function (b) {
  b.setAttribute('tabindex', '0');
  b.addEventListener('click', function () { b.classList.toggle('is-open'); });
  b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.classList.toggle('is-open'); } });
});

/* Case study hero: the photo + book scene follows the pointer */
(function () {
  var st = document.querySelector('[data-cs-stage]');
  if (!st || !(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches)) return;
  var sc = st.querySelector('.cs-scene'), hero = st.closest('.page-hero') || st, raf = 0;
  hero.addEventListener('pointermove', function (e) {
    var r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () { sc.style.setProperty('--mx', x.toFixed(3)); sc.style.setProperty('--my', y.toFixed(3)); });
  });
  hero.addEventListener('pointerleave', function () { sc.style.setProperty('--mx', 0); sc.style.setProperty('--my', 0); });
})();

/* Phones: show the desktop hero scene, scaled down to fit the screen */
(function () {
  var st = document.querySelector('.hero .stage'); if (!st) return;
  var W = 520;
  function fit() {
    if (window.innerWidth > 900) { st.style.removeProperty('--s'); return; }
    var w = st.parentElement.getBoundingClientRect().width;
    st.style.setProperty('--s', Math.min(1, w / W).toFixed(4));
    st.style.setProperty('--ml', Math.max(0, (w - W * Math.min(1, w / W)) / 2).toFixed(1) + 'px');
  }
  fit(); window.addEventListener('resize', fit);
})();

/* Local guides: the pop-up book's layers stand up when it comes into view; the book follows the pointer */
(function () {
  var pu = document.querySelector('[data-popup]'); if (!pu) return;
  var up = function () { pu.classList.add('is-up'); };
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { setTimeout(up, 250); io.disconnect(); } }); }, { threshold: .35 });
    io.observe(pu);
  } else up();
  if (!(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches)) return;
  var tilt = pu.querySelector('.pu-tilt'), hero = pu.closest('.page-hero') || pu, raf = 0;
  hero.addEventListener('pointermove', function (e) {
    var r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { tilt.style.setProperty('--mx', x.toFixed(3)); tilt.style.setProperty('--my', y.toFixed(3)); });
  });
  hero.addEventListener('pointerleave', function () { tilt.style.setProperty('--mx', 0); tilt.style.setProperty('--my', 0); });
})();
