# 360EventsHQ website

The marketing site and interactive demos for 360EventsHQ. It is plain HTML, CSS
and JavaScript, with no framework and nothing to run on a server. A small
Python script generates the pages from `src/`, and the generated pages are
committed, so the repository can be published as it is.

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | Home page |
| `pricing.html` | Plans with a monthly/yearly switch. Plan buttons open the sign-up form with the plan filled in |
| `planners.html` | For event planners |
| `marketplace.html` | Vendor search with filters (sample vendors) |
| `vendor.html` | Vendor profile. `vendor.html?id=<id>` shows any vendor in `src/data/vendors.json` |
| `discover.html` | Vendors and planners, for guests |
| `mobile.html` | Mobile app (store buttons say "Coming soon") |
| `get-started.html` | Free-trial request form (see `FORM_ENDPOINT` below) |
| `dashboard.html`, `builder.html` | Interactive demos with sample data |
| `event.html` | Sample wedding website. Its RSVP form is a demo |
| `404.html` | Not-found page |

The sample and demo pages (`vendor`, `dashboard`, `builder`, `event`, `404`)
are marked `noindex` and left out of `sitemap.xml`.

## Working on the site

The `.html` files in the repository root are generated. Edit the files in
`src/`, then rebuild. CI fails if a built page is out of date.

```
src/pages/       each page's own content
src/partials/    shared snippets, included with {{> name}}
src/data/        sample vendors (marketplace cards, vendor profiles, assets/js/vendors.js)
src/icons/       Lucide icons (ISC licence), inlined as SVG by {{i:name}}
assets/css/      site.css (all styles) and fonts.css
assets/js/       site.js (all behaviour) and vendors.js (generated)
assets/fonts/    self-hosted Inter, Poppins and Playfair Display (SIL Open Font License)
assets/img/      photos, favicon, app icons and the social sharing image
scripts/         build.py and the checks
```

Build with Python 3.9 or newer. No packages are needed:

```sh
python3 scripts/build.py              # every page, plus sitemap.xml and robots.txt
python3 scripts/build.py pricing      # one page
python3 scripts/build.py --check      # exit 1 if a built file is out of date
python3 scripts/build.py --dist       # build, then copy only the public files to dist/
```

The placeholders you can use in `src/pages` (icons, includes, vendor cards,
photos) are described in `scripts/build.py`. To use a Lucide icon that isn't in
`src/icons` yet, download [lucide-static](https://www.npmjs.com/package/lucide-static)
and build with `LUCIDE_ICONS=/path/to/lucide-static/icons`. Missing icons are
copied in.

### Photos

The sample photos (vendor cards and profiles, the planners on the discover page,
the sample wedding gallery) come from Unsplash, which allows free use. They are
listed in `src/data/photos.json`, with the alt text used wherever each appears,
and stored in `assets/img/photos` in up to three sizes:

- `<name>-800.jpg` (every photo): cards, thumbnails and galleries
- `<name>-1400.jpg`: the large view when a gallery photo is opened
- `<name>-cover.jpg` (1600×600): the banner of a vendor profile

To add or replace a photo, save its files under a new name, add an entry to
`photos.json`, and use the name in a page (`{{photo:name}}`) or in
`src/data/vendors.json`. The build fails if a file or an entry is missing.

### Preview

To preview locally:

```sh
python3 -m http.server 8080           # then open http://localhost:8080
```

That server doesn't send the headers in `_headers`. `npm run check:browser`
serves the pages with the Content-Security-Policy applied.

## Checks

These need Node.js 20 or newer:

```sh
npm ci
npx playwright install chromium       # once
npm run check
```

`npm run check` runs four checks:

- `check:build`: the built pages match `src/`.
- `check:html`: the HTML is valid (html-validate).
- `check:links`: every local link, image, script, stylesheet and `#anchor` exists.
- `check:browser`: every page opens in Chromium at 1280px and 390px wide, with
  the site's Content-Security-Policy. It fails on JavaScript or console errors,
  files that don't load, content wider than the screen, and WCAG 2.2 A/AA
  problems found by axe-core.

GitHub Actions runs the same checks on every pull request and on every push to
`main` (`.github/workflows/check.yml`).

## Settings to review before launch

| Setting | Where | Current value |
| --- | --- | --- |
| `BASE` | `scripts/build.py` | `https://360eventshq.com`, used for canonical URLs, Open Graph tags, the sitemap and robots.txt |
| `FORM_ENDPOINT` | `scripts/build.py` | Empty, so the sign-up form opens the visitor's email app, addressed to `CONTACT_EMAIL` |
| `APP_LOGIN_URL` | `scripts/build.py` | `None`, so the navigation shows "Live demo" (the sample dashboard) instead of "Log in" |
| `CONTACT_EMAIL` | `assets/js/site.js` | `hello@360eventshq.com` |
| Footer email links | `FOOTER_COLS` in `scripts/build.py` | `hello@360eventshq.com` and `sales@360eventshq.com` |

Rebuild after changing `scripts/build.py`. `FORM_ENDPOINT` can be a form service
such as Formspree, Basin or Getform, or your own API. The form is sent with
`fetch`, so add the endpoint's origin to `connect-src` in `_headers`, for
example `connect-src 'self' https://formspree.io`.

## Deploying

Any static host works. There are two ways to publish:

- **A clean folder (recommended).** Set the build command to
  `python3 scripts/build.py --dist` and the publish directory to `dist`. Only the
  pages, `assets/`, the icons, `robots.txt`, `sitemap.xml`, `site.webmanifest`
  and `_headers` are deployed.
- **The repository as it is.** Leave the build command empty and publish the
  root. This also serves `src/`, `scripts/` and the npm files. They hold nothing
  secret, and `robots.txt` and `_headers` keep them out of search engines.

Netlify and Cloudflare Pages read `_headers` and serve `404.html` for missing
pages. Other hosts ignore `_headers`, so copy its headers into their own
configuration (for example `headers` in `vercel.json`). GitHub Pages can't set
headers: the site works there, but without the Content-Security-Policy and the
other security headers.

`_headers` sets:

- A strict Content-Security-Policy. No page uses inline scripts or styles, and
  every file comes from the site itself: nothing loads from other sites.
- HSTS for one year, without `includeSubDomains`. Add `includeSubDomains`, and
  `preload` if you want it, once every subdomain serves HTTPS.
- `nosniff`, frame blocking, a referrer policy and a permissions policy.
- One-year caching for CSS, JS and fonts, and one week for images. CSS and JS
  URLs carry a content hash (`?v=…`), so a changed file always gets a new URL.

## Launch checklist

- [ ] Confirm the domain in `BASE`, rebuild, and point the domain at the host with HTTPS on.
- [ ] Set `FORM_ENDPOINT` and `connect-src`, or confirm the email fallback is what you want. Then send a test sign-up.
- [ ] Publish a privacy policy and terms, and link them from the footer and the sign-up form. The form collects personal data, so data protection law applies (for example Nigeria's Data Protection Act 2023).
- [ ] Replace the sample content: vendors, reviews, ratings, planners, dashboard figures, the sample wedding and the sample photos (see below).
- [ ] Set `APP_LOGIN_URL` once the product app is live. Add App Store and Google Play links to `mobile.html` once the apps ship.
- [ ] Choose a button colour. White text on the brand orange (`#ff6b00`, `#ff6b1a`) has a contrast ratio of about 2.85:1, below the WCAG AA minimum of 4.5:1. `npm run check` reports this as a warning.
- [ ] Add social media links to the footer, if you have them.
- [ ] Submit `sitemap.xml` in Google Search Console.
