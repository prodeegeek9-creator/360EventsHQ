# Downtown Events — Merged Product Brief

> Merged on 2026-12-10 from **360EventsHQ Project Brief v1.0** (PDF) and **v2.0** (docx), both by Oluwafemi (i-don), plus the 10 design screens in this repo and the owner's build request.
> v2.0 is the base. v1.0 contributes the KPI targets, the page/URL inventory and the per-feature detail that v2.0 condensed.
> The product is renamed from **360EventsHQ** to **Downtown Events**. The domain `downtownevents.com` is a placeholder.

## 1. Vision

Downtown Events is a cloud-based, multi-tenant SaaS platform for professional event planners across Africa, launching in Nigeria. It digitises the whole event lifecycle, from first client inquiry to post-event feedback, inside one branded workspace. On top of that it adds a public **vendor marketplace** and **event websites**, so every event can also advertise the platform.

**Vision:** become the operating system for every professional event planner in Africa. Every booking, every vendor, every guest, every naira, managed in one place.

| Proposition | What it means |
|---|---|
| One workspace | Leads, client CRM, budgets, vendors, tasks, guests and logistics, all connected |
| Africa-first payments | Flutterwave for NGN invoices, payment milestones, card, bank transfer, USSD (Paystack as fallback) |
| WhatsApp native | Automated reminders, confirmations, inbound replies and team alerts via GreenAPI + n8n |
| AI actions | Gemini generates timelines, budgets, vendor emails, run sheets and client emails via action cards |
| Event Day Mode | QR check-in, live counter, team board and incident log, mobile-first, works with poor signal |
| Lead → client pipeline | Track inquiries through consultation, proposal and negotiation to a won event |
| Marketplace + websites | Vendors register and get booked with escrow; every event gets a website from a template |

## 2. Problems we solve

Fragmented tools (WhatsApp, Excel, bank apps); payment chaos (screenshots, no audit trail); lost inquiries; RSVPs via WhatsApp polls (duplicates, gate crashes, wrong headcounts); vendor agreements scattered across chats; hours lost writing timelines and documents; no way to scale a team across concurrent events.

## 3. Personas

| Persona | Profile | Key need |
|---|---|---|
| **Chioma** (primary) | Solo planner, Lagos, 15–30 events/yr: weddings, birthdays, dinners | Look professional, get paid on time, manage guests without chaos |
| **Emeka** (secondary) | Agency director, Abuja, 50–80 events/yr, team of 6 | One dashboard for concurrent events and team coordination |
| **Amara** (tertiary) | Corporate events coordinator at a Lagos bank | Budget tracking and reporting that finance can see |
| **Vendor** (from designs) | Photographer, caterer, decorator, venue… | Get discovered, receive bookings, get paid safely |
| **Guest** | Invitee or ticket buyer | RSVP / buy a ticket, get a QR pass, find the venue |

## 4. Success metrics (from v1.0)

| Metric | Month 1 | Month 3 | Month 6 |
|---|---|---|---|
| Registered planners | 50 | 200 | 800 |
| Paying subscribers | 20 | 90 | 350 |
| Events created | 30 | 150 | 600 |
| Invoices processed | ₦5M | ₦30M | ₦120M |
| Guest QR check-ins | 500 | 5,000 | 25,000 |
| WhatsApp notifications | 2,000 | 20,000 | 100,000 |
| AI actions | 300 | 3,000 | 15,000 |
| Monthly churn | <10% | <7% | <5% |

Goals: >80% guest check-in via QR, 99.5% uptime, NPS after every event cycle.

## 5. Features

Status: **MVP** = launch; **Built now** = brief places it later but the owner asked for it in this build.

| Code | Feature | Detail | Status |
|---|---|---|---|
| F01 | Multi-tenant auth & workspaces | Email signup + verification, password reset, workspace wizard (name, logo, slug). Roles: Owner, Admin, Coordinator, Finance, Vendor Manager, Check-In Staff, Day-of Staff. Team invites by email link. RLS isolation by `workspace_id`. | MVP |
| F02 | Lead pipeline | Lead → Consultation → Proposal Sent → Negotiation → Won → Client. Source, event type/date, budget range, assignee, last contact. Public profile inquiries land here. | MVP |
| F03 | Client CRM & onboarding | Client profiles + event history, intake form builder with shareable link, event brief capture, contract upload with e-acknowledgement, client portal, conversation log. | MVP |
| F04 | Proposal generator | Branded proposal with packages and pricing; client accepts digitally → converts to an event. | Built now (V1.1) |
| F05 | Vendor & venue directory | Workspace vendor directory with categories, portfolio, pricing, rating and a **performance score** (attendance, timeliness, delivery, complaints). Assign to events: Contacted → Negotiating → Confirmed → Paid. Venue capacity, facilities, availability. | MVP |
| F06 | Budget & invoicing | Line items with **Estimated / Committed / Actual**, expense logging with receipts, branded PDF invoices, Flutterwave payment links, P&L per event. | MVP |
| F07 | Payment milestones | Booking fee, instalments, balance per invoice (`payment_schedule`); reminders 3 days before due (WF-14). | MVP |
| F08 | Timeline & tasks | Milestones on a calendar, tasks with assignee, due date, priority, phase and dependencies; WhatsApp/email reminders 48h and 2h before; run-of-show PDF. | MVP |
| F09 | Internal notes timeline | Timestamped team notes per event (venue changed, vendor replaced…). | MVP |
| F10 | Guests & RSVP | CSV import, tiers (General/VIP/VVIP), RSVP portal with meal/table preference, QR per confirmed guest, WhatsApp blast, seating, **waitlist** for full events, walk-ins. | MVP |
| F11 | Logistics checklist | Templates per event type; categories Decor, AV, Catering supplies, Transport, Power, Security; statuses Not Started → In Progress → Confirmed → Delivered / Issue; critical flag escalates on WhatsApp; team-lead sign-off. | MVP |
| F12 | Event Day Mode | One-tap Go Live, camera QR scanner, live counter + arrival feed, team task board, **incident log** with severity, emergency contacts, wrap-up + attendance export. Works offline after load. | MVP |
| F13 | Post-event | Feedback flow to guests and client, media delivery link, final invoice reconciliation, archive, testimonial capture to public profile. | MVP |
| F14 | Smart AI action cards | Generate Timeline, Estimate Budget, Write Vendor Email, Build Run Sheet, Draft Client Email, with the current event as context (Gemini via Worker). | MVP |
| F15 | WhatsApp hub | Outbound + inbound via GreenAPI + n8n; per-type on/off toggles in settings. | MVP |
| F16 | Document generator | Event brief, vendor contract, run-of-show, guest list (CSV/PDF with QR), final event report. | MVP |
| F17 | Basic analytics | Revenue (invoiced vs collected), events (upcoming/completed), guests (managed, avg attendance). | MVP |
| F18 | Planner public profile | `/p/[username]`: bio, portfolio, packages, testimonials, inquiry form → lead pipeline. | MVP |
| F19 | Subscriptions & billing | Free / Pro / Agency, Flutterwave recurring, limits enforced with upgrade prompts, 30-day Pro trial. | MVP |
| F20 | Recurring event templates | Clone an event's structure (tasks, vendors, checklists). | Built now (V1.1) |
| F21 | Advanced analytics | Full charts, vendor reliability, task completion, export. | V1.1 |
| F22 | Event website builder | `<event>.downtownevents.com` with RSVP, schedule, directions, gallery; **14 templates** (≥10 requested); drag-free section editor, colors and fonts; ticketing for paid events. | Built now (V1.2) |
| F23 | Vendor marketplace | **Vendor self-registration** (multi-step, KYC documents, packages, payout details), admin verification, public search and profiles, booking requests, escrow deposits, reviews, vendor dashboard, listing fee. | Built now (V1.2) |
| F24 | Equipment inventory | Owned assets assigned to events and returned. | V1.2 |
| F25 | AI voice notes to tasks | Voice note → Gemini → task. | V2.0 |
| F26 | White-label licensing | Branded platform for large agencies. | V2.0 |
| — | Ticketing (from designs) | Free/paid ticket types, QR tickets by email, door check-in, wallet-style ticket page. | Built now |
| — | Event invitation templates | 10 shareable/printable invitation card designs with RSVP link + QR. | Built now |

## 6. Architecture

| Layer | Choice |
|---|---|
| Frontend | Multi-page HTML/CSS/vanilla JS, no framework, no build step. Cloudflare Pages. Mobile-first. |
| Auth & data | Supabase Auth + Postgres. Every tenant table carries `workspace_id`; RLS on all tables. Storage buckets: `media`, `qr`, `documents`, `receipts`. |
| Edge | Cloudflare Workers: Flutterwave proxy + webhook, QR validation/generation, Gemini proxy. Secrets never ship to the browser. |
| Automation | n8n (WF-01…WF-15 + marketplace flows). The app and Workers call n8n webhooks. |
| AI | Google Gemini via the Worker, invoked from action cards. |
| Payments | Flutterwave (payment links, milestones, recurring plans); Paystack documented as fallback. |
| WhatsApp | GreenAPI, outbound and inbound (WF-13). |

Demo mode: with no Supabase keys configured the app runs entirely in the browser on seeded demo data so every flow can be clicked through.

## 7. Page inventory

| Brief URL | File | Purpose |
|---|---|---|
| `/` | `index.html` | Landing |
| `/pricing` | `pricing.html` | Plans + checkout |
| `/p/[username]` | `profile.html?u=` | Planner public profile + inquiry form |
| `/rsvp/[event_slug]` | `site.html?s=` (RSVP section) / `rsvp.html?e=` | Guest RSVP |
| `/login`, `/signup`, `/forgot-password` | `login.html`, `signup.html`, `forgot.html` | Auth + workspace wizard |
| `/app/dashboard` … `/app/settings` | `dashboard.html#…` | Workspace app (dashboard, leads, clients, events, vendors, AI, analytics, documents, team, settings) |
| `/app/events/[id]` | `dashboard.html#event/<id>/<tab>` | Overview, guests, vendors, budget, invoices, tasks, logistics, notes, docs, website, tickets |
| `/app/events/[id]/live` | `live.html?e=` | Event Day Mode |
| `/app/events/[id]/close` | `dashboard.html#event/<id>/close` | Post-event |
| Marketplace | `marketplace.html`, `vendor.html?id=`, `vendor-register.html`, `vendor-dashboard.html` | Vendors |
| Websites | `templates.html`, `builder.html?e=`, `site.html?s=` | Event websites |
| Tickets | `tickets.html?e=`, `ticket.html?code=` | Ticketing |
| Guest | `discover.html`, `account.html` | Discovery and guest account |
| Admin | `admin.html` | Vendor verification, disputes, platform stats |
| Forms | `intake.html?f=`, `feedback.html?e=` | Client intake, post-event feedback |

## 8. Data model

See `supabase/migrations/` for the full schema. Core tables from the brief: `workspaces, workspace_members, leads, clients, events, event_notes, vendors, event_vendors, guests, waitlist, tasks, budget_items, invoices, payment_schedule, logistics, incidents, documents, feedback, notifications_log, subscriptions`. Added for the marketplace and websites: `vendor_packages, vendor_reviews, bookings, payments, event_sites, ticket_types, orders, tickets, threads, messages, intake_forms, proposals`.

## 9. Automations (n8n)

WF-01 RSVP confirmation + QR · WF-02 RSVP reminder 72h before · WF-03 task reminders (daily 08:00) · WF-04 invoice payment link delivery · WF-05 Flutterwave payment webhook · WF-06 subscription billing · WF-07 vendor day-before reminder · WF-08 event-day 07:00 team briefing · WF-09 post-event feedback · WF-10 AI document generation · WF-11 new workspace onboarding · WF-12 critical issue escalation · WF-13 inbound WhatsApp router · WF-14 payment milestone reminder · WF-15 guest cancellation + waitlist.
Marketplace additions: WF-16 vendor registration review · WF-17 booking request / response · WF-18 ticket delivery · WF-19 escrow release after event.

## 10. Pricing

| | Free | Pro ₦15k/mo | Agency ₦35k/mo |
|---|---|---|---|
| Active events | 1 | 10 | Unlimited |
| Guests per event | 50 | 500 | Unlimited |
| Team members | 1 | 3 | 10 |
| Lead pipeline | 5 leads | ✓ | ✓ |
| Payment milestones | 1 per event | ✓ | ✓ |
| AI actions, WhatsApp, documents | — | ✓ | ✓ |
| QR check-in, budget & invoicing | ✓ | ✓ | ✓ |
| Analytics | Basic | Full | Full + export |
| Custom branding | — | — | ✓ |
| Trial | Forever free | 30 days | 30 days |

Annual billing saves 20% (from designs). **Vendors** pay a ₦8k/month listing fee (the design's "Starter" plan). Other revenue: 0.5% transaction fee above the free threshold, marketplace commission on bookings, sponsored placement, certification, white-label.

## 11. Roadmap

MVP (F01–F03, F05–F19, WF-01–15) → V1.1 (F04, F20, F21, onboarding tours, sandbox) → V1.2 (F22, F23, F24, multi-currency) → V2.0 (F25, F26, multi-location, native apps). In this build F04, F20, F22, F23, ticketing and invitations are pulled forward.

## 12. Risks

Flutterwave instability (retry + queue in WF-05/06, Paystack fallback) · WhatsApp number bans (templates, <200/hr) · RLS mistakes (two-workspace isolation test) · low-end phone cameras (lightweight scanner, manual code entry) · WF-13 mis-routing (strict phone lookup, unknown → planner) · scope creep · venue connectivity (guest list cached for offline check-in) · Gemini latency (loading states).

## 13. Launch checklist

Infrastructure: Supabase prod with backups; Cloudflare Pages + Workers; env vars; custom domain + SSL; n8n with all workflows; GreenAPI number warmed + inbound webhook.
Security: RLS audit with two workspaces; no secret keys in the frontend; Flutterwave signature verification; WAF; auth rate limiting.
Features: all MVP features QA'd; lead → event conversion; milestone → link → paid → webhook; waitlist auto-promotion; inbound WhatsApp routing; QR on 3+ devices incl. budget Android; Event Day Mode on iOS Safari + Android Chrome; incident log in post-event report.
Business: Flutterwave plans for Pro/Agency; trial logic; Terms and Privacy pages; support channel; analytics; 20 beta planners.
