#!/usr/bin/env python3
"""Post-build extras for the redesign (run after build.py):

  * one Open Graph image per page (1200x630, brand colours, page title)
  * sitemap.xml, robots.txt and llms.txt (live files + the new pages)

Usage:  python3 build/extras.py
"""
import glob, os, re, textwrap
from datetime import date
from bs4 import BeautifulSoup
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, "build", "fonts")
SITE = "https://www.zealpublishers.com"
INK, INK3, GOLD, GOLD2, MUTED = (13, 19, 34), (30, 40, 67), (201, 162, 74), (230, 201, 127), (168, 176, 198)

def font(name, size, weight=None):
    f = ImageFont.truetype(os.path.join(FONTS, name + ".ttf"), size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f

def og_image(title, kicker, out):
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), INK)
    px = im.load()
    for y in range(H):  # soft diagonal gradient
        for x in range(0, W, 4):
            t = (x / W) * .55 + (y / H) * .45
            c = tuple(int(INK[i] + (INK3[i] - INK[i]) * t) for i in range(3))
            for k in range(4):
                if x + k < W:
                    px[x + k, y] = c
    d = ImageDraw.Draw(im)
    for g in range(0, W, 64):
        d.line([(g, 0), (g, H)], fill=(22, 29, 48))
    for g in range(0, H, 64):
        d.line([(0, g), (W, g)], fill=(22, 29, 48))
    # 3D-ish book on the right
    bx, by, bw, bh, dep = 850, 120, 250, 360, 34
    d.polygon([(bx + bw, by + 8), (bx + bw + dep, by), (bx + bw + dep, by + bh - 8), (bx + bw, by + bh)], fill=(236, 226, 205))
    for i in range(6):
        d.line([(bx + bw + 4, by + 14 + i * 3), (bx + bw + dep - 4, by + 6 + i * 3)], fill=(214, 202, 176))
    d.rectangle([bx, by, bx + bw, by + bh], fill=GOLD)
    d.rectangle([bx + 14, by + 14, bx + bw - 14, by + bh - 14], outline=INK, width=2)
    d.rectangle([bx, by, bx + 12, by + bh], fill=(156, 122, 44))
    q = font("lora-italic-latin", 120, 500)
    d.text((bx + bw / 2, by + bh / 2), "Z", font=q, fill=INK, anchor="mm")
    # text
    d.text((72, 92), "ZEAL PUBLISHERS", font=font("hind-600-latin", 26), fill=GOLD2)
    d.line([(72, 132), (132, 132)], fill=GOLD, width=2)
    kick = (kicker or "").upper()[:58]
    if kick:
        d.text((72, 150), kick, font=font("hind-600-latin", 22), fill=MUTED)
    size = 64 if len(title) < 50 else (54 if len(title) < 80 else 46)
    tf = font("lora-latin", size, 600)
    width = 22 if size == 64 else (27 if size == 54 else 32)
    lines = textwrap.wrap(title, width)[:4]
    y = 210 if len(lines) < 4 else 196
    for ln in lines:
        d.text((72, y), ln, font=tf, fill=(255, 255, 255))
        y += int(size * 1.18)
    d.text((72, 548), "We write, publish & market your book  ·  zealpublishers.com", font=font("hind-400-latin", 24), fill=MUTED)
    im.save(out, "JPEG", quality=86, optimize=True, progressive=True)

def pages():
    for f in sorted(glob.glob(os.path.join(ROOT, "**", "index.html"), recursive=True)):
        rel = os.path.relpath(f, ROOT)
        if rel.startswith(("build", "static", "media", "v2", "v3")):
            continue
        path = "/" + rel[:-len("index.html")].rstrip("/")
        yield (path if path != "/" else "/"), f

def main():
    os.makedirs(os.path.join(ROOT, "media", "og"), exist_ok=True)
    urls = []
    for path, f in pages():
        html = open(f, encoding="utf-8").read()
        s = BeautifulSoup(html, "lxml")
        title = (s.title.string or "Zeal Publishers").split("|")[0].strip()
        kick = s.select_one(".page-hero .eyebrow, .hero .eyebrow")
        slug = "home" if path == "/" else path.strip("/").replace("/", "--")
        img = f"/media/og/{slug}.jpg"
        og_image(title, kick.get_text(" ", strip=True) if kick else "", os.path.join(ROOT, img.lstrip("/")))
        tags = (f'<meta property="og:image" content="{SITE}{img}">\n<meta property="og:image:width" content="1200">\n'
                f'<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="{SITE}{img}">')
        new = re.sub(r'<meta[^>]*(property="og:image(:[a-z]+)?"|name="twitter:image")[^>]*>\n?', "", html)
        new = new.replace("</title>", "</title>\n" + tags, 1)
        open(f, "w", encoding="utf-8").write(new)
        urls.append(path)
    today = date.today().isoformat()
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f"<url><loc>{SITE}{'' if u == '/' else u}</loc><lastmod>{today}</lastmod></url>" for u in urls]
    sm.append("</urlset>")
    open(os.path.join(ROOT, "sitemap.xml"), "w").write("\n".join(sm) + "\n")
    robots = open(os.path.join(ROOT, "build", "source", "robots.txt")).read()
    robots = re.sub(r"(?m)^Sitemap:.*$\n?", "", robots).rstrip() + f"\n\nSitemap: {SITE}/sitemap.xml\n"
    open(os.path.join(ROOT, "robots.txt"), "w").write(robots)
    llms = open(os.path.join(ROOT, "build", "source", "llms.txt")).read().rstrip()
    import json
    cases = json.load(open(os.path.join(ROOT, "build", "templates", "case_studies.json")))
    llms += "\n\n## Case studies (from the authors' own video testimonials, quotes word for word)\n"
    llms += "".join(f"- [{c['name']}: {c['book']}]({SITE}/case-studies/{c['slug']}): {c['headline']}\n" for c in cases)
    llms += f"\n## Reviews\n- [All author reviews, Google and Trustpilot, word for word]({SITE}/reviews)\n"
    open(os.path.join(ROOT, "llms.txt"), "w").write(llms)
    print(f"og images: {len(urls)}, sitemap urls: {len(urls)}")

if __name__ == "__main__":
    main()
