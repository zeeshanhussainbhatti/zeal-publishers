# Zeal Publishers: redesigned site (all 98 pages)

Every page from the live sitemaps, rebuilt in the new design (deep ink, warm paper, gold; Fraunces + Inter).

## Preview locally

```bash
cd redesign && python3 -m http.server 8000
```

Then open http://localhost:8000. Forms, chat, and the AI tools call the live backend (`/inbound`, `/chat/api/*`, `/tools/*`), so they only work once deployed on zealpublishers.com.

## Layout

| Path | What it is |
|---|---|
| `index.html`, `*/index.html` | Generated pages (clean URLs: `/services` → `services/index.html`) |
| `assets/zeal.css`, `assets/zeal.js` | The new design system and behaviour (shared by every page) |
| `assets/legacy-theme.css` | Remaps the old `--z-*` design tokens to the new palette |
| `static/` | Mirror of the live `/static` assets (tool engines, chat, fonts, blog images) |
| `build/build.py` | The generator |
| `build/source/` | Snapshot of every live page used as content source (Dec 2026) |
| `build/templates/` | Homepage body, header, footer, icon sprite, `trustpilot.json`, `case_studies.json` |
| `build/extras.py` | Per-page OG images, sitemap, robots, llms.txt |
| `media/` | Case-study videos and posters, OG images |

## How pages are built

| Page type | Count | Template |
|---|---|---|
| Home | 1 | Hand-built (`build/templates/home_main.html`) |
| Service and landing pages | 25 | Dark hero with a free-quote form, content sections, auto card grids, FAQ, packages, reviews, CTA |
| Blog posts | 42 | Article layout: hero, "In short" box, sticky table of contents, sidebar CTA, FAQ, related posts |
| Blog index | 1 | Filterable card grid with cover images |
| Local guides (states) | 5 | Article layout with short-answer box and TOC |
| Services, Tools, Packages, Contact, Call me | 5 | Custom hub templates |
| Interactive tools and games | 16 | Original widget markup and scripts kept intact inside the new header/footer. Their CSS loads in a low-priority cascade layer (`zlegacy`) with tokens remapped, so they match the new look and keep working |

Each page keeps its original title, meta description, canonical URL, Open Graph tags and JSON-LD. Every lead form keeps the live contract (`POST /inbound`, same field names, `form_type`, `page`, honeypot, and hidden `magnet`/`segment` fields), and `zeal-capture.js`, `callnow-strip.js`, `gtag-events.js` and the live chat and voice assistant are loaded on every page.

## V2 (3D and scroll motion) at /v2

`build/v2.py` copies every page to `/v2/...` and adds:

- **Homepage:** a WebGL hero (Three.js) with lit 3D books and gold dust, plus a pinned scroll story where a manuscript becomes a book on a shelf (`build/v2src/home3d.js`, bundled to `assets/v2/home3d.js`).
- **Every page:** smooth scrolling (Lenis), headings that rise word by word in 3D, cards that arrive from depth, hero books that open as you scroll, parallax images, and a reading progress bar (`assets/v2/v2.js`, GSAP + ScrollTrigger).
- A V1 / V2 switch on every V2 page. Motion is off for `prefers-reduced-motion`, and the CSS books stay as the fallback without WebGL.

To rebundle the 3D module after editing `build/v2src/home3d.js` (needs `three` and `esbuild` from npm):

```bash
npx esbuild redesign/build/v2src/home3d.js --bundle --minify --format=esm --outfile=redesign/assets/v2/home3d.js
```

Libraries in `assets/v2/vendor/`: Three.js (MIT), GSAP (GSAP Standard "no charge" licence), Lenis (MIT).

## V3 (Editorial Emerald) at /v3

The same 104 pages in the brand's own emerald (#064530) and amber (#EF9A10), with Playfair Display headings, paper-grain sections and squared editorial cards (`assets/v3/v3.css`). It keeps all of V2's scroll motion, and every inner page hero also gets a WebGL scene: the page's title printed on a 3D book with gold dust (form, photo and author heroes keep their content and get the dust only). The 3D module switches palette from `<html data-theme="v3">`. `build/v2.py` builds both: `python3 build/v2.py` (or `python3 build/v2.py v3`).

## Rebuild after editing

```bash
python3 redesign/build/build.py              # all pages
python3 redesign/build/extras.py             # then: OG images, sitemap.xml, robots.txt, llms.txt
python3 redesign/build/v2.py                 # then: the /v2 and /v3 versions
python3 redesign/build/build.py /about /blog # just these
```

To refresh the content, replace the files in `build/source/` with new snapshots of the live pages, then rebuild.

## Checked

All 104 pages were loaded in Chromium at 1280px and 390px. Every page has exactly one H1 and a canonical link, no horizontal overflow, no JavaScript errors, and no missing assets.
