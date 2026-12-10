# Downtown Events — architecture and how everything links

This is the map of the product: who uses which page, which table each page reads and writes, which domain
event each action emits, and which n8n workflow or Worker route picks it up. The brief is in
[`BRIEF.md`](BRIEF.md); setup steps are in [`SETUP.md`](SETUP.md).

## 1. The pieces

```
 Browser (static HTML + vanilla JS, Cloudflare Pages)
   │  assets/js/db.js      LocalDB (demo, localStorage)  ──or──  SupabaseDB (supabase-js, RLS)
   │  assets/js/api.js     every business action; same code path in both modes
   │  assets/js/automations.js  emit(event) → automation_log + notifications + POST n8n/<event>
   │  assets/js/payments.js     Flutterwave checkout (Paystack fallback, demo modal)
   │  assets/js/ai.js           Gemini action cards via the Worker (offline drafts without it)
   ▼
 Supabase  ── Postgres (40 tables, workspace_id on every tenant row, RLS), Auth, Storage
   │          SECURITY DEFINER functions for every anonymous page (public_site, submit_rsvp, …)
   ▼
 Cloudflare Worker  workers/api   ── holds every secret key
   │  /payments/verify  /webhooks/flutterwave  /webhooks/paystack  /payments/link  /escrow/release  /ai
   ▼
 n8n  n8n/workflows/WF-01 … WF-19   ── WhatsApp (GreenAPI), email (SMTP), schedules, vendor payouts
```

Rules that hold everywhere:

* **No secret key in the browser.** The browser only has the Supabase anon key and the Flutterwave/Paystack
  *public* keys (`assets/js/env.js`). Secret keys live in Worker secrets and n8n env.
* **Money is only marked paid by the Worker** after it re-verifies the transaction with the gateway and
  recomputes the amount due from the database. RLS triggers (`guard_booking`, `guard_workspace`) stop the
  browser from setting escrow, plan or payout fields itself.
* **Anonymous pages never read tables directly.** They call `api.pub.*`, which in Supabase mode calls a
  SECURITY DEFINER function that returns only safe columns (no budgets, no client data, no KYC).
* **Webhook bodies from the browser are only trusted for ids.** n8n re-reads the rows by id with the
  service key. Worker-originated events carry `X-DE-Secret` and the money workflows (WF-05, WF-06, WF-19)
  reject anything without it.

## 2. Users and their entry points

| Who | Starts at | Lands in | Can reach |
|---|---|---|---|
| Visitor | `index.html`, `pricing.html`, `planners.html` | — | `marketplace.html`, `vendor.html`, `templates.html`, `discover.html`, `tickets.html`, `help.html` |
| Planner (owner) | `signup.html` → workspace + 30-day Pro trial | `dashboard.html` | event workspace (`dashboard.html#event/<id>/<tab>`), `builder.html`, `live.html`, `marketplace.html` |
| Team member | invite link `signup.html?invite=<token>` | `dashboard.html` (tabs limited by `ROLE_ACCESS`) | check-in staff go straight to `live.html` |
| Vendor | `vendor-register.html` (7 steps) | `vendor-dashboard.html` | public listing `vendor.html?id=` |
| Client (planner's customer) | links in WhatsApp/email | `proposal.html?t=`, `pay.html?kind=&id=`, `portal.html?t=` | intake `intake.html?f=` |
| Guest | event site `<slug>.downtownevents.com` (or `site.html?s=`) | `ticket.html?g=` (QR pass) | `tickets.html?e=`, `feedback.html?e=`, `account.html` |
| Admin | `login.html` | `admin.html` | vendor KYC review, bookings/escrow, workspaces, payments, automation log |

## 3. Page → data → events

Each row: what the page does, the tables it touches (through `api.js`), and the events it emits.

| Page | Main actions | Tables | Emits → workflow |
|---|---|---|---|
| `signup.html` | create account, workspace, accept invite | profiles, workspaces, workspace_members, subscriptions | `user.signed_up`, `workspace.created` → WF-11 |
| `dashboard.html#leads` | pipeline, convert lead → client + event | leads, clients, events | `lead.created` → WF-13, `lead.converted` |
| `dashboard.html#proposals` | build & send proposal | proposals | `proposal.sent` → WF-04 |
| `proposal.html?t=` | client accepts (`accept_proposal`) | proposals → clients, events, invoices, payment_schedule | `proposal.accepted` → WF-04 |
| `dashboard.html#events/new` | new event from template (`?tpl=`) | events, event_sites, tasks (checklist per type), logistics, ticket_types | `event.created` → WF-03 |
| event → Guests | import, invite, cancel (waitlist promotion) | guests, waitlist | `invites.sent` → WF-01, `guest.cancelled` → WF-15 |
| event → Vendors | add from marketplace, book, pay deposit, release escrow | event_vendors, bookings, budget_items | `booking.requested` → WF-17, deposit via Worker, `/escrow/release` → WF-19 |
| event → Budget / Finance | budget lines, invoices, milestones, payment links | budget_items, invoices, payment_schedule | `invoice.created` → WF-04, `milestone.link_sent` → WF-14 |
| event → Tasks / Logistics | checklist, critical items | tasks, logistics | `logistics.escalated` → WF-12 (plus hourly sweep) |
| event → Website | opens `builder.html?e=` | event_sites | `site.published` |
| event → Docs | 10 document templates (brief, contract, run-of-show, guest list, report, seating, vendor sheet, budget, checklist, logistics) | documents | `ai.action` → WF-10 (run-of-show) |
| `builder.html?e=` | template, content, sections, style, publish, QR | event_sites | — |
| `site.html` / subdomain | event website, RSVP (`submit_rsvp`), waitlist | guests, rsvps, waitlist | `rsvp.submitted` → WF-01, `waitlist.joined` → WF-15 |
| `tickets.html?e=` | buy tickets (`create_ticket_order` → pay → `issue_tickets` in Worker) | orders, tickets, ticket_types | `ticket.purchased` → WF-18 |
| `ticket.html?g=` / `?code=` | QR pass, .ics | — (reads `public_pass`) | — |
| `live.html?e=` | QR/manual check-in (offline queue), incidents, vendor arrivals, run sheet, go live / wrap up | guests, tickets, incidents, event_vendors, events | `event.live` → WF-08, `incident.critical` → WF-12, `event.completed` → WF-09/19 |
| `feedback.html?e=` | rating + testimonial | feedback | `feedback.submitted` → WF-09 (low rating alert) |
| `portal.html?t=` | client sees event, milestones, documents; pays; acknowledges | (reads `public_portal`), documents | payments via Worker |
| `pay.html?kind=&id=` | pay invoice balance or milestone | (reads `public_payment`) | `payment.succeeded` (Worker) → WF-05 |
| `intake.html?f=` | client enquiry form | intake_responses, leads | `lead.created` → WF-13 |
| `profile.html?u=` (`/p/<slug>`) | planner public profile, enquiry | leads | `lead.created` → WF-13 |
| `discover.html` | find planners and public events | (reads `public_discover`) | — |
| `marketplace.html` | search vendors by category/city/price/rating | vendors, favorites | — |
| `vendor.html?id=` | profile, packages, availability, booking request, questions, reviews | bookings, threads, messages, vendor_reviews | `booking.requested` → WF-17, `message.sent` → WF-13, `review.submitted` |
| `vendor-register.html` | 7-step application with KYC upload | vendors, vendor_packages, vendor_kyc, storage `kyc` | `vendor.registered` → WF-16 |
| `vendor-dashboard.html` | bookings accept/decline, calendar, packages, profile, messages, reviews, earnings, subscription | bookings, vendor_availability, vendor_packages, threads, subscriptions | `booking.accepted/declined` → WF-17 |
| `admin.html` | approve/reject/suspend vendors, release/refund escrow, disputes | vendors, vendor_kyc, bookings | `vendor.approved/rejected/suspended` → WF-16 |
| `account.html` | guest: passes, tickets, bookings, saved vendors | guests, tickets, bookings, favorites | `booking.disputed` → WF-19 |
| `templates.html` | 14 website templates, preview, "use" | — | → `builder.html?e=` or `dashboard.html#events/new?tpl=` |
| `pricing.html` | Free / Pro ₦15k / Agency ₦35k / Vendor ₦8k | — | → `signup.html?plan=`, `vendor-register.html` |

## 4. Core flows end to end

**Lead to paid event.** Intake form, profile enquiry or unknown WhatsApp number (WF-13) creates a lead →
planner sends a proposal (WF-04 delivers the link) → client accepts on `proposal.html` → `accept_proposal`
creates client, event (with checklist, logistics, website), invoice and 3 milestones (20/40/40) → WF-14
sends each milestone link 3 days before due → client pays on `pay.html` → Worker verifies and marks the
milestone paid, recalculates the invoice → WF-05 sends the receipt.

**Vendor marketplace and escrow.** Vendor applies (`vendor-register.html`, KYC into the private `kyc`
bucket) → WF-16 alerts admins → admin approves in `admin.html` → listing appears in `marketplace.html` →
planner requests a booking (WF-17 alerts the vendor, 24 h reminder) → vendor accepts → planner pays the
30% deposit → Worker verifies, sets `deposit_paid` + `escrow_status=held`, confirms the event vendor,
updates the budget and blocks the vendor's date → after the event the client (or WF-19's day-2 reminder)
releases escrow via the Worker → WF-19 transfers deposit minus 5% fee to the vendor's bank (Flutterwave
Transfers, idempotent reference `PAYOUT-<booking>`) → client is asked for a review.

**Guests.** Planner imports guests and sends invitations (WF-01, WhatsApp throttled) → guest RSVPs on the
event site → WF-01 sends their QR pass → WF-02 reminds 72 h before → on the day, `live.html` checks guests
in by QR or code (works offline and syncs) → WF-09 sends feedback forms the day after.

**Tickets.** Organiser enables ticketing and sets ticket types → buyer picks tickets on `tickets.html` →
`create_ticket_order` prices the cart server-side → Flutterwave → Worker verifies and calls `issue_tickets`
(service role only) → WF-18 emails/WhatsApps the QR tickets → `live.html` scans them once.

**Subscriptions.** New workspaces get a 30-day Pro trial (vendors 14 days) → plan bought on the billing
page → Worker activates the subscription and sets the workspace plan (only the service role can) → WF-06
reminds 5 days before expiry and drops expired plans to Free (vendor listings are hidden).

## 5. Domain event catalogue

The source of truth is `EVENTS` in `assets/js/automations.js` (shown in the dashboard's Automations tab).
Browser events POST to `<N8N_WEBHOOK_BASE>/<event>` with `{event, payload, sent_at, source: "web"}`. Worker
events use the same shape with `source: "worker"` and the `X-DE-Secret` header.

| Workflow | Triggered by | Schedule |
|---|---|---|
| WF-01 RSVP confirmation + QR | `rsvp.submitted`, `invites.sent` | — |
| WF-02 RSVP reminder 72 h | — | daily 09:00 |
| WF-03 Task reminders | — | daily 08:00 |
| WF-04 Invoice & proposal delivery | `invoice.created`, `proposal.sent`, `proposal.accepted` | — |
| WF-05 Payment receipt | `payment.succeeded` (Worker) | — |
| WF-06 Subscription billing | `subscription.paid` (Worker) | daily 07:00 |
| WF-07 Vendor day-before reminder | — | daily 10:00 |
| WF-08 Event-day team briefing | `event.live` | daily 07:00 |
| WF-09 Post-event feedback | `feedback.submitted` | daily 11:00 |
| WF-10 AI document log | `ai.action` | — |
| WF-11 Onboarding | `workspace.created`, `user.signed_up`, `team.invited` | daily 12:00 nudges |
| WF-12 Critical escalation | `incident.critical`, `logistics.escalated` | hourly sweep |
| WF-13 Inbound WhatsApp + leads + messages | GreenAPI webhook, `lead.created`, `message.sent` | — |
| WF-14 Milestone reminders | `milestone.link_sent` | daily 09:30 |
| WF-15 Waitlist | `guest.cancelled`, `waitlist.joined` | — |
| WF-16 Vendor review | `vendor.registered/approved/rejected/suspended` | — |
| WF-17 Bookings | `booking.requested/accepted/declined/deposit_paid` | hourly 24 h reminder |
| WF-18 Ticket delivery | `ticket.purchased` (Worker) | — |
| WF-19 Escrow payout + disputes | `booking.completed` (Worker), `booking.disputed` | daily 13:00 |

## 6. Data model (by area)

* **Tenancy:** `profiles` (role planner/vendor/guest/admin) · `workspaces` (plan, settings) ·
  `workspace_members` (7 roles, invite tokens) · `subscriptions`.
* **CRM:** `leads` → `clients` (portal token) · `intake_forms` / `intake_responses` · `proposals` (token).
* **Events:** `events` (slug) → `tasks`, `logistics`, `incidents`, `event_notes`, `documents`, `feedback`,
  `budget_items`, `invoices` → `payment_schedule`.
* **Guests:** `guests` (QR pass = `G-<id>`) · `rsvps` · `waitlist`.
* **Websites & tickets:** `event_sites` (template, subdomain, content) · `ticket_types` → `orders` → `tickets` (code).
* **Marketplace:** `vendors` (public) · `vendor_kyc` (owner + admin only) · `vendor_packages` ·
  `vendor_availability` · `bookings` (escrow + payout state) · `event_vendors` (planner's view) ·
  `vendor_reviews` · `favorites` · `threads` / `messages`.
* **Money & logs:** `payments` (unique `ref` = idempotency key) · `notifications` (in-app) ·
  `notifications_log` (every WhatsApp/email n8n sends) · `automation_log` (every domain event).

Migrations: `supabase/migrations/…01_schema.sql` (tables), `…02_rls.sql` (helpers, policies, guard
triggers, storage buckets), `…03_public_functions.sql` (anonymous read models and actions). Tests:
`supabase/tests/`.

## 7. Templates included

* **Event website templates (14):** Classic Romance, Garden Bloom, Royal Heritage, Modern Minimal, Midnight
  Gala, Corporate Summit, Tech Conference, Neon Night, Confetti Pop, Afro Fiesta, Serene Tribute, Grace
  Fellowship, Little Blessings, Live On Stage (`assets/js/templates.js`).
* **Invitation designs (10):** `assets/js/invitations.js`.
* **Document templates (10):** `assets/js/docs.js`.
* **Planning checklists (11):** default + wedding, traditional, corporate, conference, birthday, party,
  memorial, religious, baby, concert (`TASK_EXTRAS` in `assets/js/api.js`).
* **AI action cards (5):** timeline, budget, vendor email, run sheet, client email.
* **Message templates:** every WhatsApp/email text lives in its workflow's *Build messages* node
  (`n8n/build.py`).
