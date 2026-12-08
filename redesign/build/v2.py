#!/usr/bin/env python3
"""Build V2 of the site under /v2/: the same pages with WebGL 3D and scroll-driven motion.

Run after build.py and extras.py:
    python3 build/v2.py

For every generated page it writes v2/<path>/index.html with:
  * internal page links pointing inside /v2 (assets, forms and APIs untouched)
  * GSAP + ScrollTrigger + Lenis and assets/v2/v2.js (3D scroll motion on every page)
  * a V1 / V2 switch, and robots noindex (V2 is a preview of the same content)
The homepage also gets the WebGL hero (assets/v2/home3d.js) and the
"manuscript to shelf" scroll story in place of the static process section.
"""
import glob, hashlib, os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "v2")

def ver(path):
    return path + "?v=" + hashlib.md5(open(os.path.join(ROOT, path.lstrip("/")), "rb").read()).hexdigest()[:10]

NOT_PAGES = r"(?:assets|static|media|v2|v3|inbound|t/|chat/|tools/|api/|vapi/|community/(?:join|signin)|sitemap|robots|llms|favicon|site\.webmanifest)"
LINK = re.compile(r'href="/(?!' + NOT_PAGES + r')([^"]*)"')

STORY = """
<section class="v2-story" data-v2-story aria-labelledby="v2s-h">
  <div class="v2-story-pin">
    <canvas aria-hidden="true"></canvas>
    <div class="v2-story-head"><div class="wrap"><span class="eyebrow">How a book is made</span><h2 id="v2s-h">From manuscript <em>to shelf.</em></h2></div></div>
    <div class="v2-steps"><div class="wrap" style="position:relative">
      <div class="v2-step"><span class="n">I &middot; The manuscript</span><h3>Start with a conversation</h3><p>Your notes, interviews or draft become a manuscript. We write it with you, or start from the pages you already have.</p><span class="dur">15-minute call to start</span></div>
      <div class="v2-step"><span class="n">II &middot; The edit</span><h3>Edit until it reads clean</h3><p>Structure first, then the sentences, then a final proofread. Unlimited revisions.</p><span class="dur">About 2&ndash;4 weeks</span></div>
      <div class="v2-step"><span class="n">III &middot; The cover</span><h3>Design the cover &amp; pages</h3><p>A category-right cover plus interior formatting for print and ebook.</p><span class="dur">Concepts in 1&ndash;2 weeks</span></div>
      <div class="v2-step"><span class="n">IV &middot; The book</span><h3>Publish under your name</h3><p>ISBN, barcode, and release to Amazon KDP, Barnes &amp; Noble and more. The rights stay 100% yours.</p><span class="dur">8&ndash;12 weeks in total</span></div>
      <div class="v2-step"><span class="n">V &middot; The shelf</span><h3>Put it in front of readers</h3><p>Keywords, categories, early readers, an author website and a launch plan.</p><span class="dur">4&ndash;8 week launch</span></div>
    </div></div>
    <div class="v2-dots" aria-hidden="true"><span class="v2-dot"></span><span class="v2-dot"></span><span class="v2-dot"></span><span class="v2-dot"></span><span class="v2-dot"></span></div>
    <div class="v2-scrollcue" aria-hidden="true">Keep scrolling</div>
  </div>
</section>
"""

def v1_pages():
    for f in sorted(glob.glob(os.path.join(ROOT, "**", "index.html"), recursive=True)):
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        if rel.startswith(("build/", "static/", "media/", "v2/", "v3/")):
            continue
        yield rel, f

LABELS = {"v2": "V2", "v3": "V3"}

def switch(v, path):
    base = path.rstrip("/")
    links = []
    for name, pre in (("V1", ""), ("V2", "/v2"), ("V3", "/v3")):
        href = (pre + base) or "/"
        if pre == "/" + v:
            links.append(f'<span aria-current="true">{LABELS[v]}</span>')
        else:
            links.append(f'<a href="{href}">{name}</a>')
    return '<nav class="v2-switch" aria-label="Design version">' + "".join(links) + "</nav>"

def transform(rel, html, v="v2"):
    path = "/" + rel[:-len("index.html")]
    html = LINK.sub(lambda m: f'href="/{v}/{m.group(1)}"', html)
    html = html.replace('<span class="open-tip">Hover to open</span>', '<span class="open-tip">Scroll to open</span>')
    html = html.replace(f'href="/{v}/"', f'href="/{v}"').replace(f'href="/{v}/?', f'href="/{v}?').replace(f'href="/{v}/#', f'href="/{v}#')
    html = html.replace('<meta name="theme-color"', '<meta name="robots" content="noindex, follow">\n<meta name="theme-color"', 1)
    head = f'<link rel="stylesheet" href="{ver("/assets/v2/v2.css")}">\n'
    if v == "v3":
        html = html.replace('<html lang="en"', '<html lang="en" data-theme="v3"', 1)
        html = html.replace('content="#0d1322"', 'content="#0b3d2c"')
        head += ('<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,400;1,600&display=swap" rel="stylesheet">\n'
                 f'<link rel="stylesheet" href="{ver("/assets/v3/v3.css")}">\n')
    html = html.replace("</head>", head + "</head>", 1)
    tail = (f'{switch(v, path)}\n<script src="{ver("/assets/v2/vendor/gsap.min.js")}" defer></script>\n'
            f'<script src="{ver("/assets/v2/vendor/ScrollTrigger.min.js")}" defer></script>\n'
            f'<script src="{ver("/assets/v2/vendor/lenis.min.js")}" defer></script>\n'
            f'<script src="{ver("/assets/v2/v2.js")}" defer></script>\n')
    three = rel == "index.html"
    if rel == "index.html":
        # WebGL hero: a canvas inside the stage; the CSS books stay as the no-WebGL fallback
        html = html.replace('<div class="stage reveal" aria-hidden="true">',
                            '<div class="stage reveal" aria-hidden="true" data-v2-hero><canvas class="v2-canvas"></canvas>', 1)
        # the scroll story replaces the static process section
        html = re.sub(r'<section class="process dark" id="process".*?</section>', STORY, html, count=1, flags=re.S)
    elif v == "v3" and '<section class="page-hero dark"' in html:
        # V3: every inner page hero gets its own WebGL scene (the page title on a 3D book)
        html = html.replace('<section class="page-hero dark"', '<section class="page-hero dark" data-v3-hero', 1)
        html = re.sub(r'(<section class="page-hero dark" data-v3-hero[^>]*>)', r'\1<canvas class="v3-canvas" aria-hidden="true"></canvas>', html, count=1)
        three = True
    if three:
        html = html.replace('<link rel="stylesheet" href="/assets/zeal.css', '<link rel="modulepreload" href="' + ver("/assets/v2/home3d.js") + '">\n<link rel="stylesheet" href="/assets/zeal.css', 1)
        tail += f'<script type="module" src="{ver("/assets/v2/home3d.js")}"></script>\n'
    return html.replace("</body>", tail + "</body>", 1)

def build(v):
    out_dir = os.path.join(ROOT, v)
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    n = 0
    for rel, f in v1_pages():
        out = os.path.join(out_dir, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(transform(rel, open(f, encoding="utf-8").read(), v))
        n += 1
    print(f"{v} pages: {n}")

def main():
    for v in (sys.argv[1:] or ["v2", "v3"]):
        build(v)

if __name__ == "__main__":
    main()
