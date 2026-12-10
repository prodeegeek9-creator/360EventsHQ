# Downtown Events

Event management for planners in Nigeria and across Africa: CRM and proposals, events, guests and RSVP,
budgets, invoices and payment milestones, event websites and ticketing, a verified vendor marketplace with
escrow, Event Day Mode with QR check-in, WhatsApp automations and a Gemini planning assistant.

* **Brief:** [`docs/BRIEF.md`](docs/BRIEF.md) (v1 + v2 merged)
* **How everything links:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
* **Setup / go-live:** [`docs/SETUP.md`](docs/SETUP.md)
* **Automations:** [`n8n/README.md`](n8n/README.md) (WF-01 … WF-19)

## Try it now (demo mode)

```bash
python3 -m http.server 8080   # open http://localhost:8080
```

No keys needed: data lives in your browser. Sign in from `login.html` with a demo account (password
`demo1234`): `chioma@demo.com` (planner), `ife@demo.com` (finance), `elite@demo.com` (vendor),
`ngozi@demo.com` (guest), `admin@demo.com` (admin).

## Layout

| Path | What |
|---|---|
| `*.html` | 30 pages (marketing, planner app, vendor app, admin, public event pages) |
| `assets/js/` | data layer (`db.js`), business actions (`api.js`), automations bus, payments, AI, templates, docs |
| `assets/js/pages/` | one module per page |
| `supabase/` | migrations (schema, RLS, public functions) and SQL tests |
| `workers/api/` | Cloudflare Worker: payment verification, webhooks, escrow, payment links, Gemini proxy |
| `functions/` | Cloudflare Pages middleware for event subdomains and `/p/<slug>` profiles |
| `n8n/` | workflow generator and importable workflow JSON |
| `design/` | the original design screens, kept for reference |

Stack: static HTML/CSS/vanilla JS (no build step) on Cloudflare Pages · Supabase · Cloudflare Workers ·
n8n · Flutterwave (Paystack fallback) · GreenAPI WhatsApp · Gemini.
