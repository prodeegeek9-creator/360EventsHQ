#!/usr/bin/env python3
"""Build the 360EventsHQ static site.

Each page's own content lives in src/pages/<name>.html. This script wraps it
with the shared <head>, header/navigation, footer (or demo banner), expands
icon placeholders into inline SVG, and writes <name>.html to the repo root.
The generated HTML is what gets deployed: there is no runtime build step.

    python3 scripts/build.py              # build every page
    python3 scripts/build.py index pricing
    python3 scripts/build.py --check      # exit 1 if any built page is stale
    python3 scripts/build.py --dist       # build, then copy only the public
                                          # files into dist/ (to deploy that)

Icon placeholders: {{i:name}}, {{i:name:size}}, {{i:name:size:opt,opt}}
  name   a Lucide icon (https://lucide.dev/icons), read from src/icons/<name>.svg
  size   width/height in px (default 18)
  opts   fill | sw<stroke-width> | c=<extra class> | label=<accessible name>
Icons are decorative (aria-hidden) unless label= is given. To add an icon that
is not in src/icons yet, download lucide-static and run with
LUCIDE_ICONS=/path/to/lucide-static/icons; missing icons are copied in.
"""
import base64
import functools
import hashlib
import html
import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src' / 'pages'
ICONS = ROOT / 'src' / 'icons'
OUT = ROOT

# Public origin used for canonical URLs, Open Graph tags and the sitemap.
BASE = 'https://360eventshq.com'

# Where "Log in" should go once the product app is live. While it is None the
# navigation shows a "Live demo" link to the sample dashboard instead.
APP_LOGIN_URL = None

# The Supabase project that stores free-trial requests from get-started.html
# (see "Sign-ups" in README.md). SUPABASE_URL is the project URL, such as
# https://abcdefghijklmnop.supabase.co, and SUPABASE_KEY its publishable key
# (sb_publishable_..., or the legacy anon key). Both end up in the page and are
# public by design: the database rules in supabase/migrations decide what
# visitors can do. Never use the secret or service_role key; the build refuses
# it. Add SUPABASE_URL to connect-src in _headers too (the build checks).
# While SUPABASE_URL is empty, submitting the form opens the visitor's email
# app instead, addressed to CONTACT_EMAIL in assets/js/site.js.
SUPABASE_URL = ''
SUPABASE_KEY = ''

# ---------------------------------------------------------------- icons
_icon_cache = {}
ALIASES = {'home': 'house', 'bar-chart-2': 'chart-column', 'help-circle': 'circle-help'}


def icon_inner(name):
    name = ALIASES.get(name, name)
    if name not in _icon_cache:
        path = ICONS / f'{name}.svg'
        if not path.exists():
            lucide = os.environ.get('LUCIDE_ICONS')
            if lucide and (Path(lucide) / f'{name}.svg').exists():
                shutil.copy(Path(lucide) / f'{name}.svg', path)
            else:
                raise SystemExit(f'icon "{name}" not found in src/icons (set LUCIDE_ICONS to copy it in)')
        raw = path.read_text()
        raw = re.sub(r'<!--.*?-->', '', raw, flags=re.S).strip()
        inner = raw.split('>', 1)[1].rsplit('</svg>', 1)[0]
        inner = re.sub(r'\s*\n\s*', '', inner).replace(' />', '/>')
        _icon_cache[name] = inner
    return _icon_cache[name]


def icon(name, size='18', opts=()):
    cls = 'icon'
    fill = 'none'
    sw = '2'
    label = None
    for o in opts:
        if o == 'fill':
            fill = 'currentColor'
        elif o.startswith('sw'):
            sw = o[2:]
        elif o.startswith('c='):
            cls += ' ' + o[2:]
        elif o.startswith('label='):
            label = o[6:]
    a11y = f'role="img" aria-label="{html.escape(label)}"' if label else 'aria-hidden="true"'
    return (f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 24 24" '
            f'fill="{fill}" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" '
            f'stroke-linejoin="round" {a11y} focusable="false">{icon_inner(name)}</svg>')


ICON_RE = re.compile(r'\{\{i:([a-z0-9-]+)(?::(\d+(?:\.\d+)?))?(?::([^}]*))?\}\}')


def expand_icons(text):
    def sub(m):
        opts = [o for o in (m.group(3) or '').split(',') if o]
        return icon(m.group(1), m.group(2) or '18', opts)
    return ICON_RE.sub(sub, text)


# ---------------------------------------------------------------- partials
FEATURES = [
    ('builder.html', 'Website Builder', 'layout-template'),
    ('marketplace.html', 'Vendor Marketplace', 'store'),
    ('dashboard.html', 'Event Management', 'layout-dashboard'),
    ('index.html#ticketing', 'Ticketing', 'ticket'),
    ('mobile.html', 'Mobile App', 'smartphone'),
]
SOLUTIONS = [
    ('planners.html', 'For Event Planners', 'clipboard-list'),
    ('marketplace.html#join-vendors', 'For Vendors', 'badge-check'),
    ('discover.html', 'For Guests', 'compass'),
]


TOP_LEVEL = {'pricing.html', 'marketplace.html'}


class Ctx:
    """The page being built: `page` is its own name, `section` the nav item it belongs to."""

    def __init__(self, page, section):
        self.page, self.section = page, section

    def cur(self, href):
        if href == f'{self.page}.html':
            return ' aria-current="page"'
        if href == f'{self.section}.html':
            return ' aria-current="true"'
        return ''


def brand(extra_cls=''):
    return (f'<a class="brand{extra_cls}" href="index.html" aria-label="360EventsHQ home">'
            '<span class="brand-mark" aria-hidden="true">360</span>'
            '<span class="brand-word" aria-hidden="true">EVENTS<span class="brand-hq">HQ</span></span></a>')


def dropdown(key, label, items, ctx):
    # pages with their own top-level link (Pricing, Marketplace) don't also light up a dropdown
    active = any(ctx.cur(h) for h, _, _ in items if h not in TOP_LEVEL)
    links = ''.join(
        f'<li><a href="{h}"{ctx.cur(h)}>{icon(ic, "17")}<span>{t}</span></a></li>' for h, t, ic in items)
    return (f'<li class="nav-dd" data-dropdown>'
            f'<button class="nav-dd-btn{" is-active" if active else ""}" type="button" aria-expanded="false" '
            f'aria-controls="dd-{key}">{label}{icon("chevron-down", "14", ["sw2.5", "c=nav-dd-chev"])}</button>'
            f'<ul class="nav-dd-menu" id="dd-{key}">{links}</ul></li>')


def mobile_group(key, label, items, ctx):
    links = ''.join(f'<li><a class="mob-link" href="{h}"{ctx.cur(h)}>{t}</a></li>' for h, t, _ in items)
    return (f'<li class="mob-section"><button class="mob-acc" type="button" aria-expanded="false" '
            f'aria-controls="mob-{key}">{label}{icon("chevron-down", "16", ["sw2.5", "c=mob-chev"])}</button>'
            f'<ul class="mob-sub" id="mob-{key}" hidden>{links}</ul></li>')


def login_link():
    if APP_LOGIN_URL:
        return APP_LOGIN_URL, 'Log in'
    return 'dashboard.html', 'Live demo'


def site_header(ctx, cta):
    login_href, login_text = login_link()
    return f'''<header class="site-header">
  <nav class="site-nav" aria-label="Main">
    {brand()}
    <ul class="nav-links">
      {dropdown('features', 'Features', FEATURES, ctx)}
      {dropdown('solutions', 'Solutions', SOLUTIONS, ctx)}
      <li><a class="nav-link" href="pricing.html"{ctx.cur('pricing.html')}>Pricing</a></li>
      <li><a class="nav-link" href="marketplace.html"{ctx.cur('marketplace.html')}>Marketplace</a></li>
    </ul>
    <div class="nav-actions">
      <a class="nav-login" href="{login_href}">{login_text}</a>
      <a class="btn btn-primary btn-sm nav-cta" href="{cta[0]}">{cta[1]}</a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-menu" aria-label="Open menu" data-menu-open>{icon('menu', '24', ['sw2.5'])}</button>
    </div>
  </nav>
</header>
<div class="mobile-menu" id="mobile-menu" hidden>
  <div class="mobile-menu-backdrop" data-menu-close></div>
  <div class="mobile-menu-panel" role="dialog" aria-modal="true" aria-label="Site menu">
    <div class="mobile-menu-head">
      {brand(' brand-sm')}
      <button class="mobile-menu-close" type="button" aria-label="Close menu" data-menu-close>{icon('x', '22', ['sw2.5'])}</button>
    </div>
    <nav aria-label="Mobile">
      <ul class="mob-list">
        {mobile_group('features', 'Features', FEATURES, ctx)}
        {mobile_group('solutions', 'Solutions', SOLUTIONS, ctx)}
        <li><a class="mob-top-link" href="pricing.html"{ctx.cur('pricing.html')}>Pricing</a></li>
        <li><a class="mob-top-link" href="marketplace.html"{ctx.cur('marketplace.html')}>Marketplace</a></li>
        <li><a class="mob-top-link" href="discover.html"{ctx.cur('discover.html')}>Find vendors &amp; planners</a></li>
      </ul>
    </nav>
    <div class="mobile-menu-actions">
      <a class="btn btn-ghost-dark btn-block" href="{login_href}">{login_text}</a>
      <a class="btn btn-primary btn-block" href="get-started.html">Get Started Free</a>
    </div>
  </div>
</div>'''


FOOTER_COLS = [
    ('Product', [
        ('builder.html', 'Website Builder'), ('marketplace.html', 'Vendor Marketplace'),
        ('dashboard.html', 'Event Management'), ('index.html#ticketing', 'Ticketing'),
        ('mobile.html', 'Mobile App'), ('pricing.html', 'Pricing')]),
    ('Solutions', [
        ('planners.html', 'For Event Planners'), ('marketplace.html#join-vendors', 'For Vendors'),
        ('discover.html', 'For Guests'), ('event.html', 'Sample Event Website')]),
    ('Company', [
        ('get-started.html', 'Get Started'), ('mailto:hello@360eventshq.com', 'hello@360eventshq.com'),
        ('mailto:sales@360eventshq.com', 'Talk to Sales')]),
]


def site_footer(ctx):
    cols = ''
    for title, links in FOOTER_COLS:
        lis = ''.join(f'<li><a href="{h}"{ctx.cur(h)}>{t}</a></li>' for h, t in links)
        cols += (f'<details class="footer-col" open data-footer-acc><summary><h2>{title}</h2>'
                 f'{icon("chevron-down", "16", ["sw2.5", "c=footer-chev"])}</summary><ul>{lis}</ul></details>')
    return f'''<footer class="site-footer">
  <div class="footer-grid">
    <div class="footer-brand">
      {brand(' brand-light')}
      <p>The complete event ecosystem for Africa — vendors, websites, ticketing and management in one place.</p>
    </div>
    {cols}
  </div>
  <div class="footer-bottom">
    <p>&copy; <span data-year>2026</span> 360EventsHQ. Plan. Connect. Celebrate.</p>
    <p class="footer-made">{icon('earth', '15')} Made in Africa</p>
  </div>
</footer>'''


def demo_banner(text, cta_href='get-started.html', cta='Create your free account'):
    return (f'<div class="demo-banner" role="note">{icon("info", "16")}'
            f'<span>{text}</span> <a href="{cta_href}">{cta} {icon("arrow-right", "14")}</a></div>')


# ---------------------------------------------------------------- sample vendors
# src/data/vendors.json feeds the marketplace cards ({{vendor-cards}}), the
# default vendor profile ({{v:...}} in vendor.html) and assets/js/vendors.js,
# which re-renders the profile for vendor.html?id=<vendor id>.
DATA = ROOT / 'src' / 'data' / 'vendors.json'


def esc(t):
    return html.escape(str(t), quote=True)


def load_vendors():
    return json.loads(DATA.read_text())['vendors']


def naira(n):
    return '₦' + f'{n:,}'


# ---------------------------------------------------------------- sample photos
# src/data/photos.json lists the sample photos, self-hosted in assets/img/photos
# as <name>-800.jpg (plus -1400.jpg for lightboxes and -cover.jpg for vendor
# covers), with the alt text used wherever each one appears. In pages:
#   {{photo:name}}             src, width, height and alt of <name>-800.jpg
#   {{photo:name:decorative}}  the same with alt="" (nearby text already says it)
#   {{photo-full:name}}        URL of <name>-1400.jpg, for a lightbox link
#   {{photo-alt:name}}         the alt text alone, e.g. for a lightbox caption
PHOTOS = ROOT / 'src' / 'data' / 'photos.json'
PHOTO_DIR = 'assets/img/photos'
_photos = {}


def photo_meta(name):
    if not _photos:
        _photos.update(json.loads(PHOTOS.read_text())['photos'])
    if name not in _photos:
        raise SystemExit(f'photo "{name}" is not listed in src/data/photos.json')
    return _photos[name]


def photo_src(name, size='800'):
    photo_meta(name)
    path = f'{PHOTO_DIR}/{name}-{size}.jpg'
    if not (ROOT / path).exists():
        raise SystemExit(f'missing {path}')
    return path


def jpeg_size(path):
    """(width, height) of a JPEG, read from its frame header."""
    data = (ROOT / path).read_bytes()
    i = 2
    while i + 9 < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker == 0xFF:  # fill byte
            i += 1
        elif marker == 0x01 or 0xD0 <= marker <= 0xD8:  # markers without a length
            i += 2
        elif 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):  # start of frame
            return int.from_bytes(data[i + 7:i + 9], 'big'), int.from_bytes(data[i + 5:i + 7], 'big')
        else:
            i += 2 + int.from_bytes(data[i + 2:i + 4], 'big')
    raise SystemExit(f'cannot read the size of {path}')


def photo_alt(name):
    return esc(photo_meta(name)['alt'])


def photo_attrs(name, decorative=False):
    src = photo_src(name)
    w, h = jpeg_size(src)
    return f'src="{src}" width="{w}" height="{h}" alt="{"" if decorative else photo_alt(name)}"'


def portfolio_item(name):
    src = photo_src(name)
    w, h = jpeg_size(src)
    return {'src': src, 'w': w, 'h': h, 'full': photo_src(name, '1400'), 'alt': photo_meta(name)['alt']}


def expand_photos(text):
    text = re.sub(r'\{\{photo:([a-z0-9-]+)(:decorative)?\}\}',
                  lambda m: photo_attrs(m.group(1), decorative=bool(m.group(2))), text)
    text = re.sub(r'\{\{photo-full:([a-z0-9-]+)\}\}', lambda m: photo_src(m.group(1), '1400'), text)
    return re.sub(r'\{\{photo-alt:([a-z0-9-]+)\}\}', lambda m: photo_alt(m.group(1)), text)


def vendor_card(v):
    unit = f'<small>{esc(v["unit"])}</small>' if v['unit'] else ''
    first = v['packages'][0]['price']
    return '\n'.join([
        f'<article class="vcard" data-vendor="{v["id"]}" data-name="{esc(v["name"])}" data-category="{v["category"]}" '
        f'data-category-label="{esc(v["categoryLabel"])}" data-city="{v["city"]}" data-city-label="{esc(v["cityLabel"])}" '
        f'data-price="{first}" data-rating="{v["rating"]}" data-reviews="{v["reviews"]}" data-tags="{esc(v["tags"])}">',
        '  <div class="vcard-media">',
        f'    <img {photo_attrs(v["image"])} loading="lazy" decoding="async">',
        '    <span class="chip vcard-cat">{{i:badge-check:13}} Verified</span>',
        '  </div>',
        f'  <button class="fav-btn" type="button" aria-pressed="false" data-fav="{v["id"]}" data-fav-label="{esc(v["name"])}" '
        f'aria-label="Save {esc(v["name"])}">{{{{i:heart:17}}}}</button>',
        '  <div class="vcard-body">',
        '    <div class="vcard-title-row">',
        f'      <h3><a class="stretched" href="vendor.html?id={v["id"]}">{esc(v["name"])}</a></h3>',
        f'      <span class="rating">{{{{i:star:14:fill}}}} {v["rating"]:.1f} <span class="sr-only">out of 5</span></span>',
        '    </div>',
        f'    <p class="vcard-meta vcard-sub">{{{{i:{v["icon"]}:14}}}} {esc(v["categoryLabel"])}</p>',
        f'    <p class="vcard-meta">{{{{i:map-pin:14}}}} {esc(v["location"])} <span aria-hidden="true">·</span> {v["reviews"]} reviews</p>',
        f'    <div class="vcard-foot"><span class="vcard-price"><small>From</small> {naira(first)}{unit}</span>'
        '<span class="vcard-cta" aria-hidden="true">View profile</span></div>',
        '  </div>',
        '</article>',
    ])


def vendor_fields(v):
    """Static HTML for the profile placeholders; mirrors renderVendor() in site.js."""
    unit = v['unit']
    name = esc(v['name'])
    photos = ''.join(
        f'<a class="vp-photo" href="{photo_src(p, "1400")}" data-lightbox="portfolio" data-caption="{photo_alt(p)}">'
        f'<img {photo_attrs(p)} loading="lazy" decoding="async"></a>'
        for p in v['portfolio'])
    packages = ''
    for p in v['packages']:
        pop = p.get('popular')
        packages += (
            f'<article class="vp-package{" is-popular" if pop else ""}">'
            + ('<span class="price-badge">MOST POPULAR</span>' if pop else '')
            + f'<h3>{esc(p["name"])}</h3><p class="vp-package-price">{naira(p["price"])}'
            + (f'<span>{esc(unit)}</span>' if unit else '') + '</p><ul class="vp-package-list">'
            + ''.join(f'<li>{{{{i:check:16}}}}{esc(f)}</li>' for f in p['features'])
            + f'</ul><a class="btn {"btn-primary" if pop else "btn-outline"} btn-block" href="#contact" '
            + f'data-package="{esc(p["name"])}">Select package</a></article>')
    options = '<option value="">Not sure yet</option>' + ''.join(
        f'<option>{esc(p["name"])} — {naira(p["price"])}{esc(unit)}</option>' for p in v['packages'])
    reviews = ''.join(
        f'<article class="vp-review"><div class="vp-review-head"><span class="avatar is-navy" aria-hidden="true">{esc(r["name"][0])}</span>'
        f'<div><h3>{esc(r["name"])}</h3><p class="muted">{esc(r["event"])}</p></div>'
        f'<span class="rating" role="img" aria-label="{r["stars"]} out of 5 stars">{{{{i:star:14:fill}}}}{r["stars"]}.0</span></div>'
        f'<p>{esc(r["text"])}</p></article>'
        for r in v['reviewList'])
    return {
        'id': v['id'], 'name': name, 'initials': esc(v['initials']), 'category': esc(v['categoryLabel']),
        'rating': f'{v["rating"]:.1f}', 'reviews': f'{v["reviews"]} reviews', 'location': esc(v['location']),
        'response-time': esc(v['responseTime']), 'response-rate': esc(v['responseRate']),
        'member-since': esc(v['memberSince']), 'from': naira(v['packages'][0]['price']) + esc(unit),
        'about': esc(v['about']), 'cover': photo_src(v['cover'], 'cover'),
        'highlights': ''.join(f'<li>{{{{i:check:18}}}}{esc(h)}</li>' for h in v['highlights']),
        'portfolio': photos, 'packages': packages, 'package-options': options, 'review-list': reviews,
    }


def vendors_js():
    keep = ['name', 'initials', 'rating', 'reviews', 'location', 'responseTime', 'responseRate', 'memberSince',
            'about', 'highlights', 'packages', 'unit', 'reviewList']
    data = {v['id']: dict({k: v[k] for k in keep}, category=v['categoryLabel'], cover=photo_src(v['cover'], 'cover'),
                          portfolio=[portfolio_item(p) for p in v['portfolio']])
            for v in load_vendors()}
    return ('/* Generated by scripts/build.py from src/data/vendors.json (sample data). Do not edit by hand. */\n'
            'window.VENDORS = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')


def expand_data(text, cfg):
    def cards(m):
        # {{vendor-cards}} = every vendor; {{vendor-cards:id,id}} = those vendors, in that order
        vendors = load_vendors()
        if m.group(1):
            by_id = {v['id']: v for v in vendors}
            vendors = [by_id[i.strip()] for i in m.group(1).split(',')]
        indent = text[text.rfind('\n', 0, m.start()) + 1:m.start()]
        return '\n'.join(vendor_card(v) for v in vendors).replace('\n', '\n' + indent)
    text = re.sub(r'\{\{vendor-cards(?::([a-z0-9,-]+))?\}\}', cards, text)
    if cfg.get('vendor'):
        fields = vendor_fields(next(v for v in load_vendors() if v['id'] == cfg['vendor']))
        text = re.sub(r'\{\{v:([a-z-]+)\}\}', lambda m: fields[m.group(1)], text)
    return text


# ---------------------------------------------------------------- pages
# kind: marketing (site header + footer) | app (demo banner, own chrome) | event (demo banner)
# robots='noindex' keeps sample/demo pages out of search results and the sitemap.
PAGES = {
    'index': dict(
        title='360EventsHQ — Plan, manage and celebrate events across Africa',
        desc='Find trusted vendors, build beautiful event websites, sell tickets and manage every guest from one platform built for events across Africa.',
        kind='marketing', path='', preload=['playfair-display-latin.woff2'], priority='1.0'),
    'pricing': dict(
        title='Pricing — 360EventsHQ',
        desc='Simple, transparent pricing for vendors, event planners and agencies. Start with a 14-day free trial — no credit card required.',
        kind='marketing', priority='0.9'),
    'planners': dict(
        title='For Event Planners — 360EventsHQ',
        desc='Create stunning event websites without writing code, publish to your branded subdomain and manage every event from one dashboard.',
        kind='marketing', priority='0.8'),
    'marketplace': dict(
        title='Vendor Marketplace — Find trusted event vendors | 360EventsHQ',
        desc='Search and compare photographers, caterers, decorators, DJs, venues and more. Read reviews, compare packages and book with secure escrow payments.',
        kind='marketing', priority='0.9'),
    'vendor': dict(
        title='Elite Photography — Sample vendor profile | 360EventsHQ',
        desc='See how vendors present their portfolio, packages, reviews and FAQs on 360EventsHQ, and how clients request a booking.',
        kind='marketing', section='marketplace', robots='noindex', scripts=['assets/js/vendors.js'],
        vendor='elite-photography'),
    'discover': dict(
        title='Discover vendors & event planners — 360EventsHQ',
        desc='Everything you need for your event in one place. Search vendors and event planners, compare reviews and book with confidence.',
        kind='marketing', priority='0.8'),
    'mobile': dict(
        title='Mobile App — 360EventsHQ',
        desc='The 360EventsHQ companion app puts schedules, live tickets and on-site QR check-in in everyone’s hands — even when the venue wifi drops.',
        kind='marketing', priority='0.7'),
    'get-started': dict(
        title='Get started — 360EventsHQ',
        desc='Tell us about your events and we’ll set up your 360EventsHQ account. 14-day free trial, no credit card required.',
        kind='marketing', cta=('pricing.html', 'See Pricing'), priority='0.8'),
    '404': dict(
        title='Page not found — 360EventsHQ',
        desc='The page you were looking for could not be found.',
        kind='marketing', robots='noindex', canonical=False, root_relative=True),
    'dashboard': dict(
        title='Planner Dashboard (demo) — 360EventsHQ',
        desc='Explore the 360EventsHQ planner dashboard with sample data: events, guests, RSVPs, payments and your event website in one place.',
        kind='app', robots='noindex', body_class='app-page',
        banner='Interactive demo with sample data — nothing you do here is saved.'),
    'builder': dict(
        title='Website Builder (demo) — 360EventsHQ',
        desc='Try the 360EventsHQ event website builder with a sample wedding website.',
        kind='app', robots='noindex', body_class='app-page builder-page',
        banner='Interactive demo with sample data — edits stay in your browser and aren’t published.'),
    'event': dict(
        title='David & Sarah — Sample wedding website | 360EventsHQ',
        desc='A sample wedding website built with 360EventsHQ: countdown, schedule, gallery, RSVP and registry.',
        kind='event', robots='noindex', body_class='event-page',
        banner='This is a sample event website built with 360EventsHQ.',
        banner_cta=('builder.html', 'Build yours')),
}


def asset(path):
    """URL of a CSS/JS file plus a hash of its content (?v=…). The URL changes
    whenever the file does, so _headers can let browsers cache these for a year."""
    data = vendors_js().encode() if path == 'assets/js/vendors.js' else (ROOT / path).read_bytes()
    return f'{path}?v={hashlib.sha256(data).hexdigest()[:10]}'


def head(name, cfg):
    path = cfg.get('path', f'{name}.html')
    url = f'{BASE}/{path}'
    preloads = ['inter-latin.woff2', 'poppins-700-latin.woff2'] + cfg.get('preload', [])
    pl = '\n'.join(f'<link rel="preload" href="assets/fonts/{f}" as="font" type="font/woff2" crossorigin>'
                   for f in preloads)
    robots = f'\n<meta name="robots" content="{cfg["robots"]}">' if cfg.get('robots') else ''
    canonical = f'\n<link rel="canonical" href="{url}">' if cfg.get('canonical', True) else ''
    og_url = f'\n<meta property="og:url" content="{url}">' if cfg.get('canonical', True) else ''
    scripts = ''.join(f'\n<script src="{asset(s)}" defer></script>' for s in cfg.get('scripts', []))
    t = html.escape(cfg['title'], quote=True)
    d = html.escape(cfg['desc'], quote=True)
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title>
<meta name="description" content="{d}">{robots}{canonical}
<meta name="theme-color" content="#0a1020">
<meta property="og:type" content="website">
<meta property="og:site_name" content="360EventsHQ">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">{og_url}
<meta property="og:image" content="{BASE}/assets/img/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="360EventsHQ — Plan. Manage. Wow. All in one place.">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
{pl}
<link rel="stylesheet" href="{asset('assets/css/fonts.css')}">
<link rel="stylesheet" href="{asset('assets/css/site.css')}">{scripts}
<script src="{asset('assets/js/site.js')}" defer></script>
</head>'''


PARTIALS = ROOT / 'src' / 'partials'
INCLUDE_RE = re.compile(r'\{\{>\s*([a-z0-9-]+)\s*\}\}')


def expand_includes(text):
    """{{> name}} inserts src/partials/name.html (indented to match the placeholder)."""
    def sub(m):
        line_start = text.rfind('\n', 0, m.start()) + 1
        indent = text[line_start:m.start()]
        part = (PARTIALS / f'{m.group(1)}.html').read_text().rstrip('\n')
        return part.replace('\n', '\n' + indent) if indent.strip() == '' else part
    return INCLUDE_RE.sub(sub, text)


LOCAL_URL = re.compile(r'(\s(?:href|src|action)=")(?![a-z][a-z0-9+.-]*:|#|/)')


def jwt_role(key):
    """The "role" claim of a legacy Supabase key (a JWT), or None."""
    parts = key.split('.')
    if len(parts) != 3:
        return None
    try:
        claims = json.loads(base64.urlsafe_b64decode(parts[1] + '=' * (-len(parts[1]) % 4)))
    except ValueError:
        return None
    return claims.get('role') if isinstance(claims, dict) else None


def csp_sources(directive):
    """The sources _headers allows for one Content-Security-Policy directive."""
    m = re.search(r'^\s*Content-Security-Policy:\s*(.+)$', (ROOT / '_headers').read_text(), re.M)
    directives = {p.split()[0]: p.split()[1:] for p in (m.group(1).split(';') if m else []) if p.split()}
    return directives.get(directive, directives.get('default-src', []))


@functools.lru_cache(maxsize=None)
def supabase_config():
    """SUPABASE_URL and SUPABASE_KEY, checked: a mistake here would break the
    sign-up form, or worse, publish a key with full access to the database."""
    url, key = SUPABASE_URL.strip().rstrip('/'), SUPABASE_KEY.strip()
    if not url and not key:
        return '', ''
    problems = []
    if not re.fullmatch(r'https://[a-z0-9-]+(\.[a-z0-9-]+)+', url):
        problems.append(f'SUPABASE_URL should be the project URL, like https://abcdefghijklmnop.supabase.co (it is {url!r})')
    if not key:
        problems.append("SUPABASE_KEY is empty: use the project's publishable key (sb_publishable_...)")
    elif key.startswith('sb_secret_') or jwt_role(key) == 'service_role':
        problems.append('SUPABASE_KEY is a secret key, which would give every visitor full access to the '
                        'database. Use the publishable key (sb_publishable_...) instead, and if the secret key '
                        'was ever committed or deployed, rotate it in the Supabase dashboard (Settings > API Keys)')
    elif not (key.startswith('sb_publishable_') or jwt_role(key) == 'anon'):
        problems.append('SUPABASE_KEY should be the publishable key (sb_publishable_...) or the legacy anon key')
    if url and url not in csp_sources('connect-src'):
        problems.append(f"browsers will block the form's requests until _headers allows them: add {url} to connect-src")
    if problems:
        raise SystemExit('Sign-up settings in scripts/build.py:\n  - ' + '\n  - '.join(problems))
    return url, key


def render(name):
    cfg = PAGES[name]
    body = expand_photos(expand_data(expand_includes((SRC / f'{name}.html').read_text()), cfg))
    # Notes for editors stay in src/: drop HTML comments (and the line they leave empty)
    body = re.sub(r'[ \t]*<!--.*?-->[ \t]*\n?', '', body, flags=re.S)
    # {{brand}} / {{brand-sm}}: the logo link (white wordmark, for dark backgrounds)
    body = body.replace('{{brand}}', brand()).replace('{{brand-sm}}', brand(' brand-sm'))
    # {{supabase-url}} / {{supabase-key}}: where the sign-up form sends requests (empty: email)
    url, key = supabase_config()
    body = body.replace('{{supabase-url}}', html.escape(url, quote=True)).replace('{{supabase-key}}', html.escape(key, quote=True))
    ctx = Ctx(name, cfg.get('section', name))
    parts = [head(name, cfg)]
    bc = cfg.get('body_class')
    parts.append(f'<body class="{bc}">' if bc else '<body>')
    parts.append('<a class="skip-link" href="#main">Skip to content</a>')
    if cfg['kind'] == 'marketing':
        parts.append(site_header(ctx, cfg.get('cta', ('get-started.html', 'Get Started'))))
        parts.append(body.strip())
        parts.append(site_footer(ctx))
    else:
        parts.append(demo_banner(cfg['banner'], *cfg.get('banner_cta', ('get-started.html', 'Create your free account'))))
        parts.append(body.strip())
    parts.append('</body>\n</html>\n')
    out = expand_icons('\n'.join(parts))
    leftover = re.findall(r'\{\{[^}]*\}\}', out)
    if leftover:
        raise SystemExit(f'{name}: unexpanded placeholders {leftover[:5]}')
    if cfg.get('root_relative'):
        # Served for any missing URL, at any depth: make local URLs root-relative.
        out = LOCAL_URL.sub(r'\1/', out)
    return out


def sitemap():
    urls = []
    for name, cfg in PAGES.items():
        if cfg.get('robots') or not cfg.get('canonical', True):
            continue
        urls.append(f'  <url><loc>{BASE}/{cfg.get("path", name + ".html")}</loc>'
                    f'<priority>{cfg.get("priority", "0.5")}</priority></url>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + '\n'.join(urls) + '\n</urlset>\n')


def robots():
    return ('# Demo and sample pages carry <meta name="robots" content="noindex">.\n'
            'User-agent: *\nAllow: /\nDisallow: /src/\nDisallow: /scripts/\nDisallow: /supabase/\n\n'
            f'Sitemap: {BASE}/sitemap.xml\n')


# What --dist copies next to the built pages: everything a visitor can request.
# src/, scripts/, supabase/, node_modules/ and the npm files stay out of the deployment.
PUBLIC = ['assets', 'favicon.ico', 'site.webmanifest', 'robots.txt', 'sitemap.xml', '_headers']
DIST = ROOT / 'dist'
DIST_MARK = '.built-by-build-py'


def make_dist():
    if DIST.exists():
        if not (DIST / DIST_MARK).exists():
            raise SystemExit('dist/ exists but was not made by this script: move it away first')
        shutil.rmtree(DIST)
    DIST.mkdir()
    for page in sorted(ROOT.glob('*.html')):
        shutil.copy2(page, DIST / page.name)
    for item in PUBLIC:
        if (ROOT / item).is_dir():
            shutil.copytree(ROOT / item, DIST / item)
        else:
            shutil.copy2(ROOT / item, DIST / item)
    (DIST / DIST_MARK).write_text('Made by python3 scripts/build.py --dist, which replaces this folder.\n')
    files = sum(1 for p in DIST.rglob('*') if p.is_file())
    print(f'copied {files} public files to dist/')


def main(argv):
    check = '--check' in argv
    dist = '--dist' in argv
    if dist and (check or [a for a in argv if not a.startswith('--')]):
        raise SystemExit('--dist builds every page: use it on its own')
    names = [a for a in argv if not a.startswith('--')] or [n for n in PAGES if (SRC / f'{n}.html').exists()]
    outputs = {f'{n}.html': render(n) for n in names}
    if not [a for a in argv if not a.startswith('--')]:
        outputs['sitemap.xml'] = sitemap()
        outputs['robots.txt'] = robots()
        outputs['assets/js/vendors.js'] = vendors_js()
    stale = []
    for fname, text in outputs.items():
        target = OUT / fname
        if check:
            if not target.exists() or target.read_text() != text:
                stale.append(fname)
        else:
            target.write_text(text)
            print(f'built {fname:22} {len(text.encode()):>8,} bytes')
    if check:
        if stale:
            print('Out of date (run python3 scripts/build.py):', ', '.join(stale))
            return 1
        print(f'{len(outputs)} files up to date')
    if dist:
        make_dist()
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
