// F14 Smart AI action cards. Production: Cloudflare Worker /ai -> Gemini with event context
// (WF-10 stores generated documents). Without WORKER_URL, deterministic offline generators
// produce useful drafts from the same context so the feature works in demo mode.
import { CONFIG } from "./config.js";
import { db } from "./db.js";
import { money, fmtDate } from "./ui.js";
import { emit } from "./automations.js";

export const ACTIONS = [
  { id: "timeline", title: "Generate Timeline", icon: "calendar-range", desc: "A planning timeline from today to the event, by phase." },
  { id: "budget", title: "Estimate Budget", icon: "calculator", desc: "Cost breakdown by category for this event type and guest count." },
  { id: "vendor_email", title: "Write Vendor Email", icon: "mail", desc: "A professional enquiry or confirmation to a vendor.", input: "Which vendor and what do you need?" },
  { id: "run_sheet", title: "Build Run Sheet", icon: "list-ordered", desc: "Minute-by-minute run-of-show for the event day." },
  { id: "client_email", title: "Draft Client Email", icon: "message-square-text", desc: "Follow-up, reminder or thank-you to your client.", input: "What is the email about?" },
];

export async function contextFor(eventId) {
  const ev = await db.get("events", eventId);
  const [client, vendors, budget, tasks, guests, site] = await Promise.all([
    ev.client_id ? db.get("clients", ev.client_id) : null, db.list("event_vendors", { eq: { event_id: ev.id } }), db.list("budget_items", { eq: { event_id: ev.id } }),
    db.list("tasks", { eq: { event_id: ev.id } }), db.list("guests", { eq: { event_id: ev.id } }), db.findOne("event_sites", { eq: { event_id: ev.id } }),
  ]);
  const vmap = {}; for (const v of vendors) vmap[v.vendor_id] = (await db.get("vendors", v.vendor_id))?.business_name;
  return { event: ev, client, vendors: vendors.map((v) => ({ ...v, name: vmap[v.vendor_id] })), budget, tasks, guests: { total: guests.length, attending: guests.filter((g) => g.rsvp_status === "attending").length }, schedule: site?.content?.schedule || [] };
}

export async function runAction(action, eventId, input = "") {
  const ctx = await contextFor(eventId);
  let text;
  if (CONFIG.WORKER_URL) {
    const headers = { "Content-Type": "application/json" };
    if (db.mode === "supabase") { const { data } = await db.sb.auth.getSession(); if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`; }
    const r = await fetch(CONFIG.WORKER_URL.replace(/\/$/, "") + "/ai", { method: "POST", headers, body: JSON.stringify({ action, input, context: ctx }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "AI service unavailable — try again in a moment.");
    text = (await r.json()).text;
  } else {
    await new Promise((r) => setTimeout(r, 450));
    text = OFFLINE[action](ctx, input);
  }
  await emit("ai.action", { action, event_id: eventId });
  return text;
}

const ws = (n) => " ".repeat(n);
const daysTo = (d) => Math.round((new Date(d + "T00:00:00") - new Date()) / 864e5);
const shares = {
  wedding: { Venue: 0.25, Catering: 0.3, Decoration: 0.12, Photography: 0.08, Entertainment: 0.06, Attire: 0.08, Stationery: 0.02, Transport: 0.03, Contingency: 0.06 },
  corporate: { Venue: 0.3, Catering: 0.25, "AV & production": 0.18, Branding: 0.08, Entertainment: 0.05, Photography: 0.04, Logistics: 0.04, Contingency: 0.06 },
  conference: { Venue: 0.28, "AV & production": 0.2, Catering: 0.22, Speakers: 0.1, Marketing: 0.06, Staff: 0.06, Contingency: 0.08 },
  default: { Venue: 0.25, Catering: 0.32, Decoration: 0.12, Entertainment: 0.1, Photography: 0.06, Logistics: 0.07, Contingency: 0.08 },
};
const perHead = { wedding: 28000, traditional: 25000, corporate: 30000, conference: 40000, birthday: 22000, party: 18000, memorial: 12000, religious: 9000, baby: 15000, concert: 20000 };

const OFFLINE = {
  timeline: ({ event: e }) => {
    const d = daysTo(e.date);
    const steps = [[0.95, "Lock budget, guest count and venue"], [0.85, "Shortlist and book key vendors (catering, photography, decor)"], [0.7, "Publish event website and send save-the-dates"],
      [0.55, "Send invitations with RSVP link (WhatsApp blast)"], [0.4, "Pay vendor deposits; confirm contracts"], [0.3, "Design walkthrough with decorator; finalise menu tasting"],
      [0.2, "Chase pending RSVPs; start seating plan"], [0.1, "Confirm final headcount with caterer; print QR check-in list"], [0.04, "Vendor day-before reminders; team briefing pack"], [0, "Event day — Go Live, QR check-in, run sheet"]];
    return `PLANNING TIMELINE — ${e.title}\n${fmtDate(e.date)} · ${e.venue || "venue TBC"} · ${e.guest_count} guests\n\n` +
      steps.map(([p, s]) => { const dt = new Date(e.date + "T00:00:00"); dt.setDate(dt.getDate() - Math.round(d * p)); return `• ${fmtDate(dt.toISOString().slice(0, 10))}  —  ${s}`; }).join("\n") +
      `\n\nPost-event (+2 days): thank-you message, feedback request, final invoice and media delivery.`;
  },
  budget: ({ event: e }) => {
    const total = e.budget || (perHead[e.type] || 20000) * (e.guest_count || 100);
    const s = shares[e.type] || shares.default;
    return `BUDGET ESTIMATE — ${e.title}\n${e.guest_count} guests · ${e.type} · ${e.city || "Nigeria"}\nTotal: ${money(total)}  (≈ ${money(Math.round(total / Math.max(1, e.guest_count)))} per guest)\n\n` +
      Object.entries(s).map(([k, v]) => `${(k + ws(20)).slice(0, 20)} ${money(Math.round(total * v)).padStart(14)}   (${Math.round(v * 100)}%)`).join("\n") +
      `\n\nTip: keep 5–10% contingency for diesel, logistics and last-minute guest growth.`;
  },
  vendor_email: ({ event: e }, input) => `Subject: Enquiry — ${e.title}, ${fmtDate(e.date)}\n\nGood day,\n\nI'm planning ${e.title} on ${fmtDate(e.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} at ${e.venue || "a venue in " + (e.city || "Lagos")}, for about ${e.guest_count} guests.\n\n${input ? `We need: ${input}.\n\n` : ""}Could you share:\n1. Availability for this date\n2. Your packages and pricing\n3. Deposit and payment terms\n4. Setup time and anything you need from the venue\n\nPayments go through Downtown Events escrow, so your deposit is secured once we confirm.\n\nThank you,\n[Your name]\n[Business] · [WhatsApp]`,
  run_sheet: ({ event: e, schedule }) => {
    const items = schedule.length ? schedule : [{ time: e.start_time || "2:00 PM", title: "Guest arrival", place: e.venue }];
    return `RUN OF SHOW — ${e.title}\n${fmtDate(e.date)} · ${e.venue}\n\n` + [
      ["-3:00", "Vendors arrive; decor + AV setup", "Coordinator"], ["-1:30", "Sound check; catering setup", "AV / Caterer"], ["-0:45", "Team briefing; check-in desk opens (QR scanner)", "Check-In Staff"],
      ...items.map((s) => [s.time, `${s.title}${s.place ? " — " + s.place : ""}`, "Lead planner"]), ["+0:30 after", "Close check-in; export attendance", "Check-In Staff"], ["End", "Vendor breakdown; final walk-through; incident log review", "Coordinator"],
    ].map(([t, w, o]) => `${(t + ws(12)).slice(0, 12)} ${(w + ws(56)).slice(0, 56)} ${o}`).join("\n");
  },
  client_email: ({ event: e, client }, input) => `Subject: ${input ? input.charAt(0).toUpperCase() + input.slice(1) : "Update on " + e.title}\n\nDear ${client?.full_name?.split(" ")[0] || "there"},\n\nI hope you're well. ${input ? `I'm writing about ${input}. ` : ""}Here's where we are with ${e.title} (${fmtDate(e.date)}, ${daysTo(e.date)} days to go):\n\n• Vendors: confirmed bookings are secured through escrow\n• Guests: RSVPs are coming in through your event website\n• Payments: your next milestone details are in your client portal\n\nIf anything changes on your side, just reply here or on WhatsApp.\n\nWarm regards,\n[Your name]`,
};
