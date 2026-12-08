/* Zeal Publishers V2: WebGL scenes for the homepage.
 *  1. Hero: a lit 3D book with gold dust that follows the pointer and opens as you scroll.
 *  2. Story: a pinned scroll section where a manuscript becomes a book on a shelf:
 *     pages fly in -> the edit (red pen) -> the cover closes -> the book stands and turns -> onto the shelf.
 * Bundled with esbuild (tree-shaken Three.js) into /assets/v2/home3d.js. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BoxGeometry, PlaneGeometry, MeshStandardMaterial,
  MeshBasicMaterial, AmbientLight, DirectionalLight, PointLight, CanvasTexture, SRGBColorSpace, Points,
  BufferGeometry, Float32BufferAttribute, PointsMaterial, AdditiveBlending, ACESFilmicToneMapping, DoubleSide,
  MathUtils, Color,
} from 'three';

const V3 = document.documentElement.dataset.theme === 'v3';
const V3MAP = { '#25345f': '#0f5a40', '#16213f': '#0b3d2c', '#0a0f1f': '#04241a', '#070b16': '#03190f', '#1c2848': '#0d4a35',
  '#1f2c52': '#0e4d37', '#18223f': '#0d4a35', '#c9a24a': '#e19a1b', '#e6c97f': '#f4c06a', '#f0d58f': '#f8cf7f', '#9c7a2c': '#b06f08',
  '#7d5f1f': '#8c5300', '#8a6a22': '#9a5d06', '#d9b965': '#eeb24a', '#a5822f': '#b97810', '#8a93b8': '#a9c2b3' };
const C = (hex) => (V3 && V3MAP[hex.toLowerCase()]) || hex;
const NAVY = C('#16213f'), NAVY2 = C('#0a0f1f'), GOLD = C('#c9a24a'), GOLD2 = C('#e6c97f'), CREAM = C('#f6efe1');
const SERIF = '"Fraunces", Georgia, serif', SANS = '"Inter", system-ui, sans-serif';
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);                       // smoothstep
const seg = (p, a, b) => ease(clamp01((p - a) / (b - a)));     // eased progress of p inside [a, b]
const isSmall = () => window.innerWidth < 760;
const calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- textures drawn on canvas (no image downloads) ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
function coverTex(title1 = 'Your', title2 = 'Story,', title3 = 'Published.', kicker = 'A ZEAL EDITION', palette = 'navy') {
  return canvasTex(1024, 1424, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    if (palette === 'gold') { bg.addColorStop(0, C('#f0d58f')); bg.addColorStop(.5, GOLD); bg.addColorStop(1, C('#9c7a2c')); }
    else if (palette === 'crimson') { bg.addColorStop(0, C('#9c3a30')); bg.addColorStop(1, C('#4a1511')); }
    else { bg.addColorStop(0, C('#25345f')); bg.addColorStop(.55, NAVY); bg.addColorStop(1, NAVY2); }
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const ink = palette === 'gold' ? NAVY2 : GOLD2;
    g.strokeStyle = ink; g.globalAlpha = .7; g.lineWidth = 4; g.strokeRect(54, 54, w - 108, h - 108); g.globalAlpha = 1;
    g.fillStyle = ink; g.font = `600 34px ${SANS}`; g.textAlign = 'left';
    g.save(); g.letterSpacing = '12px'; g.fillText(kicker, 110, 170); g.restore();
    g.fillRect(110, 200, 220, 3);
    g.fillStyle = palette === 'gold' ? NAVY2 : C('#ffffff'); g.font = `600 150px ${SERIF}`;
    g.fillText(title1, 104, 640);
    g.fillStyle = ink; g.font = `italic 400 150px ${SERIF}`; g.fillText(title2, 104, 800);
    g.fillStyle = palette === 'gold' ? NAVY2 : C('#ffffff'); g.font = `600 150px ${SERIF}`; g.fillText(title3, 104, 960);
    g.fillStyle = ink; g.font = `600 30px ${SANS}`; g.save(); g.letterSpacing = '10px'; g.fillText('YOUR NAME', 110, h - 130); g.restore();
    g.beginPath(); g.arc(w - 170, h - 150, 46, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = ink; g.stroke();
    g.font = `italic 400 60px ${SERIF}`; g.textAlign = 'center'; g.fillText('Z', w - 170, h - 128);
  });
}
function spineTex(text, palette = 'navy') {
  return canvasTex(160, 1424, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, 0);
    if (palette === 'gold') { bg.addColorStop(0, C('#7d5f1f')); bg.addColorStop(.5, GOLD); bg.addColorStop(1, C('#8a6a22')); }
    else if (palette === 'crimson') { bg.addColorStop(0, C('#3a0f0c')); bg.addColorStop(.5, C('#7a2a22')); bg.addColorStop(1, C('#3a0f0c')); }
    else { bg.addColorStop(0, C('#070b16')); bg.addColorStop(.5, C('#1c2848')); bg.addColorStop(1, C('#070b16')); }
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = palette === 'gold' ? NAVY2 : GOLD2;
    g.fillRect(20, 90, w - 40, 3); g.fillRect(20, h - 93, w - 40, 3);
    g.save(); g.translate(w / 2 + 14, h / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center';
    g.font = `600 44px ${SERIF}`; g.fillText(text, 0, 0); g.restore();
  });
}
const pageEdgeTex = () => canvasTex(512, 64, (g, w, h) => {
  g.fillStyle = C('#efe5cf'); g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) { g.fillStyle = y % 4 ? C('#e2d4b6') : C('#f7efdc'); g.fillRect(0, y, w, 1); }
});
function pageTex({ heading = '', sub = '', marks = false, lines = 18 } = {}) {
  return canvasTex(720, 1000, (g, w, h) => {
    g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, 60, 0); grd.addColorStop(0, 'rgba(0,0,0,.10)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 60, h);
    let y = 120;
    if (sub) { g.fillStyle = C('#8a6a22'); g.font = `700 22px ${SANS}`; g.save(); g.letterSpacing = '6px'; g.fillText(sub, 80, y); g.restore(); y += 70; }
    if (heading) { g.fillStyle = C('#0d1322'); g.font = `600 58px ${SERIF}`; heading.split('\n').forEach((l) => { g.fillText(l, 80, y); y += 66; }); y += 20; }
    for (let i = 0; i < lines && y < h - 80; i++, y += 40) {
      g.fillStyle = C('#d9cbb0'); g.fillRect(80, y, (i % 5 === 4 ? .55 : .9 - (i % 3) * .06) * (w - 160), 9);
    }
    if (marks) {
      g.strokeStyle = C('#b8382c'); g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.ellipse(300, 330, 150, 34, -.06, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(90, 470); g.lineTo(520, 466); g.stroke();
      g.beginPath(); g.moveTo(560, 580); g.lineTo(600, 540); g.lineTo(640, 600); g.stroke();
      g.fillStyle = C('#b8382c'); g.font = `italic 400 40px ${SERIF}`; g.fillText('tighten', 520, 300); g.fillText('¶ new para', 420, 680);
    }
  });
}

function backTex(palette = 'navy') {
  return canvasTex(1024, 1424, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    if (palette === 'gold') { bg.addColorStop(0, C('#d9b965')); bg.addColorStop(1, C('#9c7a2c')); }
    else if (palette === 'crimson') { bg.addColorStop(0, C('#7a2a22')); bg.addColorStop(1, C('#3a0f0c')); }
    else { bg.addColorStop(0, C('#1f2c52')); bg.addColorStop(1, NAVY2); }
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const ink = palette === 'gold' ? NAVY2 : GOLD2;
    g.fillStyle = ink; g.font = `italic 400 58px ${SERIF}`; g.textAlign = 'left';
    ['“A book that finally', 'sounds like me.”'].forEach((l, i) => g.fillText(l, 110, 260 + i * 74));
    g.globalAlpha = .5; for (let i = 0; i < 9; i++) g.fillRect(110, 470 + i * 48, (i % 4 === 3 ? .5 : .85) * (w - 220), 12); g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.fillRect(w - 380, h - 300, 270, 170);
    g.fillStyle = '#111'; for (let x = 0; x < 230; x += 6) g.fillRect(w - 360 + x, h - 280, (x * 7) % 3 + 1, 110);
    g.fillStyle = ink; g.font = `600 30px ${SANS}`; g.save(); g.letterSpacing = '8px'; g.fillText('ZEAL PUBLISHERS', 110, h - 140); g.restore();
  });
}

function wrapCoverTex(title, kicker) {
  return canvasTex(1024, 1424, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, C('#25345f')); bg.addColorStop(.55, NAVY); bg.addColorStop(1, NAVY2);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = GOLD2; g.globalAlpha = .7; g.lineWidth = 4; g.strokeRect(54, 54, w - 108, h - 108); g.globalAlpha = 1;
    g.fillStyle = GOLD2; g.font = `600 30px ${SANS}`; g.save(); g.letterSpacing = '10px'; g.fillText(kicker.toUpperCase().slice(0, 30), 110, 170); g.restore();
    g.fillRect(110, 198, 220, 3);
    let size = 118, lines;
    const words = title.split(/\s+/);
    for (; size >= 64; size -= 6) {           // largest size whose wrapped title fits in 6 lines
      g.font = `600 ${size}px ${SERIF}`; lines = []; let cur = '';
      words.forEach((wd) => { const t = cur ? cur + ' ' + wd : wd; if (g.measureText(t).width > w - 220 && cur) { lines.push(cur); cur = wd; } else cur = t; });
      if (cur) lines.push(cur);
      if (lines.length * size * 1.08 < 780) break;
    }
    lines.forEach((l, i) => { g.fillStyle = i === lines.length - 1 ? GOLD2 : '#ffffff'; g.font = `${i === lines.length - 1 ? 'italic 400' : '600'} ${size}px ${SERIF}`; g.fillText(l, 104, 470 + i * size * 1.08); });
    g.fillStyle = GOLD2; g.font = `600 30px ${SANS}`; g.save(); g.letterSpacing = '10px'; g.fillText('ZEAL PUBLISHERS', 110, h - 130); g.restore();
    g.beginPath(); g.arc(w - 170, h - 150, 46, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = GOLD2; g.stroke();
    g.font = `italic 400 60px ${SERIF}`; g.textAlign = 'center'; g.fillText('Z', w - 170, h - 128);
  });
}

/* ---------- a book: page block + back cover + spine + hinged front cover ---------- */
function makeBook({ w = 2.1, h = 2.9, d = .42, palette = 'navy', title = ['Your', 'Story,', 'Published.'], spine = 'YOUR STORY · ZEAL', inside = true, cover = null } = {}) {
  const book = new Group();
  const board = .05, edge = pageEdgeTex();
  const coverMat = new MeshStandardMaterial({ map: cover || coverTex(...title, 'A ZEAL EDITION', palette), roughness: .55, metalness: .15 });
  const plainMat = new MeshStandardMaterial({ color: palette === 'gold' ? GOLD : palette === 'crimson' ? C('#6e221c') : NAVY, roughness: .6, metalness: .12 });
  const spineMat = new MeshStandardMaterial({ map: spineTex(spine, palette), roughness: .55, metalness: .15 });
  const pageSide = new MeshStandardMaterial({ map: edge, roughness: .9 });
  const pageTop = new MeshStandardMaterial({ color: C('#efe5cf'), roughness: .9 });
  const firstPage = new MeshStandardMaterial({ map: pageTex({ sub: 'CHAPTER ONE', heading: 'Your story\nstarts here.' }), roughness: .85 });
  // page block (+x right edge, +y up, +z front)
  const block = new Mesh(new BoxGeometry(w - .08, h - .1, d - board * 2), [pageSide, pageSide, pageTop, pageTop, firstPage, pageTop]);
  block.position.set(.02, 0, 0); book.add(block);
  const backMat = new MeshStandardMaterial({ map: backTex(palette), roughness: .55, metalness: .15 });
  const back = new Mesh(new BoxGeometry(w, h, board), [plainMat, plainMat, plainMat, plainMat, plainMat, backMat]);
  back.position.z = -d / 2 + board / 2; book.add(back);
  const spineM = new Mesh(new BoxGeometry(board, h, d), [plainMat, spineMat, plainMat, plainMat, plainMat, plainMat]);
  spineM.position.x = -w / 2; book.add(spineM);
  // the front cover hinges on the spine: rotate pivot.rotation.y to open (0 = closed, -PI*0.9 = open)
  const pivot = new Group(); pivot.position.set(-w / 2, 0, d / 2 - board / 2); book.add(pivot);
  const insideMat = new MeshStandardMaterial({ color: inside ? C('#d9bd78') : plainMat.color, roughness: .7 });
  const front = new Mesh(new BoxGeometry(w, h, board), [plainMat, plainMat, plainMat, plainMat, coverMat, insideMat]);
  front.position.x = w / 2; pivot.add(front);
  book.userData = { pivot, block, w, h, d };
  return book;
}

function makeDust(count, spread) {
  const g = new BufferGeometry(), pos = [];
  for (let i = 0; i < count; i++) pos.push((Math.random() - .5) * spread, (Math.random() - .5) * spread * .7, (Math.random() - .5) * spread * .6);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const dot = canvasTex(64, 64, (c, w, h) => { const r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,230,160,1)'); r.addColorStop(1, 'rgba(255,230,160,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); });
  return new Points(g, new PointsMaterial({ size: .07, map: dot, transparent: true, depthWrite: false, blending: AdditiveBlending, color: new Color(GOLD2) }));
}
function shadowDisc(size, opacity = .55) {
  const t = canvasTex(256, 256, (c, w, h) => { const r = c.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, `rgba(0,0,0,${opacity})`); r.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); });
  const m = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; return m;
}
function lights(scene) {
  scene.add(new AmbientLight(C('#8a93b8'), .55));
  const key = new DirectionalLight(C('#fff1d6'), 2.4); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new DirectionalLight(C('#e6c97f'), 1.2); rim.position.set(4, 2, -4); scene.add(rim);
  const glow = new PointLight(C('#c9a24a'), 6, 12); glow.position.set(2, -1, 3); scene.add(glow);
}
function makeRenderer(canvas) {
  const r = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmall() ? 1.5 : 2));
  r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = SRGBColorSpace;
  return r;
}
function fit(renderer, camera, el) {
  const w = el.clientWidth || 1, h = el.clientHeight || 1;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function whenVisible(el, cb) {
  let on = false;
  new IntersectionObserver((es) => es.forEach((e) => { on = e.isIntersecting; cb(on); }), { rootMargin: '100px' }).observe(el);
  return () => on;
}

/* ---------- 1. hero ---------- */
function hero() {
  const stage = document.querySelector('[data-v2-hero]'); if (!stage) return;
  const canvas = stage.querySelector('canvas');
  const renderer = makeRenderer(canvas), scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, .1, 100); camera.position.set(0, .2, 9.4);
  lights(scene);
  const main = makeBook({}); scene.add(main);
  const second = makeBook({ palette: 'gold', title: ['The', 'Launch', 'Edition.'], spine: 'ZEAL · IMPERIAL', w: 1.75, h: 2.45, d: .36 });
  second.position.set(1.85, .55, -2.2); second.rotation.set(.08, -.55, .05); scene.add(second);
  const dust = makeDust(isSmall() ? 90 : 180, 9); scene.add(dust);
  const shadow = shadowDisc(4.2, .6); shadow.position.set(.1, -1.95, 0); scene.add(shadow);
  const hero = stage.closest('.hero') || stage;
  let mx = 0, my = 0, tx = 0, ty = 0, open = 0;
  if (!calm) window.addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const visible = whenVisible(stage, (on) => { if (on) loop(); });
  const t0 = performance.now();
  function loop() {
    if (!visible()) return;
    const t = (performance.now() - t0) / 1000;
    mx += (tx - mx) * .06; my += (ty - my) * .06;
    const r = hero.getBoundingClientRect();
    const target = calm ? .05 : clamp01(-r.top / (r.height * (isSmall() ? .55 : .42)));
    open += (target - open) * .12;
    const o = ease(open);
    main.userData.pivot.rotation.y = -o * Math.PI * .92 - .06;
    main.rotation.set(.16 - my * .12 + Math.sin(t * .8) * .03, -.55 + o * .5 + mx * .35, .02);
    main.position.set(o * 1.05, Math.sin(t * 1.1) * .08, o * .6);
    second.position.y = .55 + Math.sin(t * .9 + 1) * .1; second.rotation.y = -.55 + mx * .2;
    dust.rotation.y = t * .03; dust.position.y = Math.sin(t * .3) * .2;
    camera.position.x = mx * .35; camera.position.y = .2 - my * .25; camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  const ro = new ResizeObserver(() => { fit(renderer, camera, stage); renderer.render(scene, camera); }); ro.observe(stage);
  fit(renderer, camera, stage); loop();
  stage.classList.add('is-3d');
}

/* ---------- 2. story: manuscript -> shelf ---------- */
function story() {
  const sec = document.querySelector('[data-v2-story]'); if (!sec) return;
  const pin = sec.querySelector('.v2-story-pin'), canvas = sec.querySelector('canvas');
  const steps = [...sec.querySelectorAll('.v2-step')], dots = [...sec.querySelectorAll('.v2-dot')];
  const renderer = makeRenderer(canvas), scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, .1, 100);
  lights(scene);
  const fill = new DirectionalLight(C('#ffffff'), 1.4); fill.position.set(1, 2, 8); scene.add(fill);
  const desk = shadowDisc(9, .5); desk.position.y = -.02; scene.add(desk);

  // loose manuscript pages
  const N = 14, pages = [];
  const plain = pageTex({}), marked = pageTex({ marks: true, sub: 'CHAPTER ONE', heading: 'The first\ndraft.' });
  for (let i = 0; i < N; i++) {
    const m = new Mesh(new PlaneGeometry(2.0, 2.78), new MeshStandardMaterial({ map: i === N - 1 ? marked : plain, side: DoubleSide, roughness: .9, transparent: true }));
    m.userData.from = { x: (Math.random() - .5) * 7, y: 1.5 + Math.random() * 2.5, z: (Math.random() - .5) * 4, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6 };
    m.userData.to = { x: (Math.random() - .5) * .06, y: .05 + i * .018, z: (Math.random() - .5) * .06, rz: (Math.random() - .5) * .08 };
    scene.add(m); pages.push(m);
  }
  // the finished book (lies on the desk, then stands)
  const book = makeBook({ d: .34 }); book.visible = false; scene.add(book);
  // the shelf with neighbours, our gap at x = 0.95
  const shelf = new Group(); shelf.position.set(0, 0, -.2); shelf.visible = false; scene.add(shelf);
  const plank = new Mesh(new BoxGeometry(9.5, .14, 1.1), new MeshStandardMaterial({ color: C('#7a5a2a'), roughness: .7 }));
  plank.position.y = -1.52; shelf.add(plank);
  const neighbours = [['crimson', 2.6, .42, 'MEMOIR'], ['gold', 2.35, .5, 'THE FOUNDER'], ['navy', 2.75, .38, 'POEMS'], ['crimson', 2.45, .46, 'COOKBOOK'],
    ['navy', 2.6, .55, 'A NOVEL'], ['gold', 2.2, .36, 'FOR KIDS'], ['navy', 2.5, .44, 'FIELD NOTES']];
  let x = -4.2, gapX = 0;
  neighbours.forEach(([pal, h, d, label], i) => {
    if (i === 4) { gapX = x + .26; x += .52; }              // leave the gap for our book
    const b = makeBook({ palette: pal, h, d, w: 1.7, spine: label, title: [label.split(' ')[0], '', ''], inside: false });
    b.rotation.y = Math.PI / 2; b.position.set(x + d / 2, -1.45 + h / 2, 0); shelf.add(b); x += d + .04;
  });

  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // camera keyframes tied to the moments of the story: [progress, position, lookAt]
  const KEYS = [
    [0, [0, 9.5, 7.8], [0, 0, 0]], [.18, [0, 7.6, 6.2], [0, 0, 0]],
    [.26, [0, 5.4, 4.6], [0, .4, 0]], [.38, [0, 5.4, 4.6], [0, .4, 0]],
    [.46, [.6, 5.2, 5.4], [0, 0, 0]], [.58, [.4, 4.6, 5.6], [0, 0, 0]],
    [.66, [0, 1.6, 7.4], [0, 1.4, 0]], [.8, [0, 1.6, 7.4], [0, 1.4, 0]],
    [.92, [-.4, 1.0, 9.6], [-1.3, -.1, 0]], [1, [-.4, 1.0, 9.6], [-1.3, -.1, 0]],
  ];
  function camAt(p) {
    let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
    const [p0, a0, l0] = KEYS[i], [p1, a1, l1] = KEYS[i + 1], t = ease(clamp01((p - p0) / (p1 - p0 || 1)));
    return [lerp3(a0, a1, t), lerp3(l0, l1, t)];
  }
  let P = 0, cur = 0;
  function progress() {
    const r = sec.getBoundingClientRect(), total = r.height - innerHeight;
    return clamp01(-r.top / total);
  }
  function setStep(i) {
    steps.forEach((s, k) => s.classList.toggle('on', k === i));
    dots.forEach((d, k) => d.classList.toggle('on', k <= i));
  }
  function render(p) {
    const st = Math.min(4, Math.floor(p * 5)); if (st !== cur || !render.once) { setStep(st); cur = st; render.once = true; }
    // camera
    const [pos, look] = camAt(p);
    camera.position.set(...pos); camera.lookAt(...look);
    // 1. pages fly into a stack
    const fly = seg(p, 0, .17), lift = seg(p, .24, .3) * (1 - seg(p, .34, .4)), squash = seg(p, .42, .5);
    pages.forEach((m, i) => {
      const f = m.userData.from, to = m.userData.to, k = ease(clamp01(fly * 1.4 - i * .03));
      m.position.set(f.x + (to.x - f.x) * k, f.y + (to.y - f.y) * k, f.z + (to.z - f.z) * k);
      m.rotation.set(-Math.PI / 2 + (f.rx) * (1 - k), f.ry * (1 - k), to.rz + f.rz * (1 - k));
      if (i === N - 1) {                                   // 2. the top page rises to the camera for the edit
        m.position.y += lift * 1.6; m.position.z += lift * 1.2; m.rotation.x = -Math.PI / 2 + lift * 1.05;
      }
      m.material.opacity = 1 - squash; m.visible = squash < 1;
    });
    // 3. the cover closes over the pages
    book.visible = p > .42;
    const close = seg(p, .46, .58), stand = seg(p, .6, .66), spin = seg(p, .7, .8);
    book.userData.pivot.rotation.y = -(1 - close) * Math.PI * .98;
    // 4. stands up and turns
    book.rotation.set(-Math.PI / 2 * (1 - stand), spin * Math.PI * 2, 0);
    book.position.set(stand * .8, .2 + stand * 1.3, 0);
    // 5. onto the shelf: turn spine-out and slide into the gap
    const toShelf = seg(p, .82, .96);
    shelf.visible = p > .8; shelf.position.y = -1 + seg(p, .8, .86) * 1;
    if (p > .8) {
      book.rotation.set(0, spin * Math.PI * 2 + toShelf * Math.PI / 2, 0);
      book.position.set(.8 + (gapX - .8) * toShelf, 1.5 - toShelf * 1.5, -.2 * toShelf);
    }
    desk.visible = p < .66; desk.material.opacity = 1 - seg(p, .6, .66);
    renderer.render(scene, camera);
  }
  const visible = whenVisible(pin, (on) => { if (on) loop(); });
  function loop() {
    if (!visible()) return;
    const target = progress();
    P += (target - P) * (calm ? 1 : .14);
    render(P);
    requestAnimationFrame(loop);
  }
  const ro = new ResizeObserver(() => { fit(renderer, camera, pin); render(P); }); ro.observe(pin);
  fit(renderer, camera, pin); render(0);
  sec.classList.add('is-3d');
}

/* ---------- 3. inner-page heroes (V3): the page's own title on a 3D book ---------- */
function pageHero() {
  const hero = document.querySelector('[data-v3-hero]'); if (!hero) return;
  const canvas = hero.querySelector('canvas.v3-canvas');
  const h1 = hero.querySelector('h1'), eb = hero.querySelector('.eyebrow');
  const onlyDust = !!hero.querySelector('.place, .cs-stage, .qcard, .form-card');   // photos, authors and forms keep the stage
  const renderer = makeRenderer(canvas), scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, .1, 100); camera.position.set(0, 0, 10);
  lights(scene);
  let book = null;
  if (!onlyDust) {
    const title = (h1 ? h1.textContent : 'Zeal Publishers').replace(/\s+/g, ' ').trim();
    const kicker = (eb ? eb.textContent.split('·')[0] : 'Zeal Publishers').trim();
    book = makeBook({ cover: wrapCoverTex(title.length > 70 ? title.slice(0, 68) + '…' : title, kicker), spine: title.slice(0, 26).toUpperCase() });
    scene.add(book);
  }
  const dust = makeDust(isSmall() ? 70 : 140, 12); scene.add(dust);
  let mx = 0, my = 0, tx = 0, ty = 0, open = 0;
  if (!calm) window.addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const visible = whenVisible(hero, (on) => { if (on) loop(); });
  const t0 = performance.now();
  function place() {                                   // keep the book in the right-hand third of the hero
    if (!book) return;
    const vw = 2 * Math.tan(MathUtils.degToRad(15)) * 10 * camera.aspect;
    const small = innerWidth < 900, form = !!hero.querySelector('.qcard, .form-card');
    book.visible = !small;                              // phones: the dust only, the text stays clear
    book.userData.baseX = form ? vw * .45 : vw * .27; book.userData.baseY = form ? .9 : 0;
    book.scale.setScalar(form ? .72 : 1);
  }
  function loop() {
    if (!visible()) return;
    const t = (performance.now() - t0) / 1000;
    mx += (tx - mx) * .06; my += (ty - my) * .06;
    const r = hero.getBoundingClientRect();
    open += ((calm ? .05 : clamp01(-r.top / (r.height * .5))) - open) * .12;
    if (book) {
      const o = ease(open);
      book.userData.pivot.rotation.y = -o * Math.PI * .9 - .08;
      book.rotation.set(.14 - my * .1 + Math.sin(t * .8) * .03, -.5 + o * .45 + mx * .3, .02);
      book.position.set(book.userData.baseX + o * .9, book.userData.baseY + Math.sin(t * 1.1) * .08, o * .4);
    }
    dust.rotation.y = t * .03; dust.position.y = Math.sin(t * .3) * .2;
    camera.position.x = mx * .3; camera.position.y = -my * .2; camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  const ro = new ResizeObserver(() => { fit(renderer, camera, hero); place(); renderer.render(scene, camera); }); ro.observe(hero);
  fit(renderer, camera, hero); place(); loop();
  hero.classList.add('is-3d');
}

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
}
function start() {
  if (!webglOK()) { document.documentElement.classList.add('no-webgl'); return; }
  hero(); story(); pageHero();
}
(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(start);
