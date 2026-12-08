#!/usr/bin/env python3
"""Zeal Publishers redesign: static site generator.

Reads the snapshot of every live page (build/source/*.html, crawled from the
sitemaps) and re-renders it in the new design:

  * content pages (services, guides, about...)  -> generic transformer
  * blog posts + local (state) guides            -> article layout with TOC
  * hubs (services, tools, blog), contact, call-me, packages -> custom templates
  * interactive tools and games                  -> original widget markup and
    scripts kept as-is inside the new shell; old design tokens are remapped
    to the new palette by assets/legacy-theme.css

Every page keeps its title, meta description, canonical URL, Open Graph tags
and JSON-LD, and every lead form keeps the live contract (POST /inbound with
the same field names), so the output can replace the current templates.

Usage:  python3 build/build.py            (writes into the redesign/ folder)
"""
import html, json, math, os, re, sys
from datetime import date
from bs4 import BeautifulSoup, NavigableString, Comment, Tag
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from popups import popup_book, place_photos

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "build", "source")
TPL = os.path.join(ROOT, "build", "templates")
SITE = "https://www.zealpublishers.com"

def tpl(name):
    return open(os.path.join(TPL, name), encoding="utf-8").read()

HEADER, FOOTER, SPRITE = tpl("header.html"), tpl("footer.html"), tpl("sprite.html")
HOME_MAIN, HOME_LD = tpl("home_main.html"), tpl("home_ld.html")
CRAWL = {re.sub(r"^https://www\.zealpublishers\.com", "", x["url"]) or "/": x
         for x in json.load(open(os.path.join(SRC, "crawl.json")))}

def section_by_id(main, sid):
    m = re.search(r'(<section[^>]*\bid="%s"[^>]*>.*?</section>)' % sid, main, re.S)
    return m.group(1) if m else ""

GOOGLE_REVIEWS = section_by_id(HOME_MAIN, "reviews")

def trustpilot_section():
    """Trustpilot reviews, from build/templates/trustpilot.json (hidden while it has no reviews)."""
    d = json.load(open(os.path.join(TPL, "trustpilot.json"), encoding="utf-8"))
    revs = [r for r in d.get("reviews", []) if r.get("text")]
    if not revs:
        return ""
    e = html.escape
    def stars(n):
        n = max(0, min(5, round(float(n or 5))))
        return '<span class="tp-stars" role="img" aria-label="%d out of 5 stars">%s</span>' % (
            n, "".join('<i class="%s">★</i>' % ("on" if i < n else "") for i in range(5)))
    score = d.get("trustscore")
    count = d.get("review_count")
    card = f"""<div class="rating-card tp-card reveal">
        {('<span class="score">' + e(str(score)) + '</span>') if score else ''}
        <div>{stars(score or 5)}<strong>Trustpilot{(" · " + e(str(count)) + " reviews") if count else ""}</strong><br>
        <a href="{e(d.get("profile_url", ""))}" target="_blank" rel="noopener">See all reviews on Trustpilot</a></div>
      </div>"""
    items = []
    for i, r in enumerate(revs):
        who = e(r.get("name", "Trustpilot reviewer"))
        meta = " · ".join(x for x in [e(r.get("country", "")), e(r.get("date", ""))] if x)
        ttl = f'<b class="tp-title">{e(r["title"])}</b>' if r.get("title") else ""
        items.append(f"""<figure class="rv tp-rv{' hl' if i == 0 else ''} reveal">
        {stars(r.get("stars", 5))}
        <blockquote>{ttl}<p>{e(r["text"])}</p></blockquote>
        <figcaption class="who"><span class="av">{who[:1].upper()}</span><span><b>{who}</b><span>{meta + " · " if meta else ""}Trustpilot review</span></span></figcaption>
      </figure>""")
    return f"""<section class="reviews tp-reviews" id="trustpilot" aria-labelledby="tp-h">
  <div class="wrap">
    <div class="rv-head">
      <div class="sec-head reveal" style="margin:0">
        <span class="eyebrow">Verified on Trustpilot</span>
        <h2 id="tp-h">What authors say <em>on Trustpilot.</em></h2>
        <p class="lead">Independent reviews, word for word as authors posted them.</p>
      </div>
      {card}
    </div>
    <div class="rv-grid">{"".join(items)}</div>
  </div>
</section>"""

TRUSTPILOT = trustpilot_section()
REVIEWS = GOOGLE_REVIEWS + TRUSTPILOT
HOME_MAIN = HOME_MAIN.replace(GOOGLE_REVIEWS, REVIEWS, 1) if GOOGLE_REVIEWS else HOME_MAIN
PACKAGES = section_by_id(HOME_MAIN, "packages")
CTA = section_by_id(HOME_MAIN, "contact")
PROCESS = section_by_id(HOME_MAIN, "process")

LEGACY = {  # interactive tools: keep original widget + scripts
    "/ghostwriting-services", "/ghostwriter-for-founders-ceos", "/ghostwriter-cost-calculator",
    "/authority-score", "/ai-book-check", "/audiobook-cost-calculator", "/book-royalty-calculator",
    "/book-cover-size-calculator", "/draft-to-shelf", "/red-pen", "/first-line",
    "/write-first-chapter", "/manuscript-health-check", "/book-title-generator",
    "/publishing-cost-estimator", "/free-manuscript-review",
}
KEEP_FORMS = {"/community"}  # pages whose own (non-/inbound) forms are kept, restyled

esc = html.escape

import hashlib
def asset(path):
    """URL with a content hash, so browsers fetch the new file whenever it changes."""
    h = hashlib.md5(open(os.path.join(ROOT, path.lstrip("/")), "rb").read()).hexdigest()[:10]
    return f"{path}?v={h}"

def ico(name, cls=""):
    return f'<svg{(" class=%s" % cls) if cls else ""}><use href="#i-{name}"/></svg>'

def slugify(t):
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60] or "s"

def fix_href(h):
    if not h:
        return h
    h = h.replace(SITE, "") or "/"
    if h == "#start":
        return "#contact"
    return h

def short_title(path):
    c = CRAWL.get(path, {})
    t = (c.get("title") or "").split("|")[0]
    t = re.split(r"\s+[-–:]\s+|:\s", t)[0].strip()
    return t

def page_desc(path):
    return CRAWL.get(path, {}).get("desc") or ""

# ---------------------------------------------------------------- head / shell
def head(soup, path, legacy=False, own_ld=None):
    h = soup.head
    title = soup.title.string.strip() if soup.title and soup.title.string else "Zeal Publishers"
    keep = []
    for m in h.find_all("meta"):
        if m.get("charset") or m.get("name") in ("viewport", "theme-color"):
            continue
        keep.append(str(m))
    for l in h.find_all("link"):
        if l.get("rel") and l["rel"][0] in ("canonical", "alternate", "manifest"):
            keep.append(str(l))
    css = ["<style>@layer zbase, zlegacy;</style>"]
    if legacy:
        # original tool CSS goes in a low-priority cascade layer, so the new shell always wins
        imps = "".join('@import url("%s") layer(zlegacy);' % l["href"] for l in h.find_all("link", rel="stylesheet") if "/static/" in (l.get("href") or ""))
        inline = "".join(s.string or "" for s in h.find_all("style"))
        css.append(f"<style>{imps}</style>")
        if inline:
            css.append(f"<style>@layer zlegacy{{{inline}}}</style>")
    css.append(f'<link rel="stylesheet" href="{asset("/assets/legacy-theme.css")}">')
    ld = own_ld if own_ld is not None else "\n".join(str(s) for s in soup.find_all("script", type="application/ld+json"))
    return f"""<!DOCTYPE html>
<html lang="en"{' class="js"' if legacy else ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)}</title>
{chr(10).join(keep)}
<meta name="theme-color" content="#0d1322">
<link rel="icon" href="/static/brand/favicon.ico" sizes="48x48">
<link rel="icon" href="/static/brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/static/brand/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,400;1,9..144,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
{chr(10).join(css)}
<link rel="stylesheet" href="{asset("/assets/zeal.css")}">
{ld}
<script async src="https://www.googletagmanager.com/gtag/js?id=GT-PL9TRDJB"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag("js",new Date());gtag("config","GT-PL9TRDJB");</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
{SPRITE}"""

DOCK = """<div class="zc-dock" data-chat-dock>
  <button class="zc-vlaunch" type="button" data-chat-open data-chat-voice aria-haspopup="dialog" title="Talk to our assistant"><span class="zc-vlaunch__mark">%s</span><span class="zc-vlaunch__t">Talk to our assistant</span></button>
  <button class="zc-launch" type="button" data-chat-open aria-haspopup="dialog" aria-label="Chat with Zeal's assistant"><span class="zc-launch__mark">%s</span><span class="zc-launch__txt"><span class="zc-launch__t" data-chat-label>Ask Zeal's assistant</span><span class="zc-launch__s" data-chat-sub>Questions about your book</span></span></button>
</div>""" % (ico("mic"), ico("quill"))

COMMON_SRC = ("/static/zeal-capture.js", "/static/zeal/callnow-strip.js", "/static/zeal/gtag-events.js")

def chat_scripts(soup):
    return "\n".join(str(s) for s in soup.find_all("script")
                     if not s.get("src") and "data-chat" in (s.string or ""))

def foot(soup, legacy=False):
    out = [FOOTER, DOCK, f'<script src="{asset("/assets/zeal.js")}" defer></script>']
    out.append('<nav class="vswitch" aria-label="Design version"><span aria-current="true">V1</span><a href="/v2">V2</a><a href="/v3">V3</a></nav>')
    out += ['<script src="%s" defer></script>' % s for s in COMMON_SRC]
    if legacy:
        # original page scripts, in order (tool data + engines + chat loaders)
        for s in soup.find_all("script"):
            src = (s.get("src") or "").split("?")[0]
            if s.get("type") == "application/ld+json" or "googletagmanager" in src or src in COMMON_SRC:
                continue
            txt = s.string or ""
            if not src and ('gtag("config"' in txt or "no-js" in txt):
                continue
            out.append(str(s))
    else:
        out.append(chat_scripts(soup))
    out.append("</body>\n</html>\n")
    return "\n".join(out)

# ---------------------------------------------------------------- transformer
BLOCK = {"p", "ul", "ol", "table", "dl", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6",
         "figure", "details", "div", "section", "article", "header", "footer", "nav", "aside", "hr", "img"}
KEEP = {"p", "ul", "ol", "li", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "dl", "dt", "dd",
        "strong", "b", "em", "i", "a", "code", "cite", "time", "small", "sup", "sub", "br", "hr", "figure",
        "figcaption", "img", "abbr", "mark", "s", "del", "ins", "q", "blockquote", "details", "summary", "u"}
ATTRS = {"href", "src", "alt", "width", "height", "colspan", "rowspan", "scope", "open", "datetime", "title"}
DROP = {"script", "style", "noscript", "svg", "button", "input", "select", "textarea", "label", "canvas",
        "iframe", "template", "source", "video", "audio", "meta", "link", "progress", "output"}

def classes(t):
    return " ".join(t.get("class", [])) if isinstance(t, Tag) else ""

def is_eyebrow(t):
    return t.name in ("p", "span", "div") and re.search(r"eyebrow|kicker|__k\b", classes(t)) and len(t.get_text(strip=True)) < 120

def has_block(t):
    return any(isinstance(c, Tag) and (c.name in BLOCK) for c in t.descendants)

def title_el(child):
    for t in child.find_all(["h2", "h3", "h4", "h5", "dt", "b", "strong"]):
        txt = t.get_text(" ", strip=True)
        if 1 < len(txt) < 110:
            return t
    return None

def grid_kind(t, cards_on):
    """Detect a designed grid of cards (children with a title + text)."""
    if not cards_on or t.name not in ("ul", "ol", "div", "dl") or not t.get("class"):
        return None
    kids = [c for c in t.children if isinstance(c, Tag) and c.name not in DROP]
    if t.name == "dl":
        return "dl" if len(t.find_all("dt", recursive=False)) >= 2 else None
    if len(kids) < 2 or re.search(r"container|__head|z-head|__copy|__in\b|wrap|layout|__grid\b.*__copy", classes(t)):
        return None
    sig = {(c.name, (c.get("class") or [""])[0]) for c in kids}
    if len(sig) > 1:
        return None
    ok = 0
    for c in kids:
        te = title_el(c)
        if te is not None and len(c.get_text(" ", strip=True)) > len(te.get_text(" ", strip=True)) + 12:
            ok += 1
    return "cards" if ok >= max(2, math.ceil(len(kids) * 0.75)) else None

def attrs_str(t):
    a = []
    for k, v in t.attrs.items():
        if k in ATTRS:
            if isinstance(v, list):
                v = " ".join(v)
            if k == "href":
                v = fix_href(v)
            a.append(f' {k}="{esc(str(v))}"' if v != "" else f" {k}")
    if t.name == "img":
        a.append(' loading="lazy" decoding="async"')
    return "".join(a)

def stage_obj(kind):
    """Decorative 3D object for a process stage (pure CSS)."""
    sheets = lambda n, cls="": "".join(f'<i class="sh {cls}" style="--i:{i}"></i>' for i in range(n))
    inner = {
        "paper": sheets(6),
        "edit": sheets(3) + '<i class="sh marked" style="--i:3"></i>',
        "cover": sheets(5) + '<i class="sh coverlid" style="--i:5"></i>',
        "book": '<div class="bk3d bk-ink" style="--w:66px;--h:94px;--d:18px"><div class="bk-face bk-front"></div><div class="bk-face bk-back"></div><div class="bk-face bk-spine"></div><div class="bk-face bk-edge"></div><div class="bk-face bk-top"></div><div class="bk-face bk-bottom"></div></div>',
        "shelf": "".join(f'<div class="bk3d {c}" style="--w:38px;--h:{h}px;--d:14px"><div class="bk-face bk-front"></div><div class="bk-face bk-back"></div><div class="bk-face bk-spine"></div><div class="bk-face bk-edge"></div><div class="bk-face bk-top"></div><div class="bk-face bk-bottom"></div></div>' for c, h in (("bk-crimson", 74), ("bk-ink", 86), ("bk-gold", 80))),
    }[kind]
    flat = kind in ("paper", "edit", "cover")
    return f'<div class="st-obj st-{kind}" aria-hidden="true"><div class="st-scene{" iso" if flat else ""}">{inner}</div></div>'

class R:
    """Renders cleaned HTML from a source subtree."""
    def __init__(self, cards=True, keep_forms=False, ids=None):
        self.cards, self.keep_forms = cards, keep_forms
        self.ids = ids if ids is not None else []  # collected h2 (id, text) for TOC

    def kids(self, t):
        return "".join(self.node(c) for c in t.children)

    def node(self, t):
        if isinstance(t, Comment):
            return ""
        if isinstance(t, NavigableString):
            return esc(str(t))
        n = t.name
        if t.get("aria-hidden") == "true" or re.search(r"\bz?-?sr-only\b|visually-hidden", classes(t)):
            return ""
        if n == "form":
            return self.form(t) if self.keep_forms and fix_href(t.get("action")) != "/inbound" else ""
        if n in DROP:
            return ""
        if is_eyebrow(t):
            return f'<span class="eyebrow">{esc(t.get_text(" ", strip=True))}</span>'
        if n == "h1":
            n = "h2"
        if n in ("h2", "h3", "h4", "h5", "h6"):
            tag = {"h5": "h4", "h6": "h4"}.get(n, n)
            inner = self.kids(t).strip()
            if not inner:
                return ""
            idattr = ""
            if tag == "h2":
                hid = t.get("id") or slugify(t.get_text(" ", strip=True))
                self.ids.append((hid, t.get_text(" ", strip=True)))
                idattr = f' id="{esc(hid)}"'
            return f"<{tag}{idattr}>{inner}</{tag}>"
        if n == "a" and re.search(r"\b(z-)?btn\b", classes(t)):
            ghost = "ghost" in classes(t)
            return f'<a class="btn {"btn-line" if ghost else "btn-ink"}" href="{esc(fix_href(t.get("href", "#")))}">{esc(t.get_text(" ", strip=True))}</a>'
        if n == "table":
            return f'<div class="table-wrap"><table>{self.kids(t)}</table></div>'
        if n == "picture":
            img = t.find("img")
            return self.node(img) if img else ""
        g = grid_kind(t, self.cards)
        if g:
            return self.grid(t, g)
        if n in KEEP:
            inner = self.kids(t)
            if n in ("p", "li", "dd", "dt", "figcaption", "summary") and not inner.strip():
                return ""
            if n in ("br", "hr", "img"):
                return f"<{n}{attrs_str(t)}>"
            return f"<{n}{attrs_str(t)}>{inner}</{n}>"
        # containers: unwrap
        inner = self.kids(t)
        if not inner.strip():
            return ""
        if n in ("div", "span", "section") and not has_block(t) and t.get_text(strip=True):
            if t.find("a", class_=re.compile(r"btn")):
                return f'<p class="btn-row">{inner}</p>'
            return f"<p>{inner}</p>" if n == "div" else inner
        return inner

    def grid(self, t, kind):
        out = []
        if kind == "dl":
            for dt in t.find_all("dt", recursive=False):
                dd = dt.find_next_sibling("dd")
                out.append(f'<li class="card"><h3>{self.kids(dt)}</h3>{("<p>" + self.kids(dd) + "</p>") if dd else ""}</li>')
            return f'<ul class="cards">{"".join(out)}</ul>'
        for c in t.children:
            if not isinstance(c, Tag) or c.name in DROP:
                continue
            te = title_el(c)
            link = c if c.name == "a" else (c.find("a") if c.find("a") and len(c.find_all("a")) == 1 and len(c.find("a").get_text(strip=True)) >= len(c.get_text(strip=True)) - 3 else None)
            ttl = self.kids(te).strip() if te is not None else ""
            if te is not None:
                te.extract()
            body = self.kids(c).strip()
            if body and not re.match(r"\s*<(p|ul|ol|div|table|dl|blockquote|figure)", body):
                body = f"<p>{body}</p>"
            cover = f'<a class="cover" href="{esc(fix_href(link.get("href")))}" aria-label="{esc(re.sub("<[^>]+>", "", ttl))}"></a>' if link is not None and link.get("href") else ""
            if link is not None:
                body = re.sub(r"</?a\b[^>]*>", "", body)
            out.append(f'<li class="card">{"<h3>" + ttl + "</h3>" if ttl else ""}{body}{cover}</li>')
        num = " numbered" if t.name == "ol" else ""
        if num and len(out) in (4, 5):
            # a small 3D object per stage: the book's journey from pages to shelf
            kinds = ["paper", "cover", "book", "shelf"] if len(out) == 4 else ["paper", "edit", "cover", "book", "shelf"]
            out = [o.replace('<li class="card">', f'<li class="card">{stage_obj(k)}', 1) for o, k in zip(out, kinds)]
            num += f" n{len(out)}"
        return f'<ul class="cards{num}">{"".join(out)}</ul>'

    def form(self, f):
        parts = []
        for el in f.find_all(["label", "input", "select", "textarea", "button"]):
            if el.find_parent(["label", "button", "select"]) is not None and el.name != "select":
                if el.find_parent("label") is not None and el.name in ("input", "select", "textarea"):
                    continue
            a = {k: v for k, v in el.attrs.items() if k in ("name", "type", "required", "placeholder", "autocomplete", "value", "id", "for", "tabindex", "aria-label")}
            at = "".join(f' {k}="{esc(" ".join(v) if isinstance(v, list) else str(v))}"' for k, v in a.items())
            if el.name == "label":
                ctrl = el.find(["input", "select", "textarea"])
                txt = esc(el.get_text(" ", strip=True))
                if ctrl is not None:
                    ca = "".join(f' {k}="{esc(" ".join(v) if isinstance(v, list) else str(v))}"' for k, v in ctrl.attrs.items() if k in ("name", "type", "required", "placeholder", "autocomplete", "value", "id", "tabindex"))
                    hp = ctrl.get("name") == "website"
                    inner = f'<input class="inp"{ca}>' if ctrl.name == "input" else f'<{ctrl.name} class="inp"{ca}>{"".join(str(o) for o in ctrl.find_all("option"))}</{ctrl.name}>'
                    parts.append(f'<div class="hp" aria-hidden="true">{inner}</div>' if hp else f'<label class="fl">{txt}{inner}</label>')
                else:
                    parts.append(f'<label class="fl"{at}>{txt}</label>')
            elif el.name == "input":
                if el.get("type") == "hidden":
                    parts.append(f"<input{at}>")
                elif el.get("name") == "website":
                    parts.append(f'<div class="hp" aria-hidden="true"><input{at}></div>')
                else:
                    parts.append(f'<input class="inp"{at}>')
            elif el.name == "select":
                parts.append(f'<select class="inp"{at}>{"".join(str(o) for o in el.find_all("option"))}</select>')
            elif el.name == "textarea":
                parts.append(f'<textarea class="inp"{at}></textarea>')
            elif el.name == "button":
                parts.append(f'<button class="btn btn-ink"{at}>{esc(el.get_text(" ", strip=True))}</button>')
        return f'<form class="form-card kept-form" action="{esc(f.get("action", ""))}" method="{esc(f.get("method", "post"))}" style="display:grid;gap:12px;max-width:560px">{"".join(parts)}</form>'

# ---------------------------------------------------------------- components
def crumbs_html(items):
    out = []
    for i, (t, h) in enumerate(items):
        if i:
            out.append('<span class="sep">/</span>')
        out.append(f'<a href="{esc(h)}">{esc(t)}</a>' if h else f'<span aria-current="page">{esc(t)}</span>')
    return f'<nav class="crumbs" aria-label="Breadcrumb">{"".join(out)}</nav>'

def get_crumbs(scope, fallback):
    nav = scope.select_one(".s-crumbs, .crumb, .rd-crumb, nav[aria-label=Breadcrumb]") if scope else None
    if not nav:
        return fallback
    items = []
    lis = nav.find_all("li")
    if lis:
        for li in lis:
            a = li.find("a")
            items.append((li.get_text(" ", strip=True), fix_href(a["href"]) if a else None))
    else:
        for c in nav.children:
            if isinstance(c, Tag) and c.name == "a":
                items.append((c.get_text(strip=True), fix_href(c["href"])))
        last = nav.get_text(" ", strip=True).split("›")[-1].strip()
        items.append((last, None))
    return items or fallback

def inline_html(t):
    """Inner HTML of a heading, keeping only <em>/<i>/<br>."""
    s = "".join(str(c) for c in t.children)
    s = re.sub(r"(?<=[^\s>])(<(?:span|em|i)\b)", r" \1", s)  # keep a space between title parts
    s = re.sub(r"<(/?)(?:em|i)\b[^>]*>", r"<\1em>", s)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<(?!/?em>)[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()

def quick_quote(path, hidden):
    hid = "".join(f'<input type="hidden" name="{esc(k)}" value="{esc(v)}">' for k, v in hidden.items() if k not in ("form_type", "page"))
    page = path.strip("/") or "home"
    return f"""<div class="qcard reveal">
  <h2>Get a free quote</h2>
  <p class="sub">A publishing consultant replies within 24 hours.</p>
  <form action="/inbound" method="post">
    <input type="hidden" name="form_type" value="{esc(hidden.get('form_type', 'hero_quote'))}">
    <input type="hidden" name="page" value="{esc(page)}">{hid}
    <div class="hp" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></div>
    <label class="fl">Your name<input class="inp" name="name" autocomplete="name" required></label>
    <label class="fl">Phone number<span class="phone"><select class="inp" name="phone_cc" aria-label="Country code"><option value="+1">US +1</option><option value="+1">CA +1</option><option value="+44">UK +44</option><option value="+61">AU +61</option><option value="+92">PK +92</option><option value="+91">IN +91</option><option value="+971">AE +971</option></select><input class="inp" name="phone" type="tel" autocomplete="tel-national" required></span></label>
    <label class="fl"><span>Email <em>(optional)</em></span><input class="inp" name="email" type="email" autocomplete="email"></label>
    <button class="btn btn-gold" type="submit">Get my free quote {ico('arrow')}</button>
    <p class="fine">{ico('shield')}No spam. You keep 100% of your rights.</p>
  </form>
</div>"""

TRUST = f"""<ul class="trust-row"><li>{ico('check')}<b>100%</b>&nbsp;rights yours</li><li>{ico('check')}Unlimited revisions</li><li>{ico('check')}ISBN &amp; barcode included</li><li>{ico('check')}<b>5.0</b>&nbsp;on Google</li></ul>"""

def hero_book(h1_html, kicker, path, cls="hero-book", w=220, h=316, d=42):
    """A 3D book whose cover carries the page title (decorative)."""
    head = h1_html.split("<em>")[0]
    src_title = head if len(re.sub(r"<[^>]+>", "", head).strip()) >= 8 else h1_html
    plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", src_title))
    plain = html.unescape(plain).strip()
    words, t = plain.split(), ""
    for word in words:
        if len(t) + len(word) > 46:
            t += "…"; break
        t += (" " if t else "") + word
    variant = ["bk-ink", "bk-crimson", "bk-gold"][sum(map(ord, path)) % 3]
    size = (15 if len(t) < 28 else (12 if len(t) < 40 else 10.5)) * w / 220
    k = esc((kicker or "Zeal Publishers").split("·")[0].strip())
    front = f'<div class="bk-k">{k}</div><div class="bk-t" style="font-size:{size * 2.2:.0f}px">{esc(t)}</div><div class="bk-a"><span>Zeal Publishers</span><svg><use href="#i-quill"/></svg></div>'
    shell = f'<div class="bk-face bk-back"></div><div class="bk-face bk-spine"><span>{esc(t[:30].upper())}</span></div><div class="bk-face bk-edge"></div><div class="bk-face bk-top"></div><div class="bk-face bk-bottom"></div>'
    if cls != "hero-book":
        return f"""<div class="{cls}" aria-hidden="true"><div class="bk-bob"><div class="bk3d {variant}" style="--w:{w}px;--h:{h}px;--d:{d}px">
      <div class="bk-face bk-front">{front}</div>{shell}
    </div></div></div>"""
    # hero books open on hover: cover, a title-page leaf, then a page with the call to action
    return f"""<div class="{cls}" role="img" aria-label="Book: {esc(t)}"><div class="bk-bob"><div class="bk3d {variant} bk-open" style="--w:{w}px;--h:{h}px;--d:{d}px">
      {shell}
      <div class="bk-face bk-page bk-page1"><span class="pg-k">Free &middot; 15 minutes</span><span class="pg-t">Talk it through with a <i>publisher.</i></span><span class="pg-l"></span><span class="pg-l s"></span><span class="pg-l"></span><span class="pg-l s2"></span><span class="pg-cta">+1 (609) 493-4557</span><span class="pg-n">1</span></div>
      <div class="bk-leaf"><div class="bk-page leaf-front"><span class="pg-k">{k}</span><span class="pg-t big" style="font-size:{size * 1.9:.0f}px">{esc(t)}</span><span class="pg-rule"></span><span class="pg-imp">Zeal Publishers</span></div><div class="bk-page leaf-back"><span class="pg-k">Notes</span><span class="pg-l"></span><span class="pg-l s"></span><span class="pg-l"></span><span class="pg-l"></span><span class="pg-l s2"></span></div></div>
      <div class="bk-cover"><div class="bk-front">{front}</div><div class="bk-inside"><svg><use href="#i-quill"/></svg><span>Zeal Publishers</span></div></div>
    </div></div><span class="open-tip">Hover to open</span></div>"""

def with_book(card, title, kicker, path):
    """Puts a 3D book behind a form card, peeking out at the top right."""
    return f'<div class="qwrap">{hero_book(title, kicker, path, "q-book", 190, 274, 38)}{card}</div>'

def page_hero(crumbs, eyebrow, h1, lede="", extra="", right="", ctas=True, path="/"):
    src = (path.strip("/") or "home").replace("/", "-")
    if isinstance(ctas, str):
        cta = ctas
    else:
        cta = f"""<div class="hero-ctas"><a class="btn btn-gold" href="/contact?src={esc(src)}">Book a free 15-minute call {ico('arrow')}</a><a class="btn btn-ghost" href="tel:+16094934557">{ico('phone')} +1 (609) 493-4557</a></div>""" if ctas else ""
    if not right:
        right = hero_book(h1, eyebrow, path)
    elif 'class="qcard' in right:
        right = with_book(right, h1, eyebrow, path)
    grid = "ph-grid" + (" has-book" if 'class="hero-book"' in right else "")
    return f"""<section class="page-hero dark">
  <div class="wrap">
    {crumbs_html(crumbs)}
    <div class="{grid}">
      <div>
        {f'<span class="eyebrow">{esc(eyebrow)}</span>' if eyebrow else ''}
        <h1>{h1}</h1>
        {f'<p class="lead">{lede}</p>' if lede else ''}
        {extra}
        {cta}
      </div>
      {right}
    </div>
  </div>
</section>"""

def faq_items(scope, r):
    items = []
    for d in scope.find_all("details"):
        sm = d.find("summary")
        if not sm:
            continue
        q = sm.get_text(" ", strip=True)
        sm.extract()
        a = r.kids(d).strip()
        if a and not a.startswith("<"):
            a = f"<p>{a}</p>"
        items.append((q, a))
    if not items:  # heading + answer pattern
        for hq in scope.find_all(["h3", "h4", "dt"]):
            parts = []
            for sib in hq.next_siblings:
                if isinstance(sib, Tag) and sib.name in ("h2", "h3", "h4", "dt"):
                    break
                parts.append(r.node(sib) if isinstance(sib, Tag) else esc(str(sib)))
            a = "".join(parts).strip()
            if a:
                items.append((hq.get_text(" ", strip=True), a if a.startswith("<") else f"<p>{a}</p>"))
    return items

def faq_section(title, items, alt=False):
    if not items:
        return ""
    det = "".join(f'<details{" open" if i == 0 else ""}><summary>{esc(q)}<span class="pm"><svg width="16" height="16"><use href="#i-plus"/></svg></span></summary><div>{a}</div></details>' for i, (q, a) in enumerate(items))
    return f"""<section class="sec{' alt' if alt else ''}" id="faq">
  <div class="wrap faq-wrap">
    <div class="faq-side">
      <span class="eyebrow">Questions</span>
      <h2>{esc(title or 'Questions authors ask us first.')}</h2>
      <div class="callcard"><span style="color:var(--zp-muted-d);font-size:.9rem">Talk to a publishing consultant</span><a class="tel" href="tel:+16094934557">+1 (609) 493-4557</a><a class="btn btn-gold" href="#contact">Get a free quote</a></div>
    </div>
    <div class="faq-list">{det}</div>
  </div>
</section>"""

def cta_section(path, hidden=None):
    hidden = hidden or {}
    page = path.strip("/") or "home"
    c = CTA.replace('value="home_consult"', f'value="{esc(hidden.get("form_type") or "consult")}"', 1)
    c = c.replace('name="page" value="home"', f'name="page" value="{esc(page)}"', 1)
    extra = "".join(f'\n        <input type="hidden" name="{esc(k)}" value="{esc(v)}">' for k, v in hidden.items() if k not in ("form_type", "page"))
    if extra:
        c = c.replace(f'name="page" value="{esc(page)}">', f'name="page" value="{esc(page)}">' + extra, 1)
    return c

def links_section(title, links, alt=False):
    if not links:
        return ""
    rich = [l for l in links if l[2]]
    if len(rich) >= 2:
        body = '<div class="related">' + "".join(f'<a href="{esc(h)}"><b>{esc(t)}</b><span>{esc(d[:150])}</span><span class="go">Read →</span></a>' for t, h, d in links) + "</div>"
    else:
        body = '<ul class="chips">' + "".join(f'<li><a href="{esc(h)}">{esc(t)}</a></li>' for t, h, d in links) + "</ul>"
    return f"""<section class="sec tight{' alt' if alt else ''}"><div class="wrap"><div class="sec-head" style="margin-bottom:28px"><h2 style="font-size:clamp(1.6rem,3vw,2.2rem)">{esc(title)}</h2></div>{body}</div></section>"""

def collect_links(scope):
    out, seen = [], set()
    for a in scope.find_all("a", href=True):
        h = fix_href(a["href"])
        if not h.startswith("/") or h in seen:
            continue
        seen.add(h)
        t = a.select_one(".rd-related__t, b, strong")
        title = (t.get_text(" ", strip=True) if t else a.get_text(" ", strip=True))[:90]
        dd = a.select_one(".rd-related__d")
        desc = dd.get_text(" ", strip=True) if dd else (page_desc(h) if t else "")
        out.append((title, h, desc))
    return out

def hidden_fields(soup):
    for f in soup.find_all("form"):
        if fix_href(f.get("action")) == "/inbound" or f.get("id") == "cf":
            return {i["name"]: i.get("value", "") for i in f.find_all("input", type="hidden") if i.get("name")}
    return {}

# ---------------------------------------------------------------- page types
def assemble(soup, path, body, legacy=False, own_ld=None):
    return head(soup, path, legacy, own_ld) + "\n" + HEADER + '\n<main id="main">\n' + body + "\n</main>\n" + foot(soup, legacy)

def mark_nav(doc, path):
    top = "/" + path.strip("/").split("/")[0] if path != "/" else "/"
    return doc.replace(f'<li><a href="{top}">', f'<li><a href="{top}" aria-current="page" style="color:#fff">', 1) if top != "/" else doc

def home_stories():
    cards = "".join(f"""<a class="cs-card reveal" href="/case-studies/{c['slug']}">
      <span class="cs-media"><img src="/media/case-studies/{c['slug']}.jpg" alt="{esc(c['name'])}" loading="lazy" width="480" height="853"><span class="cs-play">&#9654; Watch</span></span>
      <span class="cs-body"><span class="tag">{esc(c['genre'])}</span><b>{esc(c['name'])}</b><i>{esc(c['book'])}</i><span class="cs-hl">&ldquo;{esc(c['pull'])}&rdquo;</span><span class="go">Read the story →</span></span>
    </a>""" for c in CASES)
    return f"""<section id="stories" aria-labelledby="st-h">
  <div class="wrap">
    <div class="rv-head"><div class="sec-head reveal" style="margin:0"><span class="eyebrow">Author stories · on video</span>
      <h2 id="st-h">Real authors. <em>Real books.</em></h2><p class="lead">Hear it from them: where they started, what we did together, and the book they now hold.</p></div>
      <a class="btn btn-line reveal" href="/case-studies">All case studies {ico('arrow')}</a></div>
    <div class="cs-grid">{cards}</div>
  </div>
</section>
"""

def render_home(soup, path):
    main = HOME_MAIN.replace('<main id="main">', "").replace("</main>", "")
    i = main.find('<section class="reviews" id="reviews"')
    if i > -1:
        main = main[:i] + home_stories() + main[i:]
    return assemble(soup, path, main, own_ld=HOME_LD)

def render_generic(soup, path):
    main = soup.find("main") or soup.body
    blocks = [b for b in main.children if isinstance(b, Tag) and b.name not in ("script", "style")]
    if len(blocks) == 1 and blocks[0].name == "div" and len([c for c in blocks[0].children if isinstance(c, Tag)]) > 1:
        blocks = [b for b in blocks[0].children if isinstance(b, Tag)]
    hidden = hidden_fields(soup)
    out, alt, faq_done, rev_done, pk_done = [], False, False, False, False
    r = R(cards=True, keep_forms=path in KEEP_FORMS)
    hero_i = next((i for i, x in enumerate(blocks[:4]) if x.find("h1")), None)
    if hero_i is not None:
        blocks = blocks[hero_i:]  # sub-navigation strips above the title are dropped
    first = True
    for b in blocks:
        cls = classes(b) + " " + (b.get("id") or "")
        if first and b.find("h1"):
            first = False
            out.append(hero_from(b, path, hidden))
            # whatever the hero block holds beyond the title area becomes the first section
            for junk in b.select("h1, .s-crumbs, .crumb, nav[aria-label=Breadcrumb], .s-lptrust, .lg-answer, .z-btn-row, .lg-ctas, figure, .lg-byline"):
                junk.decompose()
            for t in b.find_all(["p", "span", "div"]):
                if t.parent is not None and is_eyebrow(t):
                    t.decompose(); break
            lede = b.select_one(".z-lede, .s-hero__lede")
            if lede:
                lede.decompose()
            m = re.search(r'<p class="lead">(.*?)</p>', out[-1], re.S)
            if m:  # drop the paragraph the hero already shows
                for p in b.find_all("p"):
                    if esc(p.get_text(" ", strip=True)) == m.group(1).strip():
                        p.decompose(); break
            rest = r.node(b).strip()
            if len(re.sub("<[^>]+>", "", rest).strip()) > 200:
                out.append(f'<section class="sec"><div class="wrap"><div class="content">{rest}</div></div></section>')
                alt = True
            continue
        first = False
        if re.search(r"\brv\b|s-letters|\breviews\b", cls):
            if not rev_done:
                out.append(REVIEWS); rev_done = True
            continue
        if re.search(r"s-editions", cls) or b.select_one(".z-pkgs"):
            if not pk_done:
                out.append(PACKAGES); pk_done = True
            continue
        if b.find("details") or re.search(r"faq", cls):
            h2 = b.find(["h2"])
            items = faq_items(b, R(cards=False))
            if items and not faq_done:
                out.append(faq_section(h2.get_text(" ", strip=True) if h2 else "", items, alt)); alt = not alt; faq_done = True
                continue
        if re.search(r"s-lpreach|\breach\b", cls):
            continue  # "or reach us" contact strip: the hero card and CTA already cover it
        if (b.find("form") and path not in KEEP_FORMS) or re.search(r"cv-final|lg-call|s-lpform|gw-close|rd-cta|\bcta\b|s-final|\bbk\b|cta__panel", cls):
            continue  # replaced by the standard CTA at the end
        if b.name == "nav" or re.search(r"lg-more|s-lplinks|rd-related|ilinks|lg-toc", cls):
            h = b.find(["h2", "p"])
            out.append(links_section(h.get_text(" ", strip=True) if h else "Keep exploring", collect_links(b), alt)); alt = not alt
            continue
        body = r.node(b).strip()
        if len(re.sub("<[^>]+>", "", body).strip()) < 20:
            continue
        out.append(f'<section class="sec{" alt" if alt else ""}"><div class="wrap"><div class="content">{body}</div></div></section>')
        alt = not alt
    out.append(cta_section(path, hidden))
    return assemble(soup, path, "\n".join(out))

def hero_from(b, path, hidden, right=None):
    h1 = b.find("h1")
    crumbs = get_crumbs(b, [("Home", "/"), (short_title(path), None)])
    eb = None
    for t in b.find_all(["p", "span", "div"]):
        if is_eyebrow(t) and (h1 is None or t.find_next("h1") is h1 or t.sourceline is None or t.sourceline <= (h1.sourceline or 0)):
            eb = t.get_text(" ", strip=True); break
    lede = ""
    for p in h1.find_all_next("p", limit=8):
        if not b in p.parents:
            break
        if is_eyebrow(p) or p.find_parent(class_=re.compile("answer|byline|crumb|plate|cap")):
            continue
        tx = p.get_text(" ", strip=True)
        if len(tx) > 40:
            lede = esc(tx); break
    extra = ""
    ans = b.select_one(".lg-answer__p, #short-answer")
    if ans:
        extra += f'<div class="answer-box"><b>The short answer</b>{esc(ans.get_text(" ", strip=True))}</div>'
    trust = b.select_one(".s-lptrust")
    extra += TRUST if not trust else '<ul class="trust-row">' + "".join(f"<li>{ico('check')}{esc(li.get_text(' ', strip=True))}</li>" for li in trust.find_all("li")) + "</ul>"
    if eb and eb.strip().lower() == h1.get_text(" ", strip=True).lower():
        eb = "Zeal Publishers · " + (crumbs[1][0] if len(crumbs) > 2 else "Services")
    return page_hero(crumbs, eb, inline_html(h1), lede, extra, right if right is not None else quick_quote(path, hidden), path=path)

def fmt_date(s):
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", s or "")
    if not m:
        return s
    return date(int(m[1]), int(m[2]), int(m[3])).strftime("%B %-d, %Y")

def toc_html(ids):
    if len(ids) < 2:
        return ""
    return '<nav class="toc" aria-label="On this page"><b>On this page</b><ol>' + "".join(f'<li><a href="#{esc(i)}">{esc(t)}</a></li>' for i, t in ids) + "</ol></nav>"

def side_cta(path):
    src = path.strip("/").replace("/", "-")
    return f"""<div class="side-cta"><span class="eyebrow">Free 15-minute call</span><h3>Have a book in mind?</h3><p>A publishing consultant will map your next steps, timeline and cost. No obligation.</p><a class="btn btn-gold" href="/contact?src={esc(src)}">Book a free call</a><a class="tel" href="tel:+16094934557">+1 (609) 493-4557</a></div>"""

def render_post(soup, path):
    art = soup.select_one("article.rd-post") or soup.find("main")
    hd = art.select_one(".rd-post__head") or art
    h1 = hd.find("h1")
    meta = (hd.select_one(".rd-post__meta, .meta").get_text(" ", strip=True) if hd.select_one(".rd-post__meta, .meta") else "")
    body_el = art.select_one(".body, .s-prose, .rd-prose")
    words = len(body_el.get_text(" ", strip=True).split()) if body_el else 800
    r = R(cards=False)
    body = r.node(body_el) if body_el else ""
    tl = art.select_one(".tldr, .rd-tldr")
    tldr = ""
    if tl:
        t = tl.get_text(" ", strip=True)
        t = re.sub(r"^In short:\s*", "", t)
        tldr = f'<div class="tldr"><b class="k">In short</b><p>{esc(t)}</p></div>'
        fp = re.match(r"\s*<p>(.*?)</p>", body, re.S)
        if fp and re.sub("<[^>]+>", "", fp.group(1)).strip()[:80] == esc(t)[:80]:
            body = body[fp.end():]
    fq = art.select_one(".faq, .rd-faq")
    items = faq_items(fq, R(cards=False)) if fq else []
    rel = art.select_one(".rd-related")
    slug = path.split("/")[-1]
    img = f"/static/zeal/blog/{slug}/hero.webp"
    has_img = os.path.exists(os.path.join(ROOT, img.lstrip("/")))
    pm = f"""<div class="post-meta"><span>{ico('quill')}By the Zeal Publishers editorial team</span><span>{ico('doc')}Updated {esc(fmt_date(meta))}</span><span>{ico('check')}{max(3, round(words / 230))} min read</span></div>"""
    hero = page_hero(get_crumbs(hd, [("Home", "/"), ("Guides", "/blog"), (h1.get_text(strip=True), None)]),
                     "Guide · Zeal Publishers", inline_html(h1), esc(page_desc(path)), pm, ctas=False, path=path)
    if has_img:
        hero += f'<div class="hero-img"><img src="{img}" alt="{esc(h1.get_text(" ", strip=True))}" width="1200" height="630"></div>'
    article = f"""<section class="sec"><div class="wrap article-grid">
  <article class="content">{tldr}{body}</article>
  <aside class="side">{toc_html(r.ids)}{side_cta(path)}</aside>
</div></section>"""
    out = [hero, article, faq_section("Frequently asked questions", items, alt=True)]
    if rel:
        out.append(links_section("Keep reading", collect_links(rel)))
    out.append(cta_section(path, {"form_type": "blog_consult"}))
    return assemble(soup, path, "\n".join(out))

def render_state(soup, path):
    main = soup.find("main")
    hero_b = main.select_one(".lg-hero")
    hidden = hidden_fields(soup)
    hero = hero_from(hero_b, path, hidden, right=place_photos(path.rsplit("/", 1)[-1]) or None)
    by = hero_b.select_one(".lg-byline")
    if by:
        hero = hero.replace('<div class="hero-ctas">', f'<p style="color:#8f98b3;font-size:.86rem;margin-top:18px">{esc(by.get_text(" ", strip=True))}</p><div class="hero-ctas">', 1)
    r = R(cards=True)
    body = r.node(main.select_one(".lg-body"))
    article = f"""<section class="sec"><div class="wrap article-grid">
  <article class="content">{body}</article>
  <aside class="side">{quick_quote(path, hidden)}{toc_html(r.ids)}</aside>
</div></section>"""
    fq = main.select_one("#faq")
    h2 = fq.find("h2") if fq else None
    out = [hero, article, faq_section(h2.get_text(" ", strip=True) if h2 else "", faq_items(fq, R(cards=False)) if fq else [], alt=True)]
    more = main.select_one(".lg-more")
    if more:
        out.append(links_section("More local publishing guides", collect_links(more)))
    out.append(cta_section(path, hidden))
    return assemble(soup, path, "\n".join(out))

POST_CATS = [("ghostwrit", "Ghostwriting"), ("cost|royalt|price|make", "Costs & money"), ("ai-", "AI"),
             ("amazon|kdp|ebook|isbn|self-publish|publish", "Publishing"), ("launch|brand|website|trailer|bestseller|clients|market", "Marketing"),
             ("founder|company|executive|authority", "Founders"), ("edit|first-line|manuscript|checklist", "Writing & editing")]

def post_cats(slug):
    return [n for p, n in POST_CATS if re.search(p, slug)] or ["Publishing"]

def render_blog_index(soup, path):
    items = soup.select(".rd-item a")
    cards = []
    for i, a in enumerate(items):
        h = fix_href(a["href"]); slug = h.split("/")[-1]
        t = a.select_one(".rd-item__title").get_text(" ", strip=True)
        ex = a.select_one(".rd-item__ex")
        ex = page_desc(h) or (ex.get_text(" ", strip=True) if ex else "")
        cats = post_cats(slug)
        img = f"/static/zeal/blog/{slug}/hero.webp"
        im = f'<img src="{img}" alt="" loading="lazy" width="1200" height="630">' if os.path.exists(os.path.join(ROOT, img.lstrip("/"))) else f'<span class="ph">{esc(t)}</span>'
        cards.append(f"""<a class="post-card{' feat' if i == 0 else ''}" href="{esc(h)}" data-cat="{esc(' '.join(cats))}"><span class="pc-img">{im}</span><span class="pc-body"><span class="tag">{esc(cats[0])}</span><h2>{esc(t)}</h2><p>{esc(ex[:170])}</p><span class="go">Read the guide →</span></span></a>""")
    cats = sorted({c for _, c in POST_CATS})
    filt = '<div class="filters" role="group" aria-label="Filter guides"><button type="button" data-f="all" aria-pressed="true">All guides</button>' + "".join(f'<button type="button" data-f="{esc(c)}" aria-pressed="false">{esc(c)}</button>' for c in cats) + "</div>"
    hero = page_hero([("Home", "/"), ("Guides", None)], f"The reading room · {len(items)} guides", "Honest guides to <em>writing, publishing</em> &amp; marketing your book.",
                     "Dated, sourced and written by the team that does the work: costs, KDP rules, royalties, ghostwriting and launch plans.", ctas=False, path=path)
    body = f'<section class="sec"><div class="wrap">{filt}<div class="post-grid">{"".join(cards)}</div></div></section>'
    return assemble(soup, path, hero + body + cta_section(path, {"form_type": "blog_consult"}))

SERVICE_GROUPS = [
    ("Core services", "Pick one, or let one team handle the whole book.", [
        ("/ghostwriting-services", "pen"), ("/book-editing-services", "edit"), ("/book-cover-design", "palette"),
        ("/self-publishing-services", "globe"), ("/audiobook-production", "mic"), ("/book-marketing-services", "mega"),
        ("/author-website-design", "web"), ("/book-trailer-services", "film"), ("/memoir-writing-services", "doc")]),
    ("By kind of book", "Every genre has its own rules for covers, formatting and pricing.", [
        ("/childrens-book-publishing", "star"), ("/fiction-novel-publishing", "doc"), ("/cookbook-publishing", "doc"),
        ("/poetry-book-publishing", "quill"), ("/academic-nonfiction-publishing", "doc"), ("/ebook-formatting-distribution", "web"),
        ("/amazon-kdp-publishing-help", "globe")]),
    ("For founders & professionals", "A book that works as a credential, a client magnet or a brand story.", [
        ("/ghostwriter-for-founders-ceos", "pen"), ("/authority-book-for-professionals", "shield"), ("/book-for-local-business-owners", "pin"),
        ("/company-book-brand-story", "doc"), ("/book-not-selling-marketing-rescue", "chart")]),
]

def hub_card(h, icon, label=None):
    t = label or short_title(h)
    return f'<a href="{esc(h)}"><span class="ic">{ico(icon)}</span><b>{esc(t)}</b><span>{esc(page_desc(h)[:150])}</span><span class="go">Explore →</span></a>'

def render_services(soup, path):
    hero = page_hero([("Home", "/"), ("Services", None)], "Book publishing services", "Everything your book needs, <em>under one roof.</em>",
                     "Ghostwriting, editing, design, publishing, audiobooks and marketing from one team, with one project manager and 100% of the rights staying yours.", TRUST, quick_quote(path, hidden_fields(soup)), path=path)
    groups = "".join(f'<div class="svc-group"><h2>{esc(g)}</h2><p>{esc(d)}</p><div class="hub-grid">{"".join(hub_card(h, i) for h, i in items)}</div></div>' for g, d, items in SERVICE_GROUPS)
    body = f'<section class="sec"><div class="wrap">{groups}</div></section>'
    return assemble(soup, path, hero + body + PROCESS + PACKAGES + REVIEWS + cta_section(path, hidden_fields(soup)))

TOOLS = [("/publishing-cost-estimator", "calc"), ("/ghostwriter-cost-calculator", "pen"), ("/free-manuscript-review", "doc"),
         ("/manuscript-health-check", "check"), ("/authority-score", "chart"), ("/ai-book-check", "cpu"),
         ("/book-royalty-calculator", "chart"), ("/book-cover-size-calculator", "ruler"), ("/audiobook-cost-calculator", "mic"),
         ("/write-first-chapter", "pen"), ("/book-title-generator", "quill"), ("/draft-to-shelf", "star"),
         ("/red-pen", "edit"), ("/first-line", "quill")]

def render_tools(soup, path):
    hero = page_hero([("Home", "/"), ("Free tools", None)], f"{len(TOOLS)} free tools & games", "Answers in minutes, <em>not sales calls.</em>",
                     "Calculators built on the platforms' own published formulas, AI manuscript checks and daily word games. All free, no sign-up.", ctas=False, path=path)
    calc = [t for t in TOOLS if t[0] not in ("/draft-to-shelf", "/red-pen", "/first-line")]
    games = [t for t in TOOLS if t not in calc]
    def grid(ts):
        return '<div class="hub-grid">' + "".join(hub_card(h, i, (CRAWL.get(h, {}).get("h1") or [short_title(h)])[0][:60]) for h, i in ts) + "</div>"
    body = f'<section class="sec"><div class="wrap"><div class="svc-group"><h2>Calculators &amp; checks</h2><p>Price your book, check your manuscript and work out royalties.</p>{grid(calc)}</div><div class="svc-group"><h2>Games for writers</h2><p>Sharpen your eye and your opening line, one short game a day.</p>{grid(games)}</div></div></section>'
    return assemble(soup, path, hero + body + cta_section(path, hidden_fields(soup)))

def render_packages(soup, path):
    main = soup.find("main")
    hero = page_hero([("Home", "/"), ("Packages", None)], "Publishing packages", "Three editions. <em>One standard.</em>",
                     "Every package takes a finished manuscript to a published, professionally presented book, and every one keeps 100% of the rights with you.", TRUST, path=path)
    fq = main.select_one(".s-faq")
    items = faq_items(fq, R(cards=False)) if fq else []
    pk = PACKAGES.replace('style="padding-top:20px"', "")
    return assemble(soup, path, hero + pk + faq_section("Choosing a package.", items, alt=True) + REVIEWS + cta_section(path, hidden_fields(soup)))

def render_contact(soup, path):
    main = soup.find("main")
    steps = [li.get_text(" ", strip=True) for li in main.select(".ct-more li")] or [
        "You send the form. It takes about a minute.", "A consultant reads it and replies within 24 hours.", "A free 15-minute call to map your book, timeline and cost."]
    steps = [re.sub(r"^\d+\s*", "", s) for s in steps]
    form = re.search(r'(<div class="form-card reveal">.*?</div>\s*</div>\s*</section>)', CTA, re.S).group(1)
    form = form.rsplit("</div>", 2)[0] + "</div>"
    form = form.replace('value="home_consult"', 'value="contact"').replace('name="page" value="home"', 'name="page" value="contact"')
    hero = f"""<section class="page-hero dark" id="contact">
  <div class="wrap">
    {crumbs_html([("Home", "/"), ("Contact", None)])}
    <div class="contact-split">
      <div>
        <span class="eyebrow">Free consultation</span>
        <h1>Tell us about <em>your book.</em></h1>
        <p class="lead">Send a few details and a publishing consultant will contact you within 24 hours. No pressure, no obligation, and you keep 100% of your rights.</p>
        <ol class="next-steps">{"".join(f"<li><span>{esc(s)}</span></li>" for s in steps)}</ol>
        <div class="contact-lines">
          <a href="tel:+16094934557"><span class="ic">{ico('phone')}</span>+1 (609) 493-4557</a>
          <a href="mailto:support@zealpublishers.com"><span class="ic">{ico('mail')}</span>support@zealpublishers.com</a>
          <a href="https://www.google.com/maps/search/?api=1&amp;query=Zeal+Publishers%2C+581+Turtle+Hollow+Dr%2C+Freehold+Township%2C+NJ+07728" target="_blank" rel="noopener"><span class="ic">{ico('pin')}</span>581 Turtle Hollow Dr, Freehold Township, NJ 07728</a>
        </div>
      </div>
      {with_book(form, "Tell Us About Your Book", "Free consultation", path)}
    </div>
  </div>
</section>"""
    return assemble(soup, path, hero + REVIEWS)

def render_reviews(path):
    """/reviews: every real review (Google + Trustpilot) on one page. Built from data, not from a live page."""
    tp = json.load(open(os.path.join(TPL, "trustpilot.json"), encoding="utf-8"))
    n_tp = len([r for r in tp.get("reviews", []) if r.get("text")])
    n_g = GOOGLE_REVIEWS.count('<figure class="rv')
    hero = page_hero([("Home", "/"), ("Reviews", None)], f"{n_g + n_tp} author reviews · Google & Trustpilot",
                     "What our authors <em>say about us.</em>",
                     "Every review on this page is copied word for word from Google or Trustpilot, where you can read them in full. We never buy or write reviews.",
                     f'<ul class="trust-row"><li>{ico("check")}<b>5.0</b>&nbsp;on Google</li><li>{ico("check")}5-star reviews on Trustpilot</li><li>{ico("check")}Unprompted, verified reviews</li></ul>', path=path)
    title = "Zeal Publishers Reviews: Google & Trustpilot Author Feedback"
    desc = "Read what authors say about Zeal Publishers on Google (5.0) and Trustpilot, word for word: first-time authors, memoirs and business books."
    ld = json.dumps({"@context": "https://schema.org", "@type": "WebPage", "name": title, "url": SITE + "/reviews",
                     "description": desc, "about": {"@id": SITE + "/#org"}})
    shell = BeautifulSoup(f'<html><head><title>{esc(title)}</title><meta name="description" content="{esc(desc)}">'
                          f'<link rel="canonical" href="{SITE}/reviews"><meta property="og:title" content="{esc(title)}">'
                          f'<meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{SITE}/reviews">'
                          f'<meta property="og:image" content="{SITE}/static/zeal/og/zeal-default.png"><meta name="twitter:card" content="summary_large_image">'
                          f'<script type="application/ld+json">{ld}</script></head><body></body></html>', "lxml")
    return assemble(shell, path, hero + REVIEWS + cta_section(path, {"form_type": "reviews_consult"}))

CASES = json.load(open(os.path.join(TPL, "case_studies.json"), encoding="utf-8"))

def head_shell(title, desc, url, ld, image=None):
    image = image or SITE + "/static/zeal/og/zeal-default.png"
    return BeautifulSoup(f'<html><head><title>{esc(title)}</title><meta name="description" content="{esc(desc)}">'
                         f'<link rel="canonical" href="{SITE}{url}"><meta property="og:type" content="article"><meta property="og:title" content="{esc(title)}">'
                         f'<meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{SITE}{url}">'
                         f'<meta property="og:image" content="{image}"><meta name="twitter:card" content="summary_large_image">'
                         f'<script type="application/ld+json">{json.dumps(ld)}</script></head><body></body></html>', "lxml")

def cs_book(c, w=150, h=216, d=30):
    if c.get("cover_img"):  # the real cover, from the author's video
        return (f'<div class="bk3d {c["cover"]}" style="--w:{w}px;--h:{h}px;--d:{d}px"><div class="bk-face bk-front cs-cover-img" style="background-image:url({c["cover_img"]})"></div>'
                f'<div class="bk-face bk-back"></div><div class="bk-face bk-spine"><span>{esc(c["book"][:28].upper())}</span></div>'
                f'<div class="bk-face bk-edge"></div><div class="bk-face bk-top"></div><div class="bk-face bk-bottom"></div></div>')
    return (f'<div class="bk3d {c["cover"]}" style="--w:{w}px;--h:{h}px;--d:{d}px"><div class="bk-face bk-front">'
            f'<div class="bk-k">{esc(c["genre"].split("·")[0].strip())}</div><div class="bk-t" style="font-size:{w * .12:.0f}px">{esc(c["book"].split("(")[0].strip())}</div>'
            f'<div class="bk-a"><span>{esc(c["name"])}</span><svg><use href="#i-quill"/></svg></div></div>'
            f'<div class="bk-face bk-back"></div><div class="bk-face bk-spine"><span>{esc(c["book"][:28].upper())}</span></div>'
            f'<div class="bk-face bk-edge"></div><div class="bk-face bk-top"></div><div class="bk-face bk-bottom"></div></div>')

def cs_video(c):
    land = " landscape" if c.get("video_landscape") else ""
    return (f'<figure class="cs-video{land}" id="video"><video controls preload="none" playsinline poster="/media/case-studies/{c["slug"]}.jpg" '
            f'aria-label="{esc(c["name"])} talks about publishing {esc(c["book"])}"><source src="/media/case-studies/{c["slug"]}.mp4" type="video/mp4"></video>'
            f'<figcaption>{esc(c["name"])}, in their own words</figcaption></figure>')

def render_case_index(path):
    cards = "".join(f"""<a class="cs-card" href="/case-studies/{c['slug']}">
      <span class="cs-media"><img src="/media/case-studies/{c['slug']}.jpg" alt="{esc(c['name'])}" loading="lazy" width="480" height="853"><span class="cs-play">&#9654; Watch</span></span>
      <span class="cs-body"><span class="tag">{esc(c['genre'])}</span><b>{esc(c['name'])}</b><i>{esc(c['book'])}</i><span class="cs-hl">{esc(c['headline'])}</span><span class="go">Read the case study →</span></span>
    </a>""" for c in CASES)
    hero = page_hero([("Home", "/"), ("Case studies", None)], f"{len(CASES)} author stories · on video", "Real authors. Real books. <em>In their own words.</em>",
                     "Each story is built from the author's own video: where they started, what we did together, and the book they now hold. Quotes are word for word.", path=path)
    title = "Case Studies: Authors Who Published With Zeal Publishers"
    desc = "Video case studies from Zeal Publishers authors: faith books, a bilingual memoir and more, with what we did, how long it took and the result."
    ld = {"@context": "https://schema.org", "@type": "CollectionPage", "name": title, "url": SITE + path, "about": {"@id": SITE + "/#org"},
          "hasPart": [{"@type": "Article", "headline": c["headline"], "url": f"{SITE}/case-studies/{c['slug']}"} for c in CASES]}
    body = f'<section class="sec"><div class="wrap"><div class="cs-grid">{cards}</div></div></section>'
    return assemble(head_shell(title, desc, path, ld), path, hero + body + REVIEWS + cta_section(path, {"form_type": "case_study_consult"}))

def cs_facts(c):
    if not c.get("facts"):
        return ""
    rows = "".join(f"<dt>{esc(k)}</dt><dd>{esc(v)}</dd>" for k, v in c["facts"])
    link = f' <a href="{esc(c["amazon"])}" target="_blank" rel="noopener">View on Amazon</a>' if c.get("amazon") else ""
    return f'<dl class="cs-facts">{rows}</dl><p class="fine-print">{esc(c.get("facts_note", ""))}{link}</p>'

def render_case(c):
    path = f"/case-studies/{c['slug']}"
    stats = "".join(f"<div><b>{esc(v)}</b><span>{esc(k)}</span></div>" for v, k in c["stats"])
    right = f"""<div class="cs-stage" data-cs-stage>
      <div class="cs-scene">
        <a class="cs-photo" href="#video" aria-label="Watch {esc(c['name'])}'s video">
          <img src="{c['portrait']}" alt="{esc(c['name'])}, author of {esc(c['book'])}" width="480" height="640">
          <span class="cs-photo-play"><i>&#9654;</i> Watch {esc(c['name'].split()[0] if not c['name'].startswith('Dr.') else 'Dr. ' + c['name'].split()[-1])}'s story</span>
        </a>
        <div class="cs-book3d" aria-hidden="true"><div class="bk-bob">{cs_book(c, 168, 246, 38)}</div></div>
        <div class="cs-badge"><b>{esc(c['stats'][0][0])}</b><span>{esc(c['stats'][0][1])}</span></div>
      </div>
    </div>"""
    extra = f'<p class="cs-author">{esc(c["name"])} · <i>{esc(c["book"])}</i></p>'
    if c.get("amazon"):
        extra += f'<p style="margin-top:16px"><a class="btn btn-ghost" href="{esc(c["amazon"])}" target="_blank" rel="noopener">See the book on Amazon {ico("arrow")}</a></p>'
    hero = page_hero([("Home", "/"), ("Case studies", "/case-studies"), (c["name"], None)], "Case study · " + c["genre"], esc(c["headline"]), esc(c["summary"]), extra, right, path=path)
    quotes = "".join(f'<blockquote class="cs-q"><p>&ldquo;{esc(q)}&rdquo;</p><cite>{esc(c["name"])}</cite></blockquote>' for q in c["quotes"])
    steps = "".join(f"<li>{esc(s)}</li>" for s in c["approach"])
    svcs = "".join(f"<li>{ico('check')}{esc(s)}</li>" for s in c["services"])
    others = [o for o in CASES if o is not c]
    more = "".join(f'<a href="/case-studies/{o["slug"]}"><b>{esc(o["name"])}</b><span>{esc(o["book"])}</span><span class="go">Read →</span></a>' for o in others)
    body = f"""<section class="proof cs-proof"><div class="wrap"><div class="proof-grid cs-stats">{stats}</div></div></section>
<section class="sec"><div class="wrap cs-layout">
  <div class="content">
    <span class="eyebrow">The starting point</span><h2 id="challenge">Where {esc(c["name"].split()[-1] if c["name"].startswith("Dr.") else c["name"].split()[0])} started</h2><p>{esc(c["challenge"])}</p>
    <span class="eyebrow">What we did</span><h2 id="approach">How Zeal helped</h2><ol class="cs-steps">{steps}</ol>
    <span class="eyebrow">The result</span><h2 id="result">Where the book is now</h2><p>{esc(c["result"])}</p>{cs_facts(c)}
    <div class="cs-pull"><p>&ldquo;{esc(c["pull"])}&rdquo;</p><span>{esc(c["name"])}</span></div>
    <h2 id="words">In {esc(c["name"].split()[0] if not c["name"].startswith("Dr.") else c["name"])}'s own words</h2>
    <div class="cs-quotes">{quotes}</div>
  </div>
  <aside class="side cs-side">{cs_video(c)}<div class="cs-svcs"><b>Services used</b><ul>{svcs}</ul></div>{side_cta(path)}</aside>
</div></section>
<section class="sec tight alt"><div class="wrap"><div class="sec-head" style="margin-bottom:28px"><h2 style="font-size:clamp(1.6rem,3vw,2.2rem)">More author stories</h2></div><div class="related">{more}</div></div></section>"""
    title = f"{c['name']}: {c['book'].split('(')[0].strip()} | Zeal Publishers Case Study"
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Article", "headline": c["headline"], "description": c["summary"], "url": SITE + path,
         "author": {"@id": SITE + "/#org"}, "publisher": {"@id": SITE + "/#org"}, "about": {"@type": "Book", "name": c["book"], "author": {"@type": "Person", "name": c["name"]}, "publisher": {"@id": SITE + "/#org"}, **({"url": c["amazon"], "sameAs": c["amazon"]} if c.get("amazon") else {})},
         "image": f"{SITE}/media/case-studies/{c['slug']}.jpg"},
        {"@type": "VideoObject", "name": f"{c['name']} on publishing {c['book']} with Zeal Publishers", "description": c["summary"],
         "thumbnailUrl": f"{SITE}/media/case-studies/{c['slug']}.jpg", "contentUrl": f"{SITE}/media/case-studies/{c['slug']}.mp4",
         "uploadDate": "2026-12-07", "duration": c["duration"]},
        {"@type": "Review", "itemReviewed": {"@id": SITE + "/#org"}, "author": {"@type": "Person", "name": c["name"]}, "reviewBody": " ".join(c["quotes"])}]}
    shell = head_shell(title, c["summary"][:158], path, ld, f"{SITE}/media/case-studies/{c['slug']}.jpg")
    return assemble(shell, path, hero + body + cta_section(path, {"form_type": "case_study_consult"}))

def render_callme(soup, path):
    how = [li.get_text(" ", strip=True) for li in soup.select(".how li")]
    card = f"""<div class="form-card reveal">
  <h2 style="font-size:1.6rem;margin-bottom:6px">Call me now</h2>
  <p class="sub">Leave your number. A real person from our team rings you as soon as one is free.</p>
  <form data-callnow-strip>
    <div class="hp" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></div>
    <label class="fl">Your name<input class="inp" name="name" autocomplete="name"></label>
    <label class="fl" style="margin-top:12px">Phone number<span class="phone"><select class="inp" name="phone_cc" aria-label="Country code"><option value="+1">US +1</option><option value="+1">CA +1</option><option value="+44">UK +44</option><option value="+61">AU +61</option><option value="+92">PK +92</option><option value="+91">IN +91</option><option value="+971">AE +971</option></select><input class="inp" name="phone" type="tel" autocomplete="tel-national"></span></label>
    <button class="btn btn-gold" type="submit" style="width:100%;margin-top:18px"><span>Call me now</span></button>
    <p class="z-callstrip__msg" role="status"></p>
    <p class="fine">{ico('shield')}A real person, not a bot. We won't quote a price before we've seen your manuscript.</p>
  </form>
</div>"""
    hero = f"""<section class="page-hero dark">
  <div class="wrap">
    {crumbs_html([("Home", "/"), ("Call me", None)])}
    <div class="contact-split">
      <div>
        <span class="eyebrow">A real person · No obligation</span>
        <h1>Get a call from a <em>real publisher.</em></h1>
        <p class="lead">We'll talk through where your book is, what it needs and what happens next.</p>
        {('<ol class="next-steps">' + "".join(f"<li><span>{esc(s)}</span></li>" for s in how) + "</ol>") if how else ""}
      </div>
      {with_book(card, "A Real Publisher Calls You", "Call me", path)}
    </div>
  </div>
</section>"""
    return assemble(soup, path, hero + REVIEWS)

# tool pages whose hero holds no part of the tool: the hero is swapped for the new design
HERO_SWAP = {"/ghostwriting-services", "/ghostwriter-for-founders-ceos", "/ghostwriter-cost-calculator",
             "/publishing-cost-estimator", "/free-manuscript-review", "/manuscript-health-check",
             "/book-title-generator", "/write-first-chapter", "/draft-to-shelf", "/red-pen", "/first-line"}

def legacy_hero(main, path):
    h1 = main.find("h1")
    sec = h1.find_parent(["section", "header"]) if h1 else None
    if sec is None:
        return ""
    crumbs = get_crumbs(sec, [("Home", "/"), ("Free tools", "/tools"), (short_title(path), None)])
    eb = None
    for t in sec.find_all(class_=re.compile(r"eyebrow|kicker|__k\b|kick")):
        tx = t.get_text(" ", strip=True)
        if tx and len(tx) < 120 and t not in h1.parents:
            eb = tx; break
    lede, extra = "", ""
    for p in sec.find_all("p"):
        if p.find_parent("noscript") or p.find_parent(class_=re.compile("crumb|eyebrow|kicker|cap")) or (eb and p.get_text(" ", strip=True) == eb):
            continue
        tx = p.get_text(" ", strip=True)
        if len(tx) < 40:
            continue
        if re.match(r"Short answer", tx):
            extra += f'<div class="answer-box"><b>The short answer</b>{esc(re.sub(r"^Short answer:\s*", "", tx))}</div>'
        elif not lede:
            lede = esc(tx)
        if lede and extra:
            break
    ul = sec.find("ul")
    items = [li.get_text(" ", strip=True) for li in ul.find_all("li")] if ul else []
    if items and all(len(i) < 110 for i in items):
        extra += '<ul class="trust-row">' + "".join(f"<li>{ico('check')}{esc(i)}</li>" for i in items) + "</ul>"
    else:
        extra += TRUST
    go = next((a for a in sec.find_all("a", href=True) if a["href"].startswith("#") and len(a.get_text(strip=True)) > 3), None)
    label = esc(go.get_text(" ", strip=True)) if go else "Start now, it's free"
    href = esc(go["href"]) if go else "#tool"
    ctas = f'<div class="hero-ctas"><a class="btn btn-gold" href="{href}">{label} {ico("arrow")}</a><a class="btn btn-ghost" href="tel:+16094934557">{ico("phone")} +1 (609) 493-4557</a></div>'
    title = inline_html(h1)
    sec.decompose()
    return page_hero(crumbs, eb or "Free tool · Zeal Publishers", title, lede, extra, ctas=ctas, path=path)

def render_legacy(soup, path):
    main = soup.find("main")
    hero = legacy_hero(main, path) if path in HERO_SWAP else ""
    grid = main.select_one(".pf-hero__grid")
    art = grid.select_one("svg.pf-art") if grid is not None else None
    if art is not None and grid.find("h1"):
        # swap the flat decorative drawing for the opening 3D book
        art.replace_with(BeautifulSoup(hero_book(inline_html(grid.find("h1")), "Free calculator", path), "html.parser"))
    inner = "".join(str(c) for c in main.children)
    for el in soup.body.find_all(recursive=False):
        if isinstance(el, Tag) and el.get("id") and el.name == "div" and el.find_parent("main") is None and "zc-" not in classes(el) and el.get("id") not in ("main",):
            if el.find_previous("main") is not None:
                inner += str(el)  # floating widgets that live outside <main> (e.g. #gw-mini)
    inner = inner.replace(SITE + "/", "/")
    return assemble(soup, path, f'{hero}<div class="legacy" id="tool">{inner}</div>', legacy=True)

# ---------------------------------------------------------------- SEO fixes from the audit
H1_FIX = {  # slogan H1s that did not carry the search phrase
    "/services": ("Everything your book needs, <em>under one roof.</em>", "Book publishing services: everything your book needs, <em>under one roof.</em>"),
    "/packages": ("Three editions. <em>One standard.</em>", "Book publishing packages: three editions, <em>one standard.</em>"),
}

def seo_fixes(path, doc):
    if path in H1_FIX:
        old, new = H1_FIX[path]
        doc = doc.replace(f"<h1>{old}</h1>", f"<h1>{new}</h1>", 1)
    if path == "/ghostwriter-for-founders-ceos":
        doc = re.sub(r"<h1>(.*?)</h1>", lambda m: "<h1>Ghostwriter for founders &amp; CEOs: " + m.group(1)[0].lower() + m.group(1)[1:] + "</h1>", doc, count=1, flags=re.S)
    if path == "/answers" and '"FAQPage"' not in doc:
        s = BeautifulSoup(doc, "lxml")
        qa = []
        for h in s.select("main h2, main h3"):
            q = h.get_text(" ", strip=True)
            if not q.endswith("?") or len(q) > 140:
                continue
            parts = []
            for sib in h.find_next_siblings():
                if sib.name in ("h2", "h3"):
                    break
                parts.append(sib.get_text(" ", strip=True))
            ans = " ".join(p for p in parts if p).strip()
            if len(ans) > 30:
                qa.append({"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": ans[:900]}})
        if qa:
            ld = json.dumps({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": qa})
            doc = doc.replace("</head>", f'<script type="application/ld+json">{ld}</script>\n</head>', 1)
    return doc

# ---------------------------------------------------------------- main
def route(path):
    if path == "/":
        return render_home
    if path == "/blog":
        return render_blog_index
    if path.startswith("/blog/"):
        return render_post
    if path.startswith("/book-publishing/"):
        return render_state
    if path in LEGACY:
        return render_legacy
    return {"/services": render_services, "/tools": render_tools, "/packages": render_packages,
            "/contact": render_contact, "/call-me": render_callme}.get(path, render_generic)

def main():
    done = 0
    only = sys.argv[1:]
    for path in CRAWL:
        if only and path not in only:
            continue
        fn = "home" if path == "/" else re.sub(r"[^a-z0-9]+", "_", path)
        src = os.path.join(SRC, fn + ".html")
        soup = BeautifulSoup(open(src, encoding="utf-8").read(), "lxml")
        doc = mark_nav(route(path)(soup, path), path)
        doc = seo_fixes(path, doc)
        out = os.path.join(ROOT, "index.html" if path == "/" else path.strip("/") + "/index.html")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(doc)
        done += 1
    if not only or "/case-studies" in only:
        for pth, doc in [("/case-studies", render_case_index("/case-studies"))] + [(f"/case-studies/{c['slug']}", render_case(c)) for c in CASES]:
            out = os.path.join(ROOT, pth.strip("/") + "/index.html"); os.makedirs(os.path.dirname(out), exist_ok=True)
            open(out, "w", encoding="utf-8").write(mark_nav(doc, pth)); done += 1
    if not only or "/reviews" in only:  # pages that come from data, not from a crawled page
        out = os.path.join(ROOT, "reviews/index.html"); os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(mark_nav(render_reviews("/reviews"), "/reviews")); done += 1
    print(f"built {done} pages")

if __name__ == "__main__":
    main()
