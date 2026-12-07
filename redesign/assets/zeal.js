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
