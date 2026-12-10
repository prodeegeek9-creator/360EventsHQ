// Automation bus: every important action emits a domain event.
// Each event is (1) logged, (2) turned into in-app notifications, and
// (3) POSTed to n8n at  N8N_WEBHOOK_BASE + "/" + event  when configured.
// The matching n8n workflows live in /n8n and are documented in docs/ARCHITECTURE.md.
import { CONFIG } from "./config.js";
import { db } from "./db.js";

// Each domain event -> [n8n workflow id, what the workflow does]. Scheduled workflows (WF-02, 03, 07, 08, 09, 14,
// 19 sweep) are cron-triggered in n8n and read Supabase directly, so they have no client event.
export const EVENTS = {
  "workspace.created": ["WF-11", "Onboarding: welcome email + WhatsApp, 30-day Pro trial started, day-3/7/25 nudges"],
  "user.signed_up": ["WF-11", "Welcome email for guests/vendors; planners continue in workspace.created"],
  "team.invited": ["WF-11", "Email + WhatsApp the invite link with role"],
  "lead.created": ["WF-13", "Notify planner of new lead (form, profile or WhatsApp)"],
  "lead.converted": ["—", "Log conversion; create client portal link"],
  "proposal.sent": ["WF-04", "Email/WhatsApp proposal link to the client"],
  "proposal.accepted": ["WF-04", "Create invoice + milestones, notify planner"],
  "event.created": ["WF-03", "Default checklist created; tasks feed the 08:00 reminder digest"],
  "event.live": ["WF-08", "Event Day Mode opened: brief the team, start live headcount"],
  "event.completed": ["WF-09 / WF-19", "Send feedback forms 24h later; queue vendor escrow release"],
  "logistics.escalated": ["WF-12", "Critical logistics item not confirmed: alert owner"],
  "incident.critical": ["WF-12", "WhatsApp + email the owner and coordinators immediately"],
  "invoice.created": ["WF-04", "Email/WhatsApp the invoice PDF and Flutterwave payment link"],
  "milestone.link_sent": ["WF-14", "Milestone payment link delivered (also sent 3 days before due by cron)"],
  "invoice.payment": ["WF-05", "Payment recorded against invoice; receipt to client"],
  "payment.succeeded": ["WF-05", "Verify webhook, record payment, send receipt"],
  "subscription.paid": ["WF-06", "Activate plan, receipt, schedule renewal reminders"],
  "invites.sent": ["WF-01", "Deliver invitations by WhatsApp/email with RSVP link"],
  "rsvp.submitted": ["WF-01 / WF-02", "Confirmation + QR pass to guest; reminder 72h before"],
  "waitlist.joined": ["WF-15", "Tell the guest their waitlist position"],
  "guest.cancelled": ["WF-15", "Promote next waitlisted guest and send them an invite"],
  "guest.checked_in": ["—", "Live headcount"],
  "ticket.purchased": ["WF-18", "Email + WhatsApp QR tickets to buyer"],
  "ticket.checked_in": ["—", "Live headcount"],
  "feedback.submitted": ["WF-09", "Store rating; low score alerts planner; testimonials go to profile"],
  "ai.action": ["WF-10", "Gemini document/action generation log"],
  "vendor.registered": ["WF-16", "Notify admins to verify KYC; 'application received' to vendor"],
  "vendor.approved": ["WF-16", "'You're live' email + WhatsApp; listing published"],
  "vendor.rejected": ["WF-16", "Reason + how to re-apply"],
  "vendor.suspended": ["WF-16", "Listing hidden; vendor told why"],
  "booking.requested": ["WF-17", "Email + WhatsApp the vendor; 24h response reminder"],
  "booking.accepted": ["WF-17", "Planner gets deposit link"],
  "booking.declined": ["WF-17", "Planner gets 3 alternative vendors"],
  "booking.deposit_paid": ["WF-17 / WF-07", "Receipt; date blocked; vendor reminded the day before"],
  "booking.completed": ["WF-19", "Release escrow minus platform fee; ask planner for a review"],
  "booking.disputed": ["WF-19", "Freeze escrow; open support case for admin"],
  "review.submitted": ["—", "Recalculate vendor rating"],
  "message.sent": ["WF-13", "Notify the other party by WhatsApp/email if offline"],
};
export const wfFor = (ev) => (EVENTS[ev] || ["—", ""])[0];
export const describe = (ev) => (EVENTS[ev] || ["", ""])[1];


export async function emit(event, payload = {}, { notify = [] } = {}) {
  const entry = { event, payload, at: new Date().toISOString(), delivered: false, target: null };
  if (CONFIG.N8N_WEBHOOK_BASE) {
    entry.target = `${CONFIG.N8N_WEBHOOK_BASE.replace(/\/$/, "")}/${event}`;
    try {
      const r = await fetch(entry.target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, payload, sent_at: entry.at, source: "web" }) });
      entry.delivered = r.ok;
    } catch (e) { entry.error = String(e); }
  }
  try { await db.insert("automation_log", { ...entry, workspace_id: payload.workspace_id || null, workflow: wfFor(event) }); } catch {}
  for (const n of notify) {
    if (!n.user_id) continue;
    try { await db.insert("notifications", { read: false, type: event.split(".")[0], ...n }); } catch {}
  }
  return entry;
}
