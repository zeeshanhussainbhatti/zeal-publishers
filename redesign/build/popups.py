"""3D pop-up books for the local (state) guides.

Each state gets three paper layers (back, landmark, front) that stand up out of
an open book. Drawn as inline SVG in the brand palette, so there are no images
to download. Used by build.py: popup_book(slug).
"""

GOLD, GOLD2, IVORY, PAPER, INK, INK3, MUTED = "#c9a24a", "#e6c97f", "#f8f3ea", "#efe6d6", "#0d1322", "#1e2843", "#a8b0c6"

def _svg(body, vb="0 0 300 210"):
    return f'<svg viewBox="{vb}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">{body}</svg>'

SUN = f'<circle cx="230" cy="70" r="34" fill="{GOLD2}" opacity=".9"/><circle cx="230" cy="70" r="48" fill="{GOLD2}" opacity=".18"/>'
HILLS = f'<path d="M0 170 Q60 120 120 150 T240 140 T300 150 V210 H0Z" fill="{INK3}"/>'

STATES = {
    "new-jersey": {
        "name": "New Jersey", "nick": "The Garden State", "landmark": "A Jersey Shore lighthouse",
        "back": SUN + f'<path d="M0 175 Q50 150 100 168 T200 160 T300 170 V210 H0Z" fill="{INK3}"/>',
        "mid": (  # striped lighthouse with lantern and beam
            f'<path d="M150 46 L250 20 L250 72 Z" fill="{GOLD2}" opacity=".35"/>'
            f'<path d="M134 200 L141 70 L159 70 L166 200 Z" fill="{IVORY}"/>'
            f'<path d="M136.5 160 L163.5 160 L165 185 L135 185 Z M139 110 L161 110 L162 135 L138 135 Z" fill="#b8382c"/>'
            f'<rect x="138" y="56" width="24" height="14" rx="2" fill="{GOLD2}"/>'
            f'<path d="M134 56 L150 40 L166 56 Z" fill="{INK}"/><rect x="132" y="68" width="36" height="4" fill="{INK}"/>'
            f'<rect x="120" y="192" width="60" height="10" fill="{INK3}"/>'),
        "front": (f'<path d="M0 190 Q25 178 50 190 T100 190 T150 190 T200 190 T250 190 T300 190 V210 H0Z" fill="#2a4a7a"/>'
                  f'<path d="M0 198 Q25 188 50 198 T100 198 T150 198 T200 198 T250 198 T300 198 V210 H0Z" fill="#3c6aa8"/>'
                  f'<path d="M20 186 q8-8 16 0 M250 182 q8-8 16 0" stroke="{IVORY}" stroke-width="2" fill="none"/>'),
    },
    "new-york": {
        "name": "New York", "nick": "The Empire State", "landmark": "The Manhattan skyline",
        "back": f'<circle cx="70" cy="60" r="26" fill="{GOLD2}" opacity=".85"/>'
                + "".join(f'<rect x="{x}" y="{y}" width="{w}" height="{210-y}" fill="{INK3}"/>' for x, y, w in
                          [(0, 120, 30), (32, 100, 26), (60, 130, 22), (190, 110, 28), (220, 92, 24), (246, 125, 30), (278, 105, 22)]),
        "mid": (  # Empire State Building with setbacks and spire, plus neighbours
            f'<rect x="96" y="130" width="34" height="80" fill="#2a3a63"/><rect x="172" y="118" width="38" height="92" fill="#2a3a63"/>'
            f'<path d="M128 210 V112 H134 V92 H140 V70 H145 V52 H147 V24 H149 V52 H151 V70 H156 V92 H162 V112 H168 V210 Z" fill="{IVORY}"/>'
            + "".join(f'<rect x="{x}" y="{y}" width="3" height="5" fill="{GOLD}"/>' for x in (138, 146, 154) for y in (100, 120, 140, 160, 180))
            + f'<circle cx="148" cy="22" r="2.5" fill="{GOLD2}"/>'),
        "front": f'<path d="M0 192 Q40 186 80 192 T160 192 T240 192 T300 190 V210 H0Z" fill="#2a4a7a"/>'
                 f'<path d="M30 196 h40 M150 200 h50 M230 197 h30" stroke="{GOLD2}" stroke-width="2" opacity=".7"/>',
    },
    "pennsylvania": {
        "name": "Pennsylvania", "nick": "The Keystone State", "landmark": "The Liberty Bell",
        "back": (HILLS +  # Independence Hall tower silhouette
                 f'<path d="M190 210 V120 H200 V96 H206 V80 H212 V58 L215 40 L218 58 V80 H224 V96 H230 V120 H240 V210 Z" fill="{INK3}"/>'
                 f'<rect x="150" y="150" width="140" height="60" fill="{INK3}"/>'),
        "mid": (  # yoke + bell with crack
            f'<rect x="96" y="54" width="108" height="14" rx="3" fill="#7a5a2a"/><rect x="146" y="44" width="8" height="12" fill="#7a5a2a"/>'
            f'<path d="M120 68 C118 120 108 150 98 168 H202 C192 150 182 120 180 68 Z" fill="{GOLD}"/>'
            f'<path d="M98 168 H202 V176 H98 Z" fill="#9c7a2c"/>'
            f'<path d="M150 72 L146 96 L152 112 L145 132 L151 150 L147 168" stroke="{INK}" stroke-width="2.4" fill="none"/>'
            f'<rect x="96" y="176" width="108" height="26" rx="2" fill="#5a4220"/>'),
        "front": (f'<path d="M0 200 H300 V210 H0Z" fill="{INK3}"/>'
                  f'<path d="M24 200 V176 L40 162 L56 176 V200Z M244 200 V176 L260 162 L276 176 V200Z" fill="#2a3a63"/>'),
    },
    "delaware": {
        "name": "Delaware", "nick": "The First State", "landmark": "The Delaware Memorial Bridge",
        "back": SUN + f'<path d="M0 180 Q80 168 150 176 T300 172 V210 H0Z" fill="{INK3}"/>',
        "mid": (  # twin suspension spans
            "".join(f'<rect x="{x}" y="70" width="7" height="120" fill="{IVORY}"/><rect x="{x - 3}" y="96" width="13" height="4" fill="{IVORY}"/>' for x in (70, 222))
            + f'<path d="M0 150 Q36 150 73 72 Q150 168 225 72 Q262 150 300 150" stroke="{GOLD2}" stroke-width="3" fill="none"/>'
            + "".join(f'<line x1="{x}" y1="{y}" x2="{x}" y2="160" stroke="{GOLD2}" stroke-width="1.2"/>' for x, y in
                      [(20, 150), (40, 140), (56, 118), (95, 98), (115, 118), (135, 128), (150, 130), (165, 128), (185, 118), (205, 98), (244, 118), (262, 140), (282, 150)])
            + f'<rect x="0" y="158" width="300" height="7" fill="{IVORY}"/>'),
        "front": f'<path d="M0 186 Q50 180 100 186 T200 186 T300 186 V210 H0Z" fill="#2a4a7a"/>'
                 f'<path d="M0 196 Q50 190 100 196 T200 196 T300 196 V210 H0Z" fill="#3c6aa8"/>',
    },
    "texas": {
        "name": "Texas", "nick": "The Lone Star State", "landmark": "The Alamo",
        "back": (f'<path d="M232 34 l8.8 18 19.8 2.9 -14.3 13.9 3.4 19.7 -17.7-9.3 -17.7 9.3 3.4-19.7 -14.3-13.9 19.8-2.9z" fill="{GOLD2}"/>'
                 f'<path d="M0 182 L40 150 L80 176 L130 140 L180 178 L240 150 L300 176 V210 H0Z" fill="{INK3}"/>'),
        "mid": (  # Alamo facade with its curved parapet
            f'<path d="M70 210 V118 H118 C118 100 128 88 140 84 C146 70 154 70 160 84 C172 88 182 100 182 118 H230 V210 Z" fill="#e8d6b0"/>'
            f'<path d="M136 210 V160 a14 14 0 0 1 28 0 V210Z" fill="{INK}"/>'
            f'<rect x="92" y="140" width="14" height="22" rx="7" fill="#8a7350"/><rect x="194" y="140" width="14" height="22" rx="7" fill="#8a7350"/>'
            f'<rect x="92" y="176" width="14" height="22" rx="7" fill="#8a7350"/><rect x="194" y="176" width="14" height="22" rx="7" fill="#8a7350"/>'
            f'<rect x="142" y="104" width="16" height="16" rx="8" fill="#8a7350"/>'),
        "front": (f'<path d="M0 200 H300 V210 H0Z" fill="#7a5a2a"/>'
                  f'<path d="M30 200 V168 a6 6 0 0 1 12 0 V200 M30 184 h-8 v-10 a4 4 0 0 1 8 0 M42 180 h8 v-8 a4 4 0 0 0 -8 0" fill="#3f6b4a" stroke="#3f6b4a" stroke-width="2"/>'
                  f'<path d="M262 200 V174 a5 5 0 0 1 10 0 V200 M262 188 h-7 v-8 a3.5 3.5 0 0 1 7 0" fill="#3f6b4a" stroke="#3f6b4a" stroke-width="2"/>'),
    },
}

def popup_book(slug):
    s = STATES.get(slug)
    if not s:
        return ""
    layers = "".join(f'<div class="pu-layer pu-{k}">{_svg(s[k])}</div>' for k in ("back", "mid", "front"))
    return f"""<div class="popup" data-popup role="img" aria-label="Pop-up book: {s['landmark']}, {s['name']}">
  <div class="pu-tilt">
    <div class="pu-book">
      <div class="pu-page pu-left"></div>
      <div class="pu-page pu-right"></div>
      {layers}
    </div>
  </div>
  <div class="pu-label"><b>{s['name']}</b> &middot; {s['nick']}<span>{s['landmark']}</span></div>
</div>"""


# ---------------------------------------------------------------- real photos (current design)
import html as _html, json as _json, os as _os
_PHOTOS = _json.load(open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "templates", "place_photos.json"), encoding="utf-8"))
_ABBR = {"new-jersey": "NJ", "new-york": "NY", "pennsylvania": "PA", "delaware": "DE", "texas": "TX"}
_PIN = {"new-jersey": "Long Beach Island, NJ", "new-york": "New York Harbor, NY", "pennsylvania": "Philadelphia, PA",
        "delaware": "New Castle, DE", "texas": "San Antonio, TX"}

def _credit(c):
    e = _html.escape
    who = e(c["artist"] or "Unknown")
    lic = e(c["license"])
    return f'<a href="{e(c["page"])}" target="_blank" rel="noopener">{e(c["caption"].split(",")[0])}</a>: {who}, {lic}'

def place_photos(slug):
    s, ph = STATES.get(slug), _PHOTOS.get(slug)
    if not s or not ph:
        return ""
    e = _html.escape
    a, b = ph[0], ph[1]
    credits = " &middot; ".join(_credit(c) for c in ph)
    return f"""<div class="place" data-popup>
  <div class="pl-scene" data-tilt>
    <figure class="pl-card pl-b"><img src="{b['file']}" alt="{e(b['caption'])}" width="560" height="420" loading="lazy"><figcaption>{e(b['caption'])}</figcaption></figure>
    <figure class="pl-card pl-a"><img src="{a['file']}" alt="{e(a['caption'])}" width="640" height="800" fetchpriority="high"><figcaption>{e(a['caption'])}</figcaption></figure>
    <div class="pl-pin"><svg><use href="#i-pin"/></svg>{e(_PIN[slug])}</div>
    <div class="pl-stamp" aria-hidden="true"><span class="pl-st-k">Local guide &middot; 2026</span><b>{_ABBR[slug]}</b><span class="pl-st-n">{e(s['name'])}</span><span class="pl-st-s">{e(s['nick'])}</span></div>
  </div>
  <p class="pl-credit">Photos via Wikimedia Commons: {credits}</p>
</div>"""
