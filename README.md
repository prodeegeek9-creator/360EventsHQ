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
| `get-started.html` | Free-trial request form, saved to Supabase (see [Sign-ups](#sign-ups)) |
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
supabase/        the database table behind the sign-up form (migrations/)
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

`npm run check` runs five checks:

- `check:build`: the built pages match `src/`.
- `check:html`: the HTML is valid (html-validate).
- `check:links`: every local link, image, script, stylesheet and `#anchor` exists.
- `check:browser`: every page opens in Chromium at 1280px and 390px wide, with
  the site's Content-Security-Policy. It fails on JavaScript or console errors,
  files that don't load, content wider than the screen, and WCAG 2.2 A/AA
  problems found by axe-core.
- `check:forms`: fills in and sends the sign-up form in Chromium, with Supabase
  replaced by canned answers (it never writes to the real database). It checks
  the request matches what the `signups` table accepts, the messages for
  success, refusals and lost connections, the email fallback, the spam trap,
  double clicks and the required fields.

GitHub Actions runs the same checks on every pull request and on every push to
`main` (`.github/workflows/check.yml`).

## Settings to review before launch

| Setting | Where | Current value |
| --- | --- | --- |
| `BASE` | `scripts/build.py` | `https://360eventshq.com`, used for canonical URLs, Open Graph tags, the sitemap and robots.txt |
| `SUPABASE_URL`, `SUPABASE_KEY` | `scripts/build.py` | Empty, so the sign-up form opens the visitor's email app, addressed to `CONTACT_EMAIL`. See [Sign-ups](#sign-ups) |
| `APP_LOGIN_URL` | `scripts/build.py` | `None`, so the navigation shows "Live demo" (the sample dashboard) instead of "Log in" |
| `CONTACT_EMAIL` | `assets/js/site.js` | `hello@360eventshq.com` |
| Footer email links | `FOOTER_COLS` in `scripts/build.py` | `hello@360eventshq.com` and `sales@360eventshq.com` |

Rebuild after changing `scripts/build.py`.

## Sign-ups

The free-trial form on `get-started.html` saves each request in a Supabase
table, `signups`. The page sends it straight to Supabase's API with the
project's publishable key, which is public by design. The database rules in
`supabase/migrations` decide what visitors can do:

- Visitors can add a request and nothing else. They can't read, change or
  delete requests, so nobody sees anyone else's details.
- The database checks every value again (required fields, lengths, the lists of
  roles and plans), trims spaces, and stores emails in lower case.
- The same email address sending the form again within an hour is skipped
  quietly, so a double click or a retry doesn't create a duplicate.
- At most 30 requests are accepted in any 10 minutes, which limits what a flood
  of automated requests can add. The limit is in `private.tidy_signup()`.
- The form has a hidden spam trap. If a request can't be saved, the visitor is
  offered to send it by email instead, with their details filled in.

### Connecting a Supabase project

1. In the Supabase dashboard, open the project's SQL Editor and run
   `supabase/migrations/20261218120000_signups.sql` (or, with the Supabase CLI,
   `supabase link` then `supabase db push`).
2. Copy the project URL and the **publishable** key (`sb_publishable_…`, under
   Settings > API Keys). Never use the secret key: it can read and delete
   everything, and the build refuses it.
3. Set `SUPABASE_URL` and `SUPABASE_KEY` in `scripts/build.py`, and add the
   project URL to `connect-src` in `_headers`, for example
   `connect-src 'self' https://abcdefghijklmnop.supabase.co`. The build stops
   with a message if one of these is missing or wrong.
4. Run `python3 scripts/build.py` and `npm run check`, deploy, and send a test
   request from the live site.

Until `SUPABASE_URL` is set, the form opens the visitor's email app instead,
addressed to `CONTACT_EMAIL`.

### Working with requests

Requests are in the dashboard's Table Editor (table `signups`). Track them with
the `status` column: `new`, `contacted`, `trial` or `closed`. Only send product
news to people whose `wants_updates` is true: that is the box they ticked.

To hear about new requests straight away, add a Database Webhook (Database >
Webhooks) for inserts into `signups` that calls your email or automation tool,
such as an n8n workflow.

Also worth doing:

- On the free plan, Supabase pauses a project after a week without activity,
  and a paused project can't save requests (visitors then get the email
  fallback). Use a paid plan for the live site, or watch the project closely.
- If the project only serves this website, turn off "Allow new users to sign
  up" (Authentication > Sign In / Providers). The site has no accounts, and the
  publishable key could otherwise be used to create them.
- Delete requests you no longer need. Your privacy policy should say what the
  form collects, why, how long you keep it, and that Supabase stores it.
- If spam still gets through, the next step is a CAPTCHA such as Cloudflare
  Turnstile, checked by a Supabase Edge Function that saves the request.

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
  every file comes from the site itself: nothing loads from other sites. The
  only outside connection allowed is the sign-up form's request to Supabase,
  once you add the project to `connect-src`.
- HSTS for one year, without `includeSubDomains`. Add `includeSubDomains`, and
  `preload` if you want it, once every subdomain serves HTTPS.
- `nosniff`, frame blocking, a referrer policy and a permissions policy.
- One-year caching for CSS, JS and fonts, and one week for images. CSS and JS
  URLs carry a content hash (`?v=…`), so a changed file always gets a new URL.

## Launch checklist

- [ ] Confirm the domain in `BASE`, rebuild, and point the domain at the host with HTTPS on.
- [ ] Connect the sign-up form to Supabase (see [Sign-ups](#sign-ups)) and send a test request from the live site, or confirm the email fallback is what you want.
- [ ] Publish a privacy policy and terms, and link them from the footer and the sign-up form. The form collects personal data, so data protection law applies (for example Nigeria's Data Protection Act 2023).
- [ ] Replace the sample content: vendors, reviews, ratings, planners, dashboard figures, the sample wedding and the sample photos (see below).
- [ ] Set `APP_LOGIN_URL` once the product app is live. Add App Store and Google Play links to `mobile.html` once the apps ship.
- [ ] Choose a button colour. White text on the brand orange (`#ff6b00`, `#ff6b1a`) has a contrast ratio of about 2.85:1, below the WCAG AA minimum of 4.5:1. `npm run check` reports this as a warning.
- [ ] Add social media links to the footer, if you have them.
- [ ] Submit `sitemap.xml` in Google Search Console.
