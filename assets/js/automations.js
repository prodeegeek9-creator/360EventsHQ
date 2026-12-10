// Automation bus: every important action emits a domain event.
// Each event is (1) logged, (2) turned into in-app notifications, and
// (3) POSTed to n8n at  N8N_WEBHOOK_BASE + "/" + event  when configured.
// The matching n8n workflows live in /n8n and are documented in docs/ARCHITECTURE.md.
import { CONFIG } from "./config.js";
import { db } from "./db.js";

export const EVENTS = {
  "user.signed_up": "Welcome email + onboarding drip",
  "vendor.registered": "Notify admins to verify; send vendor 'application received' email",
  "vendor.approved": "Send vendor 'you're live' email, publish to marketplace",
  "vendor.rejected": "Send vendor the reason and how to re-apply",
  "booking.requested": "Email + WhatsApp the vendor; notify the planner it was sent",
  "booking.accepted": "Email planner with deposit link",
  "booking.declined": "Email planner with 3 alternative vendors",
  "booking.deposit_paid": "Receipt to planner; tell vendor the date is secured",
  "booking.completed": "Release escrow to vendor after 48h unless disputed; ask planner for review",
  "booking.disputed": "Freeze escrow; open support ticket",
  "event.created": "Create default checklist; suggest vendors",
  "site.published": "Send planner the live link + share kit",
  "invites.sent": "Deliver invitation emails / WhatsApp to each guest",
  "rsvp.submitted": "Confirmation to guest; update planner's headcount; alert caterer near cutoff",
  "ticket.purchased": "Email QR ticket + wallet pass to buyer",
  "ticket.checked_in": "Live headcount update",
  "payment.succeeded": "Record payment, issue receipt",
  "subscription.started": "Start trial reminder sequence (day 7, 12, 14)",
  "review.submitted": "Recalculate vendor rating; thank reviewer",
  "message.sent": "Email/push the other party if offline",
};

export async function emit(event, payload = {}, { notify = [] } = {}) {
  const entry = { event, payload, at: new Date().toISOString(), delivered: false, target: null };
  if (CONFIG.N8N_WEBHOOK_BASE) {
    entry.target = `${CONFIG.N8N_WEBHOOK_BASE.replace(/\/$/, "")}/${event}`;
    try {
      const r = await fetch(entry.target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, payload, sent_at: entry.at, source: "web" }) });
      entry.delivered = r.ok;
    } catch (e) { entry.error = String(e); }
  }
  try { if (db.mode === "demo") await db.insert("automation_log", entry); } catch {}
  for (const n of notify) {
    if (!n.user_id) continue;
    try { await db.insert("notifications", { read: false, type: event.split(".")[0], ...n }); } catch {}
  }
  return entry;
}
