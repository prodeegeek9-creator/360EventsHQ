#!/usr/bin/env python3
"""Build the 360EventsHQ static site.

Each page's own content lives in src/pages/<name>.html. This script wraps it
with the shared <head>, header/navigation, footer (or demo banner), expands
icon placeholders into inline SVG, and writes <name>.html to the repo root.
The generated HTML is what gets deployed: there is no runtime build step.

    python3 scripts/build.py              # build every page
    python3 scripts/build.py index pricing
    python3 scripts/build.py --check      # exit 1 if any built page is stale

Icon placeholders: {{i:name}}, {{i:name:size}}, {{i:name:size:opt,opt}}
  name   a Lucide icon (https://lucide.dev/icons), read from src/icons/<name>.svg
  size   width/height in px (default 18)
  opts   fill | sw<stroke-width> | c=<extra class> | label=<accessible name>
Icons are decorative (aria-hidden) unless label= is given. To add an icon that
is not in src/icons yet, download lucide-static and run with
LUCIDE_ICONS=/path/to/lucide-static/icons; missing icons are copied in.
"""
import html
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
    active = any(ctx.cur(h) for h, _, _ in items)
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
        kind='marketing', section='marketplace', robots='noindex', scripts=['assets/js/vendors.js']),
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


def head(name, cfg):
    path = cfg.get('path', f'{name}.html')
    url = f'{BASE}/{path}'
    preloads = ['inter-latin.woff2', 'poppins-700-latin.woff2'] + cfg.get('preload', [])
    pl = '\n'.join(f'<link rel="preload" href="assets/fonts/{f}" as="font" type="font/woff2" crossorigin>'
                   for f in preloads)
    robots = f'\n<meta name="robots" content="{cfg["robots"]}">' if cfg.get('robots') else ''
    canonical = f'\n<link rel="canonical" href="{url}">' if cfg.get('canonical', True) else ''
    og_url = f'\n<meta property="og:url" content="{url}">' if cfg.get('canonical', True) else ''
    scripts = ''.join(f'\n<script src="{s}" defer></script>' for s in cfg.get('scripts', []))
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
<meta property="og:image" content="{BASE}/assets/img/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="360EventsHQ — Plan. Manage. Wow. All in one place.">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
{pl}
<link rel="stylesheet" href="assets/css/fonts.css">
<link rel="stylesheet" href="assets/css/site.css">{scripts}
<script src="assets/js/site.js" defer></script>
</head>'''


LOCAL_URL = re.compile(r'(\s(?:href|src|action)=")(?![a-z][a-z0-9+.-]*:|#|/)')


def render(name):
    cfg = PAGES[name]
    body = (SRC / f'{name}.html').read_text()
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


def main(argv):
    check = '--check' in argv
    names = [a for a in argv if not a.startswith('--')] or [n for n in PAGES if (SRC / f'{n}.html').exists()]
    outputs = {f'{n}.html': render(n) for n in names}
    if not [a for a in argv if not a.startswith('--')]:
        outputs['sitemap.xml'] = sitemap()
    stale = []
    for fname, text in outputs.items():
        target = OUT / fname
        if check:
            if not target.exists() or target.read_text() != text:
                stale.append(fname)
        else:
            target.write_text(text)
            print(f'built {fname:18} {len(text.encode()):>8,} bytes')
    if check:
        if stale:
            print('Out of date (run python3 scripts/build.py):', ', '.join(stale))
            return 1
        print(f'{len(outputs)} files up to date')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
