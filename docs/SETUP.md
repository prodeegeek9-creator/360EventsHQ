# Setting up Downtown Events

The site runs in **demo mode** with no setup at all: open `index.html` through any static server and every
page works against seeded data in your browser's localStorage. Demo logins are on `login.html`.

```bash
python3 -m http.server 8080      # then open http://localhost:8080
```

Going live takes five services. Do them in this order.

## 1. Supabase (database, auth, storage)

1. Create a project at supabase.com (region closest to Lagos: `eu-west-2` London is a good default).
2. Apply the migrations in order, either with the CLI (`supabase link` then `supabase db push`) or by pasting
   each file in the SQL editor:
   `supabase/migrations/20261210000001_schema.sql`, `…02_rls.sql`, `…03_public_functions.sql`.
3. Authentication → URL configuration: set the Site URL to your domain and add
   `https://downtownevents.com/*` and `https://*.downtownevents.com/*` as redirect URLs.
4. Make yourself an admin after signing up once: `update profiles set role = 'admin' where email = 'you@…';`
5. Copy the project URL and the **anon** key into `assets/js/env.js`:

```js
window.DE_CONFIG = Object.assign({
  SUPABASE_URL: "https://xxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJ…",                       // anon key only — never the service-role key
  WORKER_URL: "https://api.downtownevents.com",
  FLUTTERWAVE_PUBLIC_KEY: "FLWPUBK-…",
  // PAYSTACK_PUBLIC_KEY: "pk_live_…",              // optional fallback
  N8N_WEBHOOK_BASE: "https://n8n.example.com/webhook/downtown",
}, window.DE_CONFIG || {});
```

Optional check before going live: run `supabase/tests/rls_and_functions_test.sql` against a scratch
database (it uses `supabase/tests/00_local_stub.sql` when run on plain Postgres) to confirm workspace
isolation and the public functions.

## 2. Cloudflare Pages (the website)

1. Pages → Create project → connect this repository. Build command: none. Output directory: `/`.
2. Custom domain: `downtownevents.com`. For event sites on subdomains, add a wildcard DNS record
   `*.downtownevents.com` (CNAME to the Pages project) and add the wildcard as a custom domain.
   `functions/_middleware.js` serves `site.html` for `<slug>.downtownevents.com` and redirects
   `/p/<slug>` (planner profiles) and `/e/<slug>` (event sites without wildcard DNS).
3. If you use a different domain, change `ROOT_DOMAIN` in `assets/js/config.js` and `ROOT` in the middleware.

## 3. Cloudflare Worker (payments, webhooks, AI)

```bash
cd workers/api
# edit wrangler.toml [vars]: SUPABASE_URL, SITE_URL, ALLOWED_ORIGINS, N8N_WEBHOOK_BASE, GEMINI_MODEL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put FLW_SECRET_KEY
npx wrangler secret put FLW_WEBHOOK_HASH        # any long random string; same value in the Flutterwave dashboard
npx wrangler secret put PAYSTACK_SECRET_KEY     # only if you use the Paystack fallback
npx wrangler secret put GEMINI_API_KEY          # Google AI Studio key
npx wrangler secret put N8N_WEBHOOK_SECRET      # random string; same value in n8n
npx wrangler deploy
node test/worker.test.mjs                       # offline test with mocked Supabase/Flutterwave/Gemini
```

Point a route or custom domain such as `api.downtownevents.com` at the Worker and put that in `WORKER_URL`.

| Route | Called by |
|---|---|
| `POST /payments/verify` | the browser after checkout (Flutterwave or Paystack) |
| `POST /webhooks/flutterwave` | Flutterwave → Settings → Webhooks (secret hash = `FLW_WEBHOOK_HASH`) |
| `POST /webhooks/paystack` | Paystack → Settings → API keys & webhooks |
| `POST /payments/link` | dashboard "Send payment link" (signed-in planners) |
| `POST /escrow/release` | client/planner "Release payment", admin panel |
| `POST /ai` | AI action cards (Pro and Agency plans) |

`GEMINI_MODEL` defaults to `gemini-flash-latest`; set any current Gemini model id that supports
`generateContent`.

## 4. Flutterwave (and Paystack fallback)

1. Get live keys (Settings → API). Public key → `env.js`; secret key → Worker secret.
2. Webhook URL: `https://api.downtownevents.com/webhooks/flutterwave`, secret hash = `FLW_WEBHOOK_HASH`.
3. Enable Transfers for vendor payouts (WF-19) and fund the NGN balance.
4. Paystack is used only when `FLUTTERWAVE_PUBLIC_KEY` is empty and `PAYSTACK_PUBLIC_KEY` is set.

## 5. n8n (WhatsApp, email, schedules)

1. In n8n set the environment variables listed in [`n8n/README.md`](../n8n/README.md)
   (Supabase URL + service key, `APP_URL`, `N8N_WEBHOOK_SECRET`, GreenAPI instance + token, `MAIL_FROM`,
   `FLW_SECRET_KEY`, `DEFAULT_INBOUND_WORKSPACE_ID`, and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`).
2. Create one SMTP credential called "Downtown Events SMTP".
3. Import every file in `n8n/workflows/`, select the SMTP credential on each *Email (SMTP)* node, activate.
4. GreenAPI: set the instance's incoming webhook to `<n8n>/webhook/downtown/greenapi.inbound`.
5. To change message wording, edit `n8n/build.py`, run `python3 n8n/build.py`, and re-import.

## Go-live checklist

- [ ] Sign up as a planner, create an event, publish its website on a subdomain.
- [ ] RSVP from a phone: WhatsApp + email confirmation with the QR pass arrive (WF-01).
- [ ] Pay a ₦100 test invoice milestone: the milestone turns paid and a receipt arrives (Worker + WF-05).
- [ ] Register a vendor, approve it in `admin.html`, book it, pay the deposit, release escrow after the date,
      and confirm the payout transfer (WF-16, WF-17, WF-19).
- [ ] Scan a guest's pass in `live.html` on a low-end Android phone, then once with flight mode on.
- [ ] Sign in as a second planner and confirm you cannot see the first planner's events.
