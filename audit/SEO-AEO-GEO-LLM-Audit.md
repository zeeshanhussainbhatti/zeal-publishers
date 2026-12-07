# Zeal Publishers: SEO, AEO, GEO and LLM Visibility Audit

**Site:** https://www.zealpublishers.com
**Audit date:** 7 December 2026
**Method:** Every URL in the four XML sitemaps was crawled (98 pages, all HTTP 200). Each page was parsed for title, meta, headings, schema, forms, scripts and images. The lead-capture JavaScript was read line by line. `robots.txt` and `llms.txt` were reviewed.

---

## 0. Executive summary

The technical foundation is **far above the industry average**. Few publishing or ghostwriting sites have an `llms.txt`, an explicit AI-crawler policy, FAQ schema on almost every page, first-party attribution, and ten or more interactive lead-magnet tools. **The gaps are not technical. They are trust, authority, and conversion design.**

| Area | Score | One-line verdict |
|---|---|---|
| Technical SEO | **9/10** | Clean: unique titles and descriptions, canonicals, sitemaps, fast TTFB (~0.45s), gzip, Cloudflare |
| On-page SEO | **7.5/10** | Strong keyword targeting; a few H1s miss the keyword; 66 of 98 pages share one OG image |
| Content depth | **8/10** | 42 long guides (1,300 to 3,000 words) and 5 local guides; weak on proof and named experts |
| E-E-A-T / trust | **5/10** | No human authors, no team page, no review count, thin About page (683 words) |
| AEO (answer engines, featured snippets) | **8/10** | FAQPage schema everywhere; answer-first copy; HowTo on /how-it-works |
| GEO / LLM visibility | **8.5/10** | llms.txt, all AI bots allowed, pricing stated plainly; missing entity corroboration off-site |
| Local SEO | **6/10** | Address and Maps link exist; no LocalBusiness geo/hours, only 5 state pages, GBP not in `sameAs` |
| Conversion (CRO) | **7/10** | Many funnels, but no package prices, a weak hero visual, and too many competing CTAs |
| Security headers | **4/10** | No HSTS, CSP, X-Frame-Options or Referrer-Policy seen; robots.txt reveals internal route names |

**The 5 highest-ROI fixes**
1. Add **named human authors and editors** (Person schema, bio pages, LinkedIn `sameAs`) to every guide and service page. This is the biggest E-E-A-T and LLM-citation lift.
2. Show **"From $X" prices on packages**. LLMs and buyers both prefer sites that state prices. You already do this for ghostwriting ($7 to $20 per page); do it for Foundation, Prestige and Imperial too.
3. Add **review count and Google Business Profile** to `sameAs`, plus real **case studies** (book cover, author, outcome).
4. Give each of the 66 default-OG pages **a unique OG image**. This lifts social CTR and the previews in ChatGPT and Perplexity.
5. Ship the **redesigned homepage** in `/redesign` (section 9). It keeps every funnel and form contract you already use (`POST /inbound`) and adds a stronger hero, social proof and price anchors.

---

## 1. Site inventory (from sitemaps)

| Sitemap | URLs | Contents |
|---|---|---|
| `sitemap-money.xml` | 49 | Home, services (20 niche service pages), packages, about, contact, 15 tools and games, `/answers`, `/call-me` |
| `sitemap-blog.xml` | 43 | `/blog` plus 42 long-form guides |
| `sitemap-states.xml` | 5 | `/book-publishing/{delaware, new-jersey, new-york, pennsylvania, texas}` |
| `sitemap-community.xml` | 1 | `/community` ("The Zeal Authors Circle") |

**Stack detected:** custom Python app (FastAPI-style routes; `/docs` and `/openapi.json` correctly return 404), hosted on Railway behind **Cloudflare** (`server: cloudflare`, `CF-RAY`, gzip). A "Zeal Connector" WordPress plugin is referenced in code, so a WordPress site can also feed the same lead pipeline.

---

## 2. Technical SEO

### What's working
- **All 98 URLs return 200**; no redirect chains or 404s in the sitemaps.
- **Unique `<title>` and meta description on every page** (0 duplicates). Lengths are healthy; only 2 descriptions run long (179 characters, `/blog/book-editing-cost` and `/blog/editing-types-explained`).
- **Self-referencing canonical on every page**, `lang="en"`, `twitter:card=summary_large_image`.
- **Server response is about 0.3 to 0.6s** per HTML page. HTML weight is 18 to 125 KB gzipped-source, which is light.
- **Sitemap index with `lastmod`**, split by intent (money, blog, states, community). This is excellent practice.
- `robots.txt` blocks all private and admin surfaces and allows everything public.

### Issues and fixes
| # | Issue | Impact | Fix |
|---|---|---|---|
| T1 | **66 of 98 pages use the same OG image** (`zeal-default.png`) | Lower CTR from social, WhatsApp and LLM link previews | Auto-generate per-page OG images (title + category + brand), e.g. a `/og/{slug}.png` endpoint |
| T2 | **One image without `alt` on almost every page** (likely the logo or decorative art); 18 on `/blog` | Accessibility and image SEO | Add `alt="Zeal Publishers"` to the logo; use `alt=""` plus `aria-hidden` for decorative art; give blog cards alt text |
| T3 | **No security headers** (HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy) | Trust signals; clickjacking risk; some audit tools penalise | Add them in Cloudflare Transform Rules or app middleware |
| T4 | **`robots.txt` lists internal route names** (`/ceo`, `/hq`, `/calllist`, `/scrape`, `/enrich`, `/outreach/`, `/vapi/`, `/channel.csv` …) | Information disclosure: it maps your internal tooling for competitors and attackers. It doesn't stop crawlers, because those routes are protected by auth anyway | Put all private tools under one prefix (e.g. `/app/`) and disallow only that; make sure every one requires auth and sends `X-Robots-Tag: noindex` |
| T5 | `/answers` has **no JSON-LD at all**, and `/book-title-generator` lacks `WebApplication` | Missed rich-result and LLM context | Add `FAQPage` to `/answers` and `WebApplication` to the title generator |
| T6 | `WebSite` schema has no `SearchAction` and no `publisher` link | Minor | Add `publisher: {"@id": "#org"}` (and SearchAction if site search exists) |
| T7 | Service pages have no `BreadcrumbList` (only some do) | Breadcrumb rich results | Add Home › Services › {Service} to all 20 service pages |
| T8 | Blog `datePublished` equals `dateModified` | Freshness signals | Update `dateModified` when guides are refreshed (they're dated "2026"; refresh in January for 2027) |

---

## 3. On-page SEO and keyword mapping

### Strong pages
- `/ghostwriting-services` (3,745 words, Service, WebApplication, FAQ, Breadcrumb): the flagship. It's well built.
- `/book-royalty-calculator` (2,194 words), `/book-cover-size-calculator`, and `/ghostwriter-cost-calculator`: tools like these earn links and rank for high-intent "calculator" queries.
- The 5 state guides (2,500 to 2,800 words each) are genuinely useful local content, not doorway pages.

### Issues
| # | Issue | Fix |
|---|---|---|
| O1 | Several H1s are **slogans without the keyword**: `/services` "Everything your book needs, under one roof.", `/packages` "Three packages. One standard.", `/ghostwriter-for-founders-ceos` "Your book, in your voice…" | Keep the slogan as a tagline, but make the H1 carry the query, e.g. "Book Publishing Services: Everything Your Book Needs, Under One Roof" |
| O2 | Homepage H1 "We Write, Publish & Market Your Book" doesn't contain "book publishing company" or "ghostwriting" | "Book Publishing & Ghostwriting Company: We Write, Publish & Market Your Book" (or keep the H1 and put the keyword in the eyebrow) |
| O3 | **Possible cannibalisation**: `/ghostwriting-services`, `/ghostwriter-cost-calculator`, `/blog/ghostwriter-cost` and `/do-i-need-a-ghostwriter` all target "ghostwriter cost" | Give each one intent: service = "hire", calculator = "calculator", blog = "how much does a ghostwriter cost", do-I-need = "should I". Cross-link with exact anchors |
| O4 | Same with `/self-publishing-services`, `/blog/self-publishing-cost`, `/blog/cost-to-publish-a-book` and `/publishing-cost-estimator` | As above; consider merging the two cost blogs into one stronger page with a 301 |
| O5 | Blogs average **1.7 external citation links** each, though `llms.txt` promises "official sources" | Cite KDP, ACX, the U.S. Copyright Office, Bowker and the IngramSpark help pages inline. Citations raise both E-E-A-T and LLM trust |
| O6 | **No visible byline or author** on guides (schema author = Organization) | See section 5 |

### Content gaps (keywords worth pages)
- "book publishing companies for first-time authors", "**hybrid publishing** vs self-publishing", "how much does it cost to self-publish a children's book", "**ghostwriter for a memoir cost**", "**book publishing near me**" (+ NJ cities: Freehold, Princeton, Newark, Jersey City)
- "**Christian book publishing**" (two blog posts exist, but there's no service page; the code mentions "Christian pages")
- "**scam publishing companies / how to spot a vanity publisher**". This is a high-trust, high-link topic in a niche full of scam complaints, and it positions Zeal as the honest choice.
- Comparison pages: "Zeal vs IngramSpark vs KDP direct", "Zeal vs Reedsy", "best ghostwriting services 2027"
- More state pages: **California, Florida, Illinois, Georgia, North Carolina, Ohio, Massachusetts, Virginia, Maryland, Connecticut** (keep the same real-local-research quality)

---

## 4. Structured data (schema.org)

| Page type | Present | Missing / recommended |
|---|---|---|
| Sitewide | `Organization` + `ProfessionalService` with address, phone, email, `sameAs` (FB, IG, LinkedIn), `knowsAbout` | `geo` (lat/lng), `openingHoursSpecification`, `priceRange`, `foundingDate`, `founder` (Person), `numberOfEmployees`, `hasOfferCatalog`; add **Google Business Profile URL**, YouTube, X, Goodreads and Crunchbase to `sameAs` |
| Home | `WebSite` | `publisher`; `FAQPage` for the 9 homepage FAQs (they're on-page but not marked up) |
| Service pages | `Service` + `FAQPage` | `offers` (`priceSpecification` "from $X"), `BreadcrumbList`, `provider` everywhere |
| Packages | `BreadcrumbList` only | `OfferCatalog` with three `Offer`s (Foundation, Prestige, Imperial) |
| Blog | `Article` + `FAQPage` | `author` → **Person**, `image`, `wordCount`, `about`, `citation`; switch to `BlogPosting` |
| Tools | `WebApplication` / `VideoGame` + FAQ | `offers: {price: 0}`, `applicationCategory` |
| State guides | `Article` + FAQ + Breadcrumb | `spatialCoverage` (State) |
| Reviews | **None** (5.0 Google rating shown on page) | Google doesn't award star rich results for self-served LocalBusiness reviews, so the priority is visible proof: show the **review count** and link to GBP. Mark individual reviews as `Review` on case-study pages only |

---

## 5. E-E-A-T (Experience, Expertise, Authority, Trust): the biggest gap

For YMYL-adjacent purchases ($1,000 to $10,000+ services), Google's quality raters and LLMs both look for **who** is behind the advice.

**Currently missing:**
- No named authors or editors anywhere. The reviews mention **Mike Wolford** and **Sam Taylor**, but they have no profiles on the site.
- No team or about-the-people page. `/about` is 683 words with no founder, no year founded and no headcount.
- **No portfolio or case studies.** There are no book covers, author names, Amazon links or outcomes. In this niche that is the #1 thing prospects look for, because the category is full of scam complaints.
- No review count shown beside "5.0 on Google".
- No third-party trust badges: BBB, Trustpilot, Clutch, Reedsy, the Alliance of Independent Authors (ALLi) "Partner member" vetting, or the IBPA (Independent Book Publishers Association) membership.

**Fix plan**
1. Create `/team` with 4 to 8 real people (photo, role, years, books worked on, LinkedIn). Add `Person` schema and link it from every Article's `author` and `reviewedBy`.
2. Create `/portfolio`, a gallery of real covers with links to Amazon/B&N listings and one-line outcomes, and 5+ long-form `/case-studies/{author}` pages.
3. Expand `/about` to 1,200+ words: founding story, founder, year, mission, process guarantees, "What we will never do" (already partly in llms.txt), and press.
4. Show "**5.0 ★ from N Google reviews**" with a live count, and embed the GBP review link.
5. Apply for **ALLi Partner** vetting and IBPA membership. ALLi's watchdog list is something authors check, and LLMs often cite it when asked "is X publisher legit?".

---

## 6. AEO (Answer Engine Optimisation): featured snippets, People Also Ask, voice

**Strengths:** answer-first phrasing ("Zeal ghostwriting is $7 to $20 per manuscript page"), FAQPage on 80+ pages, HowTo on `/how-it-works`, `/answers` hub, and dated "2026" titles.

**Improvements**
- Open every guide with a **40 to 60 word "Short answer" box** under the H1. It's the exact snippet length Google lifts, and it makes the page easy for LLMs to quote.
- Use **comparison tables** (HTML `<table>`, not images) in cost and platform guides. Google surfaces them as table snippets.
- Turn `/answers` into a real **Q&A hub**: 50 to 100 questions grouped by stage, each answered in 2 to 3 sentences, linked to the deep guide, with `FAQPage` schema.
- Mark up the **homepage FAQ** (9 questions) with `FAQPage`. It's currently unmarked.
- Add `speakable` to short-answer blocks for voice assistants.
- Aim for **"People Also Ask" phrasing** in H2s: "How much does it cost to self-publish a book?", "Is ghostwriting legal?", "Do I keep my rights?"

---

## 7. GEO and LLM visibility (ChatGPT, Perplexity, Claude, Gemini, AI Overviews)

### Already excellent
- **`/llms.txt` exists** and is well written: services, exact prices, what you don't promise, who you serve, key URLs, guides and local guides.
- **robots.txt explicitly allows** GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, ClaudeBot, Claude-SearchBot, Claude-User, anthropic-ai, Applebot(-Extended) and Google-Extended.
- **Plain-text prices and honest disclaimers** ("We do not guarantee bestseller status… never buy or write reviews"). LLMs strongly prefer quoting such specific, verifiable facts.
- Live chat and voice AI assistant on-site (`chat.js`, `chat-voice.js`, `/vapi/`).

### Gaps and actions
| # | Action | Why |
|---|---|---|
| G1 | Publish **`/llms-full.txt`** (currently 404): the full text of key service pages and top 15 guides in Markdown | Some AI agents ingest the full file instead of following links |
| G2 | **Off-site entity corroboration**: a consistent NAP (name, address, phone) and description on Google Business Profile, Bing Places, Apple Business Connect, Crunchbase, LinkedIn, Clutch, Trustpilot, BBB, Reedsy, Goodreads, Yelp | LLMs decide "is this a real, reputable company?" from multiple independent sources, not from your own site |
| G3 | Get **mentioned in third-party listicles** ("best self-publishing companies 2027", "best ghostwriting services") through PR and outreach. Your own `/blog/best-self-publishing-companies-2026` doesn't count as third-party | Perplexity and AI Overviews cite listicles heavily |
| G4 | **Reddit and Quora presence**: helpful, disclosed answers in r/selfpublish, r/writing and r/KDP from a named staff account | Reddit is one of the most-cited sources in ChatGPT and Perplexity answers |
| G5 | **Original data**: publish an annual "Self-Publishing Cost Report 2027" built on your calculators' anonymised aggregates | Unique statistics are what LLMs quote and journalists link to |
| G6 | **Wikidata item** for Zeal Publishers (once notability exists via press) | Entity grounding for Gemini and Google KG |
| G7 | **Brand-query defence**: a page answering "Is Zeal Publishers legit?" with registration, address, reviews, policies and refund terms | Prospects and LLMs will ask this exact question |
| G8 | **YouTube**: short videos per guide and per tool | Gemini and AI Overviews cite YouTube; currently there's no YouTube in `sameAs` |
| G9 | Track **AI referrals**: segment `chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com` and `copilot.microsoft.com` in GA4 and in Lead HQ attribution (they arrive as `referrer`) | Measure what GEO work produces |

### Prompt tests to run monthly (in ChatGPT, Perplexity, Gemini, Claude)
- "best ghostwriting company for a CEO book in the US"
- "how much does a ghostwriter cost per page"
- "book publishing company in New Jersey"
- "is Zeal Publishers legit"
- "self-publishing services that let me keep 100% rights"

Log whether Zeal is mentioned or cited, and the position, in a sheet. That's your GEO KPI.

---

## 8. Lead funnels and connectors: full inventory

### 8.1 Lead-capture entry points (all post to the first-party `POST /inbound` endpoint)
| # | Funnel | Where | Fields | `form_type` / notes |
|---|---|---|---|---|
| 1 | **Consultation form** | Homepage bottom and other pages | name, phone (+country code), email (optional), message | `form_type` hidden + `page` |
| 2 | **Full contact form** | `/contact` | name, phone, email, **book_stage**, **service**, message | Best-qualified lead |
| 3 | **"Call me now" strip** | Sitewide (`callnow-strip.js`) | name, phone, honeypot `website` | `call_now`, **lead score 99**, JSON fetch |
| 4 | **Call-me page** | `/call-me` | name, phone | Paid-traffic landing page |
| 5 | **Lead-magnet forms** | `/do-i-need-a-ghostwriter` and the other 5 "question" pages | name, phone, email + hidden `magnet`, `segment` | Content upgrade |
| 6 | **Ghostwriting Plan** (4-tap quiz) | `/ghostwriting-services` | name, phone, email, `have` | Quiz → quote |
| 7 | **Ghostwriter cost calculator** | `/ghostwriter-cost-calculator` | name, phone, email | Results gate |
| 8 | **AI Book Check** | `/ai-book-check` | + `stage` | Results gate |
| 9 | **Audiobook calculator** | `/audiobook-cost-calculator` | + `stage` | Results gate |
| 10 | **Royalty calculator** | `/book-royalty-calculator` | + `need`, `timing` | Qualifies urgency |
| 11 | **Red Pen** daily game | `/red-pen` | + stage, word count | Engagement → lead |
| 12 | **First Line** puzzle | `/first-line` | + stage, words, first_line | Engagement → lead |
| 13 | **Authority Score**, **Draft to Shelf**, **Cover size calculator**, **Publishing cost estimator**, **Free manuscript review**, **Manuscript health check**, **Write first chapter**, **Title generator** | Tools hub | Tool-specific | AI-powered magnets |
| 14 | **Live chat + AI assistant** | Sitewide ("Talk to our assistant") | conversational | Posts to `/chat/api/lead`; events `chat_open`, `chat_message`, `chat_lead` |
| 15 | **Voice AI** ("Talk to our AI") | Sitewide | voice | `voice_start`, `voice_turn`; `/vapi/` = **Vapi** voice agent |
| 16 | **Click-to-call** | Header, mobile bar, footer, tools | `tel:+16094934557` | `phone_click` event |
| 17 | **WhatsApp** | Only when a number is configured; **currently not visible** | `wa.me` | `whatsapp_click` event, wired but unused |
| 18 | **Authors Circle community** | `/community` | name, email, phone, goal (+ honeypot) | `/community/join`, `/community/signin` |
| 19 | **Book-a-call reservation** | `/book-a-call/reserve` (blocked in robots) | — | Internal scheduler |

### 8.2 Connectors and integrations
| Connector | Evidence | Purpose |
|---|---|---|
| **Google tag (GA4 → Google Ads)** | `gtag/js?id=GT-PL9TRDJB` | Events: `generate_lead`, `phone_click`, `whatsapp_click`, `chat_*`, `voice_*` |
| **First-party attribution** (`zeal-capture.js`) | Cookies `zeal_vid` (visitor id) and `zeal_attr` (first-touch UTM, gclid, fbclid, referrer, landing page), 365 days | Injected as hidden fields into **every** form |
| **First-party page-view counter** | `POST /t/v` beacon, respects Do Not Track | Feeds **"Lead HQ"** conversion-by-page |
| **Lead HQ / CRM** (in-house) | `/hq`, `/lead/`, `/inbound`, `/calllist`, `/activity/` | Lead store, scoring, call list |
| **Vapi** (voice AI) | `/vapi/` | AI phone/voice agent |
| **Outreach / enrichment / scraping tools** | `/outreach/`, `/enrich`, `/scrape`, `/verify`, `/import`, `/jobs` | Outbound prospecting pipeline |
| **Webhooks** | `/webhooks/` | Inbound integrations |
| **WordPress "Zeal Connector" plugin** | Comment in `zeal-capture.js` | Lets a WP site use the same lead pipeline |
| **Instagram attribution** | UA sniffing + `window.ZEAL_FIRST_TOUCH` + `/start` bio link | Credits IG in-app traffic correctly |
| **Cloudflare** | Response headers | CDN, DNS, WAF |
| **Social profiles** | Facebook, Instagram, LinkedIn; Google Maps link | Entity + traffic |

### 8.3 What's missing from the funnel stack
1. **No Meta Pixel or Conversions API.** `fbclid` is captured, but Meta Ads can't optimise without the Pixel/CAPI. Add the server-side CAPI from `/inbound`.
2. **No LinkedIn Insight Tag.** The founder/CEO ghostwriting audience lives on LinkedIn.
3. **No Microsoft Clarity or Hotjar.** Heatmaps and session replays would show where the long homepage loses people. Clarity is free.
4. **No calendar self-booking** (Calendly or Cal.com) visible. Many prospects prefer picking a slot to waiting for a callback.
5. **No email nurture / ESP** visible (Mailchimp, Brevo, ConvertKit). Tool users who don't book a call should get a 5-email sequence.
6. **WhatsApp is wired but switched off.** Turn it on; it converts strongly for US 35+ and international authors.
7. **No exit-intent offer.** One gentle exit-intent ("Get your free publishing cost estimate") on service pages.
8. **Google Ads enhanced conversions** for leads: hash email and phone in `generate_lead`.
9. **Offline conversion import.** Send "qualified" and "won" stages from Lead HQ back to Google Ads with `gclid`, so Ads bids on revenue, not form fills.

---

## 9. Design and CRO review of the current homepage

**Good:** the "Where is your book right now?" stage selector is a great segmentation funnel. Other strengths are the editorial "book house" concept, the Google review quotes, the clear 4 guarantees, and the sticky mobile call bar.

**Problems**
- The hero has **no product visual or proof above the fold**: no rating, no covers, no number of books published.
- **No prices on packages.** "Talk to a Publisher" for all three tiers creates friction and lets competitors anchor.
- **Too many equal-weight CTAs** (book call, call, call-me strip, chat, assistant, consultation form, tool links), so there's no visual hierarchy.
- The reviews section shows 5 quotes but **no count, photos or book covers**.
- **No portfolio or "books we've published" strip.** This is the biggest trust gap for this niche.
- Long page with similar section patterns; the editorial Roman numerals (I to V) are charming but low-contrast for scanners.

A full new homepage design addressing all of this is in **`/redesign/index.html`**. It:
- keeps your form contract (`POST /inbound`, the same field names plus `form_type`, `page`, honeypot), so it plugs into Lead HQ and `zeal-capture.js` unchanged;
- adds a proof bar (rating, books, rights, timeline), a covers wall, price anchors ("from $X", placeholders to fill), a comparison table, a team/E-E-A-T block, case-study cards, an expanded FAQ with `FAQPage` schema, full Organization/Service/OfferCatalog JSON-LD and a sticky mobile CTA;
- is responsive, accessible (skip link, focus styles, reduced-motion), and light (no framework; one HTML file).

---

## 10. 90-day roadmap

| Weeks | Work | Owner |
|---|---|---|
| 1–2 | Security headers; OG images; alt text; homepage FAQ schema; `/answers` schema; H1 keyword fixes; GBP in `sameAs` | Dev |
| 1–2 | Install Clarity, Meta Pixel + CAPI, LinkedIn Insight; enable WhatsApp; enhanced conversions | Marketing/Dev |
| 2–4 | Launch the **new homepage**; add package "from" prices; add review count | Design/Dev |
| 3–6 | `/team`, `/portfolio`, 5 case studies, expanded `/about`; Person schema on all guides | Content |
| 4–8 | 10 new state guides; Christian publishing service page; "how to spot a publishing scam"; 3 comparison pages | Content |
| 4–12 | Citations (GBP, Bing, Apple, Clutch, Trustpilot, BBB, Crunchbase, Reedsy); ALLi/IBPA applications | Marketing |
| 6–12 | Reddit/Quora program; YouTube shorts per guide; "Self-Publishing Cost Report 2027" with PR outreach | Marketing |
| Monthly | LLM prompt-test log; GA4 AI-referrer report; refresh top-10 guides' `dateModified` | Marketing |

**KPIs:** organic sessions, non-brand clicks (GSC), AI-referrer sessions, LLM mention rate (prompt log), `generate_lead` by funnel, lead→call→won rate in Lead HQ, cost per won client by channel.
