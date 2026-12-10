// Domain operations — the single place where entities get linked together.
// Pages call these; these write rows and emit automation events (see automations.js + n8n/).
// Entity map and flows: docs/ARCHITECTURE.md
import { CONFIG, PLANS } from "./config.js";
import { db, uid } from "./db.js";
import { emit } from "./automations.js";
import { pay, paymentLink, worker } from "./payments.js";
import { slugify } from "./ui.js";
import { TEMPLATES, defaultContent } from "./templates.js";

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date((d || today()) + "T00:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
// In Supabase mode anonymous/public actions go through SECURITY DEFINER functions (supabase/migrations/*_public_functions.sql)
// and money movement is confirmed server-side by the Worker. Demo mode does the same work locally.
const SB = db.mode === "supabase";
const admins = async () => (await db.list("profiles", { eq: { role: "admin" } })).map((a) => a.id);

// =====================================================================
// F01 — accounts, workspaces, team
// =====================================================================
export async function signUp({ email, password, full_name, role, phone }) {
  const user = await db.signUp({ email, password, full_name, role, phone });
  await emit("user.signed_up", { user_id: user.id, email, role, phone });
  return user;
}

export async function createWorkspace(user, { name, slug, city, logo_url, phone }) {
  slug = await uniqueSlug("workspaces", slugify(slug || name));
  const ws = await db.insert("workspaces", { owner_id: user.id, name, slug, city: city || "", logo_url: logo_url || "", phone: phone || "", email: user.email, plan: "pro",
    plan_expires_at: addDays(today(), CONFIG.TRIAL_DAYS), public: true, bio: "", packages: [], specialties: [], rating: 0, events_count: 0,
    settings: { whatsapp: { rsvp: true, reminders: true, invoices: true, tasks: true, vendor: true, briefing: true, feedback: true } } });
  if (!SB) { // in Supabase the workspaces_owner trigger adds the owner membership + trial subscription
  await db.insert("workspace_members", { workspace_id: ws.id, user_id: user.id, role: "owner", status: "active", email: user.email, full_name: user.full_name, phone: user.phone || "" });
  await db.update("profiles", user.id, { workspace_id: ws.id });
  await db.insert("subscriptions", { workspace_id: ws.id, owner_id: user.id, plan: "pro", interval: "monthly", status: "trialing", started_at: today(), expires_at: ws.plan_expires_at });
  }
  await emit("workspace.created", { workspace_id: ws.id, name, owner_email: user.email, owner_phone: user.phone }); // WF-11
  return ws;
}
async function uniqueSlug(table, base, field = "slug") {
  let s = base || uid().slice(0, 6), n = 1;
  while (await db.findOne(table, { eq: { [field]: s } })) s = `${base}-${++n}`;
  return s;
}

/** The workspace + member record for a signed-in planner. */
export async function workspaceFor(user) {
  const m = await db.findOne("workspace_members", { eq: { user_id: user.id, status: "active" } });
  if (!m) return null;
  return { ws: await db.get("workspaces", m.workspace_id), member: m };
}

export async function inviteMember(ws, { email, full_name, role, phone }) {
  const limit = PLANS[ws.plan]?.seats;
  const count = (await db.list("workspace_members", { eq: { workspace_id: ws.id } })).length;
  if (limit && count >= limit) throw new Error(`Your ${PLANS[ws.plan].name} plan includes ${limit} team seat(s). Upgrade to add more.`);
  const token = uid("inv_");
  const m = await db.insert("workspace_members", { workspace_id: ws.id, user_id: null, role, status: "invited", email: email.toLowerCase(), full_name: full_name || "", phone: phone || "", invite_token: token });
  await emit("team.invited", { workspace_id: ws.id, member_id: m.id, workspace: ws.name, email, role, link: `${location.origin}/signup.html?invite=${token}` });
  return m;
}
export async function acceptInvite(user, token) {
  if (SB) return { workspace_id: await db.rpc("accept_invite", { p_token: token }) };
  const m = await db.findOne("workspace_members", { eq: { invite_token: token } });
  if (!m) throw new Error("This invite link is no longer valid.");
  await db.update("workspace_members", m.id, { user_id: user.id, status: "active", full_name: user.full_name, invite_token: null });
  await db.update("profiles", user.id, { workspace_id: m.workspace_id });
  return m;
}

export async function usage(ws) {
  const events = (await db.list("events", { eq: { workspace_id: ws.id } })).filter((e) => !["completed", "cancelled", "archived"].includes(e.status));
  const leads = await db.list("leads", { eq: { workspace_id: ws.id } });
  return { plan: PLANS[ws.plan] || PLANS.free, activeEvents: events.length, leads: leads.length };
}
export async function assertLimit(ws, kind, extra = {}) {
  const { plan, activeEvents, leads } = await usage(ws);
  if (kind === "event" && plan.events && activeEvents >= plan.events) throw new Error(`The ${plan.name} plan allows ${plan.events} active event(s). Upgrade on the Billing tab.`);
  if (kind === "lead" && plan.leads && leads >= plan.leads) throw new Error(`The ${plan.name} plan allows ${plan.leads} leads. Upgrade to track more.`);
  if (kind === "guests" && plan.guests && extra.count > plan.guests) throw new Error(`The ${plan.name} plan allows ${plan.guests} guests per event.`);
  if (kind === "ai" && !plan.ai) throw new Error("AI actions are included in Pro and Agency.");
  if (kind === "docs" && !plan.docs) throw new Error("The document generator is included in Pro and Agency.");
}

// =====================================================================
// F02 / F03 / F04 / F18 — leads, clients, intake, proposals, public profile
// =====================================================================
export const LEAD_STAGES = [["lead", "Lead"], ["consultation", "Consultation"], ["proposal", "Proposal Sent"], ["negotiation", "Negotiation"], ["won", "Won"], ["lost", "Lost"]];

export async function createLead(wsId, f, source = "Manual") {
  const ws = await db.get("workspaces", wsId);
  await assertLimit(ws, "lead");
  const lead = await db.insert("leads", { workspace_id: wsId, full_name: f.full_name, email: f.email || "", phone: f.phone || "", source: f.source || source, stage: "lead",
    event_type: f.event_type || "", event_date: f.event_date || "", budget_range: f.budget_range || "", notes: f.notes || "", guest_count: Number(f.guest_count || 0) || null,
    location: f.location || "", assigned_to: f.assigned_to || ws.owner_id, last_contact_at: new Date().toISOString(), client_id: null });
  await emit("lead.created", { workspace_id: wsId, lead_id: lead.id, name: lead.full_name, source: lead.source }, { notify: [{ user_id: ws.owner_id, title: `New lead: ${lead.full_name}`, body: `${lead.event_type || "Event"} · ${lead.source}`, link: "dashboard.html#leads" }] });
  return lead;
}
export async function moveLead(leadId, stage) {
  const lead = await db.update("leads", leadId, { stage, last_contact_at: new Date().toISOString() });
  if (stage === "won" && !lead.client_id) return convertLead(lead);
  return lead;
}
/** Won lead → client record (and optionally an event). */
export async function convertLead(lead, { createEventToo = false, user } = {}) {
  const client = await db.insert("clients", { workspace_id: lead.workspace_id, lead_id: lead.id, full_name: lead.full_name, email: lead.email, phone: lead.phone, company: "", source: lead.source, notes: lead.notes, portal_token: uid("ptl_") });
  await db.update("leads", lead.id, { stage: "won", client_id: client.id });
  let event = null;
  if (createEventToo && user) event = await createEvent(user, { workspace_id: lead.workspace_id, client_id: client.id, title: `${lead.full_name} — ${lead.event_type || "event"}`, type: (lead.event_type || "party").toLowerCase(), date: lead.event_date || addDays(today(), 90), guest_count: lead.guest_count || 100 });
  await emit("lead.converted", { lead_id: lead.id, client_id: client.id, event_id: event?.id });
  return { client, event };
}
export async function submitIntake(form, answers) {
  if (SB) { const id = await db.rpc("submit_intake", { p_form: form.id, p: answers }); await emit("lead.created", { workspace_id: form.workspace_id, lead_id: id, source: "Intake form" }); return { id }; }
  await db.insert("intake_responses", { form_id: form.id, workspace_id: form.workspace_id, answers });
  return createLead(form.workspace_id, { ...answers, source: "Intake form" });
}
export async function profileInquiry(ws, f) {
  if (SB) { const id = await db.rpc("profile_inquiry", { p_slug: ws.slug, p: f }); await emit("lead.created", { workspace_id: ws.id, lead_id: id, source: "Public profile" }); return { id }; }
  return createLead(ws.id, { ...f, source: "Public profile" });
}

export async function createProposal(ws, { client_id, lead_id, title, event_type, event_date, guest_count, packages, notes }) {
  const total = packages.reduce((s, p) => s + Number(p.price || 0), 0);
  const p = await db.insert("proposals", { workspace_id: ws.id, client_id: client_id || null, lead_id: lead_id || null, title, event_type, event_date, guest_count: Number(guest_count || 0), packages, notes: notes || "", total, status: "sent", token: uid("prp_") });
  if (lead_id) await db.update("leads", lead_id, { stage: "proposal", last_contact_at: new Date().toISOString() });
  await emit("proposal.sent", { proposal_id: p.id, link: `${location.origin}/proposal.html?t=${p.token}` });
  return p;
}
export async function acceptProposal(p) {
  if (SB) { const r = await db.rpc("accept_proposal", { p_token: p.token }); await emit("proposal.accepted", { proposal_id: p.id, event_id: r.event_id, invoice_id: r.invoice_id }); return { id: r.event_id, invoice_id: r.invoice_id }; }
  const ws = await db.get("workspaces", p.workspace_id);
  let client = p.client_id ? await db.get("clients", p.client_id) : null;
  if (!client && p.lead_id) client = (await convertLead(await db.get("leads", p.lead_id))).client;
  const owner = await db.get("profiles", ws.owner_id);
  const ev = await createEvent(owner, { workspace_id: ws.id, client_id: client?.id, title: p.title, type: p.event_type || "party", date: p.event_date, guest_count: p.guest_count, budget: p.total });
  const inv = await createInvoice(ws, { event_id: ev.id, client_id: client?.id, items: p.packages.map((x) => ({ desc: x.name, qty: 1, price: Number(x.price) })), milestones: defaultMilestones(p.total, ev.date) });
  await db.update("proposals", p.id, { status: "accepted", accepted_at: new Date().toISOString(), event_id: ev.id, invoice_id: inv.id });
  await emit("proposal.accepted", { proposal_id: p.id, event_id: ev.id }, { notify: [{ user_id: ws.owner_id, title: "Proposal accepted 🎉", body: p.title, link: `dashboard.html#event/${ev.id}` }] });
  return ev;
}

// =====================================================================
// Events (F08, F20, F22)
// =====================================================================
export const PHASES = ["Planning", "Vendors", "Design", "Guests", "Logistics", "Final prep", "Event day", "Post-event"];
const TASK_TEMPLATES = {
  default: [["Set budget and guest count", 120, "Planning"], ["Book venue", 100, "Vendors"], ["Shortlist vendors", 90, "Vendors"], ["Publish event website", 75, "Guests"],
    ["Send invitations", 60, "Guests"], ["Pay vendor deposits", 45, "Vendors"], ["Chase pending RSVPs", 21, "Guests"], ["Confirm final headcount with caterer", 10, "Final prep"],
    ["Print seating chart & QR check-in list", 3, "Final prep"], ["Team briefing", 0, "Event day"], ["Send thank-you & feedback request", -2, "Post-event"]],
};
// Checklist templates per event type (10): the default checklist plus the steps specific to that kind of event.
const TASK_EXTRAS = {
  wedding: [["Book officiant / church or registry", 110, "Vendors"], ["Menu tasting with caterer", 40, "Design"], ["Dress & suit fittings", 30, "Design"], ["Order of service printed", 7, "Final prep"], ["Rehearsal with bridal party", 1, "Final prep"]],
  traditional: [["Agree list of items with the bride's family", 90, "Planning"], ["Book MC fluent in the family's language", 80, "Vendors"], ["Order aso-ebi fabric and share prices", 75, "Design"], ["Confirm traditional items (kola, drinks, gifts)", 14, "Logistics"], ["Brief family elders on programme", 2, "Final prep"]],
  corporate: [["Agree objectives and KPIs with stakeholders", 110, "Planning"], ["Approve branding and stage design", 45, "Design"], ["Collect speaker slides", 7, "Final prep"], ["AV technical rehearsal", 1, "Final prep"], ["Send attendee survey and report to client", -3, "Post-event"]],
  conference: [["Open call for speakers", 120, "Planning"], ["Set up ticket types and early-bird pricing", 100, "Guests"], ["Publish agenda on the event site", 45, "Guests"], ["Print badges and lanyards", 5, "Final prep"], ["Share session recordings", -5, "Post-event"]],
  birthday: [["Choose theme and colour palette", 60, "Design"], ["Order cake", 14, "Vendors"], ["Plan surprise moment / toasts", 10, "Design"], ["Prepare party favours", 5, "Final prep"]],
  party: [["Book DJ / live band", 45, "Vendors"], ["Plan drinks and bar service", 21, "Vendors"], ["Arrange security and gate list", 7, "Logistics"], ["Confirm noise permit / estate approval", 7, "Logistics"]],
  memorial: [["Confirm service venue and clergy", 30, "Vendors"], ["Prepare programme and tribute brochure", 14, "Design"], ["Collect photos for slideshow", 10, "Design"], ["Arrange reception catering", 10, "Vendors"], ["Thank-you notes to family and friends", -7, "Post-event"]],
  religious: [["Confirm programme with church/mosque leadership", 45, "Planning"], ["Book choir / praise team", 30, "Vendors"], ["Arrange ushers and seating", 7, "Logistics"], ["Prepare offering/thanksgiving logistics", 3, "Final prep"]],
  baby: [["Choose naming ceremony officiant", 21, "Vendors"], ["Order souvenirs", 14, "Vendors"], ["Plan gift table and registry", 10, "Guests"], ["Prepare quiet room for mother and baby", 2, "Final prep"]],
  concert: [["Sign artist contracts and riders", 90, "Vendors"], ["Set up ticket tiers on the event site", 75, "Guests"], ["Stage, lighting and sound plot approved", 30, "Design"], ["Security and crowd-control plan", 14, "Logistics"], ["Sound check", 0, "Event day"]],
};
for (const [type, extra] of Object.entries(TASK_EXTRAS)) TASK_TEMPLATES[type] = [...TASK_TEMPLATES.default, ...extra].sort((a, b) => b[1] - a[1]);
const LOGISTICS_TEMPLATES = {
  wedding: [["Decor", "Centrepieces", 30], ["Decor", "Stage backdrop", 1], ["AV Equipment", "Wireless mics", 4], ["AV Equipment", "Speakers + mixer", 1], ["Power", "Generator (backup)", 1], ["Transport", "Bridal car", 1], ["Catering Supplies", "Chafing dishes", 30], ["Security", "Gate staff", 6]],
  corporate: [["AV Equipment", "Projector + screens", 2], ["AV Equipment", "Lectern mic", 1], ["Decor", "Branded backdrop", 1], ["Power", "Generator (backup)", 1], ["Security", "Accreditation desk", 1], ["Catering Supplies", "Coffee station", 2]],
  default: [["Decor", "Table décor", 10], ["AV Equipment", "Sound system", 1], ["Power", "Generator (backup)", 1], ["Security", "Gate staff", 2], ["Catering Supplies", "Serving ware", 1]],
};

export async function createEvent(user, f) {
  const wsId = f.workspace_id || user.workspace_id;
  const ws = await db.get("workspaces", wsId);
  await assertLimit(ws, "event");
  const slug = await uniqueSlug("events", slugify(f.slug || f.title).replace(/-/g, ""));
  const tpl = TEMPLATES.find((t) => t.id === f.template_id) || TEMPLATES.find((t) => t.types.includes(f.type)) || TEMPLATES[0];
  const ev = await db.insert("events", {
    workspace_id: wsId, client_id: f.client_id || null, owner_id: user.id, lead_id: f.lead_id || user.id, title: f.title, type: f.type || "party", date: f.date, start_time: f.start_time || "",
    venue: f.venue || "", city: f.city || "", guest_count: Number(f.guest_count || 0), budget: Number(f.budget || 0), status: "planning", slug, hosts: f.hosts || f.title,
    theme: f.theme || "", cover_url: f.cover_url || tpl.cover, ticketing_enabled: !!f.ticketing_enabled, emergency_contacts: [],
  });
  await db.insert("event_sites", { event_id: ev.id, workspace_id: wsId, template_id: tpl.id, subdomain: slug, published: false, theme: {}, content: defaultContent(tpl, ev) });
  const tt = TASK_TEMPLATES[ev.type] || TASK_TEMPLATES.default;
  let prev = null;
  for (const [title, before, phase] of tt) {
    const t = await db.insert("tasks", { event_id: ev.id, workspace_id: wsId, title, due_date: addDays(ev.date, -before), status: "todo", priority: before <= 10 ? "high" : "medium", phase, assignee_id: user.id, depends_on: title.startsWith("Print") ? prev : null });
    prev = t.id;
  }
  for (const [category, item, quantity] of LOGISTICS_TEMPLATES[ev.type] || LOGISTICS_TEMPLATES.default)
    await db.insert("logistics", { event_id: ev.id, workspace_id: wsId, category, item, quantity, status: "not_started", is_critical: category === "Power", assignee_id: user.id, notes: "" });
  if (ev.ticketing_enabled) await db.insert("ticket_types", { event_id: ev.id, name: "General Admission", price: 0, quantity: Number(f.guest_count || 100), sold: 0 });
  await addNote(ev, user, `Event created${f.client_id ? " for client" : ""}.`);
  await emit("event.created", { event_id: ev.id, workspace_id: wsId, type: ev.type, date: ev.date });
  return ev;
}
/** F20 — clone an event's structure (tasks, vendors, logistics, site design) to a new date. */
export async function cloneEvent(user, src, { title, date }) {
  const ev = await createEvent(user, { ...src, title, date, client_id: src.client_id, workspace_id: src.workspace_id, slug: title });
  for (const t of await db.list("tasks", { eq: { event_id: ev.id } })) await db.remove("tasks", t.id);
  for (const l of await db.list("logistics", { eq: { event_id: ev.id } })) await db.remove("logistics", l.id);
  const shift = (d) => { const diff = (new Date(date) - new Date(src.date)) / 864e5; return addDays(d, Math.round(diff)); };
  for (const t of await db.list("tasks", { eq: { event_id: src.id } })) await db.insert("tasks", { ...t, id: undefined, event_id: ev.id, status: "todo", due_date: shift(t.due_date), depends_on: null });
  for (const l of await db.list("logistics", { eq: { event_id: src.id } })) await db.insert("logistics", { ...l, id: undefined, event_id: ev.id, status: "not_started" });
  for (const v of await db.list("event_vendors", { eq: { event_id: src.id } })) await db.insert("event_vendors", { ...v, id: undefined, event_id: ev.id, status: "contacted", amount_paid: 0, booking_id: null });
  for (const b of await db.list("budget_items", { eq: { event_id: src.id } })) await db.insert("budget_items", { ...b, id: undefined, event_id: ev.id, committed: 0, actual: 0, receipt_url: "" });
  const srcSite = await db.findOne("event_sites", { eq: { event_id: src.id } }); const site = await db.findOne("event_sites", { eq: { event_id: ev.id } });
  if (srcSite && site) await db.update("event_sites", site.id, { template_id: srcSite.template_id, theme: srcSite.theme });
  return ev;
}
export async function setEventStatus(ev, status, user) {
  const e = await db.update("events", ev.id, { status, [`${status}_at`]: new Date().toISOString() });
  await addNote(e, user, `Status changed to ${status.replace("_", " ")}.`);
  if (status === "live") await emit("event.live", { event_id: e.id });
  if (status === "completed") await emit("event.completed", { event_id: e.id, workspace_id: e.workspace_id }); // WF-09
  return e;
}

// F09 internal notes
export async function addNote(ev, user, content) {
  return db.insert("event_notes", { event_id: ev.id, workspace_id: ev.workspace_id, author_id: user?.id || null, author_name: user?.full_name || "System", content });
}

// F08 tasks with dependencies
export async function setTaskStatus(task, status) {
  if (status !== "todo" && task.depends_on) {
    const dep = await db.get("tasks", task.depends_on);
    if (dep && dep.status !== "done") throw new Error(`Blocked: “${dep.title}” must be done first.`);
  }
  return db.update("tasks", task.id, { status, completed_at: status === "done" ? new Date().toISOString() : null });
}

// F11 logistics
export async function setLogistics(item, patch, ev) {
  const it = await db.update("logistics", item.id, patch);
  if ((patch.is_critical && it.status !== "delivered") || patch.status === "issue")
    await emit("logistics.escalated", { workspace_id: it.workspace_id, logistics_id: it.id, event_id: it.event_id, item: it.item, status: it.status }); // WhatsApp team lead
  return it;
}

// =====================================================================
// F05 / F23 — vendors: directory, assignment pipeline, marketplace, escrow
// =====================================================================
export const EV_STATUSES = [["contacted", "Contacted"], ["negotiating", "Negotiating"], ["confirmed", "Confirmed"], ["paid", "Paid"]];

export async function addPrivateVendor(wsId, f) {
  return db.insert("vendors", { workspace_id: wsId, listed: false, status: "private", verified: false, business_name: f.business_name, category: f.category, city: f.city || "",
    contact_name: f.contact_name || "", phone: f.phone || "", email: f.email || "", price_from: Number(f.price_from || 0), rating: 0, review_count: 0, performance_score: null, notes: f.notes || "", gallery: [], cover_url: "", capacity: Number(f.capacity || 0) || null });
}
export async function assignVendor(ev, vendor, { agreed_amount = 0, notes = "", status = "contacted", booking_id = null } = {}) {
  const existing = await db.findOne("event_vendors", { eq: { event_id: ev.id, vendor_id: vendor.id } });
  const row = existing
    ? await db.update("event_vendors", existing.id, { agreed_amount: agreed_amount || existing.agreed_amount, booking_id: booking_id || existing.booking_id })
    : await db.insert("event_vendors", { event_id: ev.id, workspace_id: ev.workspace_id, vendor_id: vendor.id, status, agreed_amount, amount_paid: 0, notes, booking_id });
  if (!(await db.findOne("budget_items", { eq: { event_id: ev.id, vendor_id: vendor.id } })))
    await db.insert("budget_items", { event_id: ev.id, workspace_id: ev.workspace_id, category: catLabel(vendor.category), description: vendor.business_name, estimated: agreed_amount, committed: 0, actual: 0, vendor_id: vendor.id, receipt_url: "" });
  return row;
}
const catLabel = (c) => ({ photography: "Photography", catering: "Catering", decoration: "Decoration", mc: "Entertainment", dj: "Entertainment", venue: "Venue", makeup: "Beauty", cake: "Catering", security: "Security", transport: "Transport", videography: "Photography", rentals: "Rentals", lighting: "AV", fashion: "Attire", entertainment: "Entertainment" }[c] || "Other");
export async function setEventVendorStatus(evv, status) {
  const r = await db.update("event_vendors", evv.id, { status });
  const bi = await db.findOne("budget_items", { eq: { event_id: r.event_id, vendor_id: r.vendor_id } });
  if (bi && (status === "confirmed" || status === "paid")) await db.update("budget_items", bi.id, { committed: r.agreed_amount, actual: status === "paid" ? r.agreed_amount : bi.actual });
  return r;
}
/** Performance score 0–100 from attendance, timeliness, delivery (1–5) and complaints (brief F05). */
export async function scoreVendor(evv, s) {
  await db.update("event_vendors", evv.id, { score: s });
  const rows = (await db.list("event_vendors", { eq: { vendor_id: evv.vendor_id } })).filter((r) => r.score);
  const one = (x) => ((Number(x.attendance || 0) + Number(x.timeliness || 0) + Number(x.delivery || 0)) / 15) * 100 - Number(x.complaints || 0) * 10;
  const score = Math.max(0, Math.min(100, Math.round(rows.reduce((a, r) => a + one(r.score), 0) / rows.length)));
  await db.update("vendors", evv.vendor_id, { performance_score: score });
  return score;
}

export async function registerVendor(user, f) {
  const slug = await uniqueSlug("vendors", slugify(f.business_name));
  const vendor = await db.insert("vendors", {
    owner_id: user.id, workspace_id: null, listed: true, business_name: f.business_name, slug, category: f.category, categories: [].concat(f.extra_categories || []),
    city: f.city, state: f.state || "", country: f.country || "NG", address: f.address || "", about: f.about || "", years_experience: Number(f.years_experience || 0), events_completed: Number(f.events_completed || 0),
    price_from: Math.min(...f.packages.map((p) => Number(p.price) || Infinity)), price_unit: f.price_unit || "", cover_url: f.cover_url || "", logo_url: f.logo_url || "", gallery: f.gallery || [],
    phone: f.phone, email: f.email, whatsapp: f.whatsapp || f.phone, instagram: f.instagram || "", website: f.website || "", service_areas: f.service_areas || [], capacity: Number(f.capacity || 0) || null,
    rating: 0, review_count: 0, performance_score: null, response_time: "Within 24 hours", response_rate: 100, verified: false, status: "pending", plan: "vendor", faqs: f.faqs || [],
  });
  // KYC + payout details are kept apart from the public listing (vendor_kyc is owner/admin-only under RLS)
  await db.insert("vendor_kyc", { id: vendor.id, vendor_id: vendor.id, cac_number: f.cac_number || "", cac_doc_url: f.cac_doc_url || "", id_type: f.id_type || "", id_number_last4: (f.id_number || "").slice(-4), id_doc_url: f.id_doc_url || "",
    bank_name: f.bank_name || "", account_number: f.account_number || "", account_name: f.account_name || "" });
  for (const [i, p] of f.packages.entries())
    await db.insert("vendor_packages", { vendor_id: vendor.id, name: p.name, price: Number(p.price), description: p.description || "", features: p.features || [], popular: i === 1, unit: f.price_unit || "" });
  await db.insert("subscriptions", { workspace_id: null, owner_id: user.id, plan: "vendor", interval: "monthly", status: "trialing", started_at: today(), expires_at: addDays(today(), 14) });
  await emit("vendor.registered", { vendor_id: vendor.id, business_name: vendor.business_name, category: vendor.category, city: vendor.city, email: f.email, phone: f.phone }, // WF-16
    { notify: (await admins()).map((id) => ({ user_id: id, title: "New vendor to verify", body: vendor.business_name, link: "admin.html#vendors" })) });
  return vendor;
}
export async function setVendorStatus(vendorId, status, reason = "") {
  const v = await db.update("vendors", vendorId, { status, verified: status === "approved", review_note: reason, reviewed_at: new Date().toISOString() });
  await emit(`vendor.${status}`, { vendor_id: v.id, business_name: v.business_name, email: v.email, phone: v.phone, reason },
    { notify: v.owner_id ? [{ user_id: v.owner_id, title: status === "approved" ? "You're live on the marketplace 🎉" : `Application ${status}`, body: reason || v.business_name, link: "vendor-dashboard.html" }] : [] });
  return v;
}
export const vendorForUser = (user) => db.findOne("vendors", { eq: { owner_id: user.id } });
export const kycFor = async (vendorId) => (await db.findOne("vendor_kyc", { eq: { vendor_id: vendorId } })) || {};
export const saveKyc = async (vendorId, patch) => { const k = await db.findOne("vendor_kyc", { eq: { vendor_id: vendorId } }); return k ? db.update("vendor_kyc", k.id || vendorId, patch) : db.insert("vendor_kyc", { id: vendorId, vendor_id: vendorId, ...patch }); };

export async function requestBooking(user, { vendor, pkg, event_id, event_date, notes, guests }) {
  const wsInfo = user.role === "planner" ? await workspaceFor(user) : null;
  const amount = Number(pkg.price) * (pkg.unit === "/plate" ? Math.max(1, Number(guests) || 1) : 1);
  const b = await db.insert("bookings", { event_id: event_id || null, workspace_id: wsInfo?.ws.id || null, requester_id: user.id, vendor_id: vendor.id, package_id: pkg.id,
    client_name: wsInfo ? `${user.full_name} (${wsInfo.ws.name})` : user.full_name, client_email: user.email, event_date, amount,
    deposit_amount: Math.round(amount * CONFIG.BOOKING_DEPOSIT_PERCENT / 100), status: "requested", escrow_status: "none", notes: notes || "", guests: Number(guests) || null });
  const th = await db.insert("threads", { booking_id: b.id, vendor_id: vendor.id, planner_profile_id: user.id, vendor_profile_id: vendor.owner_id, subject: `${pkg.name} — ${event_date}`, last_message_at: new Date().toISOString() });
  if (notes) await db.insert("messages", { thread_id: th.id, sender_id: user.id, sender_name: user.full_name, body: notes });
  if (event_id) { const ev = await db.get("events", event_id); await assignVendor(ev, vendor, { agreed_amount: amount, booking_id: b.id, status: "contacted", notes: pkg.name }); }
  await emit("booking.requested", { booking_id: b.id, vendor_id: vendor.id, vendor_email: vendor.email, vendor_phone: vendor.phone, client_email: user.email, amount, event_date }, // WF-17
    { notify: [{ user_id: vendor.owner_id, title: "New booking request", body: `${user.full_name} · ${event_date}`, link: "vendor-dashboard.html#bookings" }] });
  return b;
}
export async function respondBooking(bookingId, accept, message = "") {
  const b = await db.update("bookings", bookingId, { status: accept ? "accepted" : "declined" });
  const evv = b.event_id ? await db.findOne("event_vendors", { eq: { booking_id: b.id } }) : null;
  if (evv) await db.update("event_vendors", evv.id, { status: accept ? "negotiating" : "contacted", notes: message || evv.notes });
  await emit(accept ? "booking.accepted" : "booking.declined", { booking_id: b.id, client_email: b.client_email, message },
    { notify: [{ user_id: b.requester_id, title: accept ? "Booking accepted — pay deposit to confirm" : "Booking declined", body: message, link: b.event_id ? `dashboard.html#event/${b.event_id}/vendors` : "account.html" }] });
  return b;
}
export async function payDeposit(booking) {
  await pay({ email: booking.client_email, amount: booking.deposit_amount, kind: "booking_deposit", booking_id: booking.id, workspace_id: booking.workspace_id, description: `Escrow deposit (${CONFIG.BOOKING_DEPOSIT_PERCENT}%) — held until your event is delivered` });
  if (SB) return db.get("bookings", booking.id); // Worker: booking deposit_paid + escrow held + date blocked + event_vendors/budget
  const b = await db.update("bookings", booking.id, { status: "deposit_paid", escrow_status: "held" });
  const evv = await db.findOne("event_vendors", { eq: { booking_id: b.id } });
  if (evv) { await db.update("event_vendors", evv.id, { status: "confirmed", amount_paid: (evv.amount_paid || 0) + b.deposit_amount });
    const bi = await db.findOne("budget_items", { eq: { event_id: b.event_id, vendor_id: b.vendor_id } });
    if (bi) await db.update("budget_items", bi.id, { committed: b.amount, actual: (bi.actual || 0) + b.deposit_amount }); }
  if (b.event_date) await db.insert("vendor_availability", { vendor_id: b.vendor_id, date: b.event_date, status: "booked", booking_id: b.id });
  const v = await db.get("vendors", b.vendor_id);
  await emit("booking.deposit_paid", { booking_id: b.id, amount: b.deposit_amount }, { notify: [{ user_id: v?.owner_id, title: "Deposit secured in escrow", body: b.event_date, link: "vendor-dashboard.html#bookings" }] });
  return b;
}
export async function completeBooking(bookingId) {
  if (SB) { await worker("/escrow/release", { booking_id: bookingId }); return db.get("bookings", bookingId); }
  const cur = await db.get("bookings", bookingId);
  const b = await db.update("bookings", bookingId, { status: "completed", escrow_status: "released", released_at: new Date().toISOString(), platform_fee: Math.round(cur.deposit_amount * CONFIG.PLATFORM_FEE_PERCENT / 100) });
  await emit("booking.completed", { booking_id: b.id, vendor_id: b.vendor_id }, { notify: [{ user_id: b.requester_id, title: "How was your vendor?", body: "Leave a review", link: `vendor.html?id=${b.vendor_id}#reviews` }] }); // WF-19
  return b;
}
export async function disputeBooking(bookingId, reason) {
  const b = await db.update("bookings", bookingId, { status: "disputed", escrow_status: "held", dispute_reason: reason });
  await emit("booking.disputed", { booking_id: b.id, reason }, { notify: (await admins()).map((id) => ({ user_id: id, title: "Booking disputed", body: reason, link: "admin.html#bookings" })) });
  return b;
}
export async function addReview(user, vendorId, { rating, body, booking_id }) {
  await db.insert("vendor_reviews", { vendor_id: vendorId, author_id: user.id, author_name: user.full_name, rating: Number(rating), body, booking_id: booking_id || null });
  const all = await db.list("vendor_reviews", { eq: { vendor_id: vendorId } });
  await db.update("vendors", vendorId, { rating: Math.round((all.reduce((s, r) => s + r.rating, 0) / all.length) * 10) / 10, review_count: all.length });
  await emit("review.submitted", { vendor_id: vendorId, rating: Number(rating) });
}

// =====================================================================
// F06 / F07 — budget, invoices, payment milestones
// =====================================================================
export function defaultMilestones(total, eventDate) {
  return [["Booking fee", 0.2, 0], ["First instalment", 0.4, -45], ["Balance", 0.4, -14]].map(([label, pct, d]) => ({ label, amount: Math.round(total * pct), due_date: d === 0 ? today() : addDays(eventDate, d) }));
}
export async function createInvoice(ws, { event_id, client_id, items, milestones = [], notes = "", due_date }) {
  const n = (await db.list("invoices", { eq: { workspace_id: ws.id } })).length + 1;
  const amount = items.reduce((s, i) => s + Number(i.qty || 1) * Number(i.price || 0), 0);
  const plan = PLANS[ws.plan] || PLANS.free;
  if (plan.milestones && milestones.length > plan.milestones) milestones = milestones.slice(0, plan.milestones);
  const inv = await db.insert("invoices", { workspace_id: ws.id, event_id, client_id: client_id || null, number: `INV-${String(n).padStart(4, "0")}`, amount, status: "sent", issued_at: today(), due_date: due_date || milestones.at(-1)?.due_date || addDays(today(), 14), items, notes });
  for (const m of milestones) await db.insert("payment_schedule", { invoice_id: inv.id, event_id, workspace_id: ws.id, label: m.label, amount: Number(m.amount), due_date: m.due_date, status: "pending", reminder_sent: false });
  const client = client_id ? await db.get("clients", client_id) : null;
  await emit("invoice.created", { invoice_id: inv.id, number: inv.number, amount, client_phone: client?.phone, client_email: client?.email, link: `${location.origin}/pay.html?kind=invoice&id=${inv.id}` }); // WF-04
  return inv;
}
export async function payMilestone(ms, payerEmail) {
  const r = await pay({ email: payerEmail, amount: ms.amount, kind: "milestone", milestone_id: ms.id, invoice_id: ms.invoice_id, workspace_id: ms.workspace_id, description: `${ms.label}` });
  if (SB) return r; // the Worker marked the milestone paid after verifying with Flutterwave
  await db.update("payment_schedule", ms.id, { status: "paid", paid_at: today(), flutterwave_tx_ref: r.ref });
  await refreshInvoice(ms.invoice_id);
  return r;
}
export async function payInvoice(inv, payerEmail, knownBalance) {
  const due = knownBalance ?? (await invoiceBalance(inv));
  const r = await pay({ email: payerEmail, amount: due, kind: "invoice", invoice_id: inv.id, workspace_id: inv.workspace_id, description: `Invoice ${inv.number}` });
  if (SB) return r;
  for (const m of await db.list("payment_schedule", { eq: { invoice_id: inv.id } })) if (m.status !== "paid") await db.update("payment_schedule", m.id, { status: "paid", paid_at: today(), flutterwave_tx_ref: r.ref });
  await db.update("invoices", inv.id, { status: "paid", paid_at: today(), flutterwave_tx_ref: r.ref, paid_extra: due });
  return r;
}
export async function invoiceBalance(inv) {
  const ms = await db.list("payment_schedule", { eq: { invoice_id: inv.id } });
  if (!ms.length) return inv.status === "paid" ? 0 : inv.amount;
  return ms.filter((m) => m.status !== "paid").reduce((s, m) => s + m.amount, 0) + Math.max(0, inv.amount - ms.reduce((s, m) => s + m.amount, 0));
}
async function refreshInvoice(invId) {
  const inv = await db.get("invoices", invId);
  const bal = await invoiceBalance(inv);
  await db.update("invoices", invId, { status: bal <= 0 ? "paid" : "partial", paid_at: bal <= 0 ? today() : null });
  const ws = await db.get("workspaces", inv.workspace_id);
  await emit("invoice.payment", { invoice_id: invId, balance: bal }, { notify: [{ user_id: ws.owner_id, title: bal <= 0 ? `${inv.number} paid in full` : `Payment received on ${inv.number}`, body: `Balance ₦${bal.toLocaleString()}`, link: `dashboard.html#event/${inv.event_id}/budget` }] });
}
export async function sendPaymentLink(ms, client) {
  const link = await paymentLink({ kind: "milestone", amount: ms.amount, email: client?.email, name: client?.full_name, milestone_id: ms.id, invoice_id: ms.invoice_id, workspace_id: ms.workspace_id, description: ms.label });
  await emit("milestone.link_sent", { milestone_id: ms.id, amount: ms.amount, phone: client?.phone, email: client?.email, link: link.url }); // WF-14 (manual trigger)
  await db.insert("notifications_log", { workspace_id: ms.workspace_id, event_id: ms.event_id, channel: "whatsapp", recipient: client?.phone || client?.email || "client", message_type: "payment_link", status: "queued", sent_at: new Date().toISOString() });
  return link;
}

// =====================================================================
// F10 — guests, RSVP, waitlist, cancellation
// =====================================================================
export function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  const keys = head.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || "").trim()])));
}
export async function importGuests(ev, rows) {
  const ws = await db.get("workspaces", ev.workspace_id);
  const existing = await db.list("guests", { eq: { event_id: ev.id } });
  await assertLimit(ws, "guests", { count: existing.length + rows.length });
  let added = 0, skipped = 0;
  for (const r of rows) {
    const full_name = r.full_name || r.name || [r.first_name, r.last_name].filter(Boolean).join(" ");
    if (!full_name) { skipped++; continue; }
    const email = (r.email || "").toLowerCase();
    if (existing.some((g) => (email && g.email === email) || (r.phone && g.phone === r.phone))) { skipped++; continue; }
    existing.push(await addGuest(ev, { full_name, email, phone: r.phone || r.whatsapp || "", tier: /vvip/i.test(r.tier) ? "VVIP" : /vip/i.test(r.tier) ? "VIP" : "General", group: r.group || "", table_number: r.table || r.table_number || "", meal_pref: r.meal || r.meal_pref || "" }, false));
    added++;
  }
  return { added, skipped };
}
export async function addGuest(ev, f, check = true) {
  if (check) { const ws = await db.get("workspaces", ev.workspace_id); await assertLimit(ws, "guests", { count: (await db.list("guests", { eq: { event_id: ev.id } })).length + 1 }); }
  return db.insert("guests", { event_id: ev.id, workspace_id: ev.workspace_id, full_name: f.full_name, email: (f.email || "").toLowerCase(), phone: f.phone || "", tier: f.tier || "General", group: f.group || "",
    table_number: f.table_number || "", plus_ones: Number(f.plus_ones || 0), meal_pref: f.meal_pref || "", invite_status: "not_sent", rsvp_status: f.rsvp_status || "pending", checked_in: false, checked_in_at: null, reminder_sent: false, walk_in: !!f.walk_in });
}
export async function sendInvites(ev, guestIds, channel = "whatsapp") {
  for (const id of guestIds) await db.update("guests", id, { invite_status: "sent", invited_at: new Date().toISOString() });
  await db.insert("notifications_log", { workspace_id: ev.workspace_id, event_id: ev.id, channel, recipient: `${guestIds.length} guests`, message_type: "invitation", status: "queued", sent_at: new Date().toISOString() });
  await emit("invites.sent", { event_id: ev.id, guest_ids: guestIds, channel, rsvp_link: rsvpLink(ev) });
}
export const rsvpLink = (ev) => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}site.html?s=${ev.slug}#rsvp`;
export const guestPass = (g) => "G-" + g.id;

export async function submitRSVP(ev, f) {
  if (SB) {
    const r = await db.rpc("submit_rsvp", { p_event: ev.id, p: f });
    if (r.waitlisted) await emit("waitlist.joined", { event_id: ev.id, email: f.email, position: r.position });
    else await emit("rsvp.submitted", { event_id: ev.id, guest_id: r.guest.id, guest_phone: f.phone, guest_email: f.email, attending: f.attending === "yes", qr_payload: guestPass(r.guest) });
    return r;
  }
  const email = (f.email || "").trim().toLowerCase();
  const attending = f.attending === "yes";
  const guests = await db.list("guests", { eq: { event_id: ev.id } });
  let g = guests.find((x) => (email && x.email === email) || (f.phone && x.phone === f.phone) || x.full_name.toLowerCase() === f.name.trim().toLowerCase());
  const confirmed = guests.filter((x) => x.rsvp_status === "attending").length;
  const full = ev.guest_count && confirmed >= ev.guest_count && !(g && g.rsvp_status === "attending");
  if (attending && full) {
    const pos = (await db.list("waitlist", { eq: { event_id: ev.id } })).length + 1;
    await db.insert("waitlist", { event_id: ev.id, workspace_id: ev.workspace_id, full_name: f.name.trim(), email, phone: f.phone || "", position: pos, status: "waiting", notified_at: null });
    await emit("waitlist.joined", { event_id: ev.id, email, position: pos });
    return { waitlisted: true, position: pos };
  }
  const patch = { rsvp_status: attending ? "attending" : "declined", plus_ones: Math.max(0, Number(f.party_size || 1) - 1), meal_pref: f.meal_pref || f.dietary || g?.meal_pref || "", phone: f.phone || g?.phone || "", responded_at: new Date().toISOString() };
  g = g ? await db.update("guests", g.id, patch) : await db.insert("guests", { event_id: ev.id, workspace_id: ev.workspace_id, full_name: f.name.trim(), email, tier: "General", group: "Website RSVP", table_number: "", invite_status: "sent", checked_in: false, checked_in_at: null, reminder_sent: false, ...patch });
  await db.insert("rsvps", { event_id: ev.id, guest_id: g.id, name: g.full_name, email, attending, party_size: Number(f.party_size || 1), message: f.message || "" });
  await emit("rsvp.submitted", { event_id: ev.id, guest_id: g.id, guest_phone: g.phone, guest_email: email, attending, qr_payload: guestPass(g) }, // WF-01
    { notify: [{ user_id: ev.owner_id, title: `${g.full_name} ${attending ? "is coming" : "can't make it"}`, body: ev.title, link: `dashboard.html#event/${ev.id}/guests` }] });
  return { guest: g };
}
/** WF-15 — cancellation promotes the first waitlisted guest. */
export async function cancelGuest(g) {
  await db.update("guests", g.id, { rsvp_status: "cancelled", table_number: "" });
  const next = (await db.list("waitlist", { eq: { event_id: g.event_id, status: "waiting" }, order: ["position", "asc"] }))[0];
  let promoted = null;
  if (next) {
    const ev = await db.get("events", g.event_id);
    promoted = await addGuest(ev, { full_name: next.full_name, email: next.email, phone: next.phone, rsvp_status: "invited" }, false);
    await db.update("guests", promoted.id, { invite_status: "sent" });
    await db.update("waitlist", next.id, { status: "invited", notified_at: new Date().toISOString(), guest_id: promoted.id });
  }
  await emit("guest.cancelled", { event_id: g.event_id, guest_id: g.id, promoted_guest_id: promoted?.id });
  return promoted;
}

// =====================================================================
// F12 / F13 — Event Day Mode, check-in, incidents, post-event
// =====================================================================
export async function checkIn(eventId, code, by = "") {
  code = String(code).trim();
  const up = code.toUpperCase();
  if (up.startsWith("G-")) {
    const guests = await db.list("guests", { eq: { event_id: eventId } });
    const g = guests.find((x) => ("G-" + x.id).toUpperCase() === up);
    if (!g) return { ok: false, reason: "Guest pass not found for this event" };
    if (g.checked_in) return { ok: false, reason: `Already checked in at ${new Date(g.checked_in_at).toLocaleTimeString()}`, guest: g };
    if (g.rsvp_status === "declined" || g.rsvp_status === "cancelled") return { ok: false, reason: `RSVP is ${g.rsvp_status}`, guest: g };
    const u = await db.update("guests", g.id, { checked_in: true, checked_in_at: new Date().toISOString(), checked_in_by: by });
    await emit("guest.checked_in", { event_id: eventId, guest_id: g.id });
    return { ok: true, guest: u };
  }
  const t = await db.findOne("tickets", { eq: { code: up } });
  if (!t) return { ok: false, reason: "Code not found" };
  if (eventId && t.event_id !== eventId) return { ok: false, reason: "Ticket is for a different event", ticket: t };
  if (t.status === "checked_in") return { ok: false, reason: `Already checked in at ${new Date(t.checked_in_at).toLocaleTimeString()}`, ticket: t };
  if (t.status === "void") return { ok: false, reason: "Ticket has been voided", ticket: t };
  const u = await db.update("tickets", t.id, { status: "checked_in", checked_in_at: new Date().toISOString(), checked_in_by: by });
  await emit("ticket.checked_in", { event_id: t.event_id, code: up });
  return { ok: true, ticket: u };
}
export async function logIncident(ev, user, { description, severity }) {
  const inc = await db.insert("incidents", { event_id: ev.id, workspace_id: ev.workspace_id, reported_by: user.full_name, description, severity, resolved: false });
  if (severity === "critical" || severity === "high") await emit("incident.critical", { workspace_id: ev.workspace_id, incident_id: inc.id, event_id: ev.id, description, severity, reported_by: user.full_name }); // WF-12
  return inc;
}
export async function submitFeedback(ev, f) {
  if (SB) { await db.rpc("submit_feedback", { p_event: ev.id, p: f }); await emit("feedback.submitted", { event_id: ev.id, rating: Number(f.rating) }); return; }
  const fb = await db.insert("feedback", { event_id: ev.id, workspace_id: ev.workspace_id, respondent_type: f.respondent_type || "guest", respondent_name: f.name || "Anonymous", rating: Number(f.rating), comment: f.comment || "", submitted_at: today(), testimonial: f.respondent_type === "client" && f.testimonial === "on" });
  await emit("feedback.submitted", { event_id: ev.id, rating: fb.rating });
  return fb;
}

// =====================================================================
// F22 websites + tickets
// =====================================================================
export const siteForEvent = (event_id) => db.findOne("event_sites", { eq: { event_id } });
export async function publishSite(site, published = true) {
  const s = await db.update("event_sites", site.id, { published, published_at: published ? new Date().toISOString() : null });
  if (published) await emit("site.published", { event_id: s.event_id, url: `https://${s.subdomain}.${CONFIG.ROOT_DOMAIN}` });
  return s;
}
export const loadSiteBySubdomain = (sub) => pub.site(sub);
export async function buyTickets(ev, cart, buyer) {
  if (SB) {
    const o = await db.rpc("create_ticket_order", { p_slug: ev.slug, p_cart: cart, p_buyer: buyer });
    if (o.total > 0) await pay({ email: buyer.email, name: buyer.name, phone: buyer.phone, amount: o.total, kind: "ticket", order_id: o.order_id, workspace_id: ev.workspace_id, description: `Tickets — ${ev.title}` });
    const tickets = o.tickets || (await db.rpc("order_tickets", { p_order: o.order_id, p_email: buyer.email }));
    await emit("ticket.purchased", { event_id: ev.id, order_id: o.order_id, email: buyer.email, phone: buyer.phone, codes: tickets.map((t) => t.code), total: o.total });
    return { order: { id: o.order_id, total: o.total }, tickets };
  }
  const types = await db.list("ticket_types", { eq: { event_id: ev.id } });
  let total = 0;
  for (const [ttId, qty] of Object.entries(cart)) {
    const t = types.find((x) => x.id === ttId);
    if (!t || qty <= 0) continue;
    if (t.sold + qty > t.quantity) throw new Error(`Only ${t.quantity - t.sold} ${t.name} tickets left`);
    total += t.price * qty;
  }
  const order = await db.insert("orders", { event_id: ev.id, workspace_id: ev.workspace_id, buyer_name: buyer.name, buyer_email: buyer.email, buyer_phone: buyer.phone || "", total, status: "pending" });
  const res = await pay({ email: buyer.email, name: buyer.name, phone: buyer.phone, amount: total, kind: "ticket", order_id: order.id, workspace_id: ev.workspace_id, description: `Tickets — ${ev.title}` });
  await db.update("orders", order.id, { status: "paid", payment_ref: res.ref });
  const prefix = ev.slug.slice(0, 3).toUpperCase();
  const tickets = [];
  for (const [ttId, qty] of Object.entries(cart)) {
    const t = types.find((x) => x.id === ttId); if (!t || qty <= 0) continue;
    for (let i = 0; i < qty; i++) {
      const code = `${prefix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      tickets.push(await db.insert("tickets", { order_id: order.id, event_id: ev.id, ticket_type_id: t.id, holder_name: buyer.name, holder_email: buyer.email, code, seat: t.name, status: "valid", checked_in_at: null }));
    }
    await db.update("ticket_types", t.id, { sold: t.sold + qty });
  }
  await emit("ticket.purchased", { event_id: ev.id, order_id: order.id, email: buyer.email, phone: buyer.phone, codes: tickets.map((t) => t.code), total }, // WF-18
    { notify: [{ user_id: ev.owner_id, title: `${tickets.length} ticket(s) sold`, body: ev.title, link: `dashboard.html#event/${ev.id}/tickets` }] });
  return { order, tickets };
}

// =====================================================================
// messages / subscriptions
// =====================================================================
export async function sendMessage(user, thread, body) {
  const m = await db.insert("messages", { thread_id: thread.id, sender_id: user.id, sender_name: user.full_name, body });
  await db.update("threads", thread.id, { last_message_at: m.created_at });
  const to = user.id === thread.planner_profile_id ? thread.vendor_profile_id : thread.planner_profile_id;
  await emit("message.sent", { thread_id: thread.id }, { notify: [{ user_id: to, title: `Message from ${user.full_name}`, body: body.slice(0, 80), link: user.role === "vendor" ? "dashboard.html#messages" : "vendor-dashboard.html#messages" }] });
  return m;
}
export async function startSubscription(user, plan, interval = "monthly", wsId = null) {
  const p = PLANS[plan];
  const price = interval === "annual" ? Math.round(p.price * 12 * 0.8) : p.price;
  const r = await pay({ email: user.email, name: user.full_name, amount: price, kind: plan === "vendor" ? "vendor_listing" : "subscription", workspace_id: wsId, plan, interval, user_id: user.id, description: `${p.name} plan · ${interval}` });
  if (SB) return r; // Worker activates the subscription (WF-06)
  const cur = await db.findOne("subscriptions", { eq: wsId ? { workspace_id: wsId } : { owner_id: user.id } });
  const expires_at = addDays(today(), interval === "annual" ? 365 : 30);
  const row = { workspace_id: wsId, owner_id: user.id, plan, interval, status: "active", started_at: today(), expires_at, last_payment_at: today(), flutterwave_tx_ref: r.ref };
  cur ? await db.update("subscriptions", cur.id, row) : await db.insert("subscriptions", row);
  if (wsId) await db.update("workspaces", wsId, { plan, plan_expires_at: expires_at });
  await emit("subscription.paid", { user_id: user.id, workspace_id: wsId, plan, interval, amount: price }); // WF-06
}

export { uid, today, addDays };

// =====================================================================
// Public read models. Anonymous pages (event site, passes, tickets, profile, intake, feedback, proposal, pay,
// client portal, discover) read through these. Supabase: SECURITY DEFINER functions that expose only safe
// columns. Demo: the same shapes built from local data.
// =====================================================================
const PUBLIC_EVENT_KEYS = ["id", "workspace_id", "owner_id", "title", "type", "date", "start_time", "venue", "city", "guest_count", "slug", "cover_url", "ticketing_enabled", "hosts", "status", "media_url"];
const pubEvent = (e) => e && Object.fromEntries(PUBLIC_EVENT_KEYS.map((k) => [k, e[k] ?? null]));
const byDate = (a, b) => String(a.due_date || a.date).localeCompare(String(b.due_date || b.date));

export const pub = {
  async site(sub) {
    if (SB) { const r = await db.rpc("public_site", { p_sub: sub }); return r && { site: r.site, event: r.event, ticketTypes: r.ticket_types }; }
    const site = await db.findOne("event_sites", { eq: { subdomain: sub } });
    if (!site) return null;
    const user = await db.currentUser();
    const team = user && (await db.findOne("workspace_members", { eq: { workspace_id: site.workspace_id, user_id: user.id } }));
    if (!site.published && !team) return null;
    return { site, event: pubEvent(await db.get("events", site.event_id)), ticketTypes: await db.list("ticket_types", { eq: { event_id: site.event_id } }) };
  },
  async ticketEvent(slug) {
    if (SB) { const r = await db.rpc("public_ticket_event", { p_slug: slug }); return r && { event: r.event, ticketTypes: r.ticket_types, site: r.site }; }
    const e = await db.findOne("events", { eq: { slug } }); if (!e) return null;
    return { event: pubEvent(e), ticketTypes: await db.list("ticket_types", { eq: { event_id: e.id } }), site: await siteForEvent(e.id) };
  },
  async ticketedEvents() {
    if (SB) return db.rpc("public_ticketed_events");
    return (await db.list("events", { eq: { ticketing_enabled: true } })).filter((e) => !["completed", "cancelled", "archived"].includes(e.status)).sort(byDate).map(pubEvent);
  },
  async discover() {
    if (SB) return db.rpc("public_discover");
    const [sites, evs, wss] = await Promise.all([db.list("event_sites", { eq: { published: true } }), db.list("events"), db.list("workspaces", { eq: { public: true } })]);
    const ev = Object.fromEntries(evs.map((e) => [e.id, e]));
    return {
      events: sites.map((s) => ev[s.event_id] && { ...pubEvent(ev[s.event_id]), subdomain: s.subdomain }).filter((e) => e && !["completed", "cancelled", "archived"].includes(e.status) && (e.ticketing_enabled || ["conference", "concert", "corporate", "party"].includes(e.type))).sort(byDate),
      planners: wss.map((w) => ({ name: w.name, slug: w.slug, city: w.city, rating: w.rating, events_count: w.events_count, bio: w.bio, cover_url: w.cover_url })),
    };
  },
  async pass({ code, g }) {
    if (SB) return db.rpc("public_pass", { p_code: code || null, p_guest: g || null });
    if (code) { const t = await db.findOne("tickets", { eq: { code: code.toUpperCase() } }); return t && { code: t.code, name: t.holder_name, label: t.seat, status: t.status, event: pubEvent(await db.get("events", t.event_id)) }; }
    const x = await db.get("guests", g);
    return x && { code: "G-" + x.id, name: x.full_name + (x.plus_ones ? ` +${x.plus_ones}` : ""), label: [x.tier, x.table_number && `Table ${x.table_number}`].filter(Boolean).join(" · "), status: x.checked_in ? "checked_in" : x.rsvp_status, event: pubEvent(await db.get("events", x.event_id)) };
  },
  async profile(slug) {
    if (SB) return db.rpc("public_profile", { p_slug: slug });
    const w = await db.findOne("workspaces", { eq: { slug } });
    if (!w || w.public === false) return null;
    return { workspace: w, testimonials: (await db.list("feedback", { eq: { workspace_id: w.id, testimonial: true } })).map((f) => ({ rating: f.rating, comment: f.comment, respondent_name: f.respondent_name })) };
  },
  async intakeForm(id) {
    if (SB) return db.rpc("public_intake_form", { p_id: id });
    const form = await db.get("intake_forms", id); return form && { form, workspace: await db.get("workspaces", form.workspace_id) };
  },
  async feedbackEvent(id) {
    if (SB) return db.rpc("public_feedback_event", { p_id: id });
    const e = await db.get("events", id); return e && { event: pubEvent(e), workspace: { name: (await db.get("workspaces", e.workspace_id))?.name } };
  },
  async proposal(token) {
    if (SB) return db.rpc("public_proposal", { p_token: token });
    const p = await db.findOne("proposals", { eq: { token } }); if (!p) return null;
    const w = await db.get("workspaces", p.workspace_id); return { proposal: p, workspace: { name: w.name, phone: w.phone, email: w.email } };
  },
  async payment(kind, id) {
    if (SB) return db.rpc("public_payment", { p_kind: kind, p_id: id });
    const ms = kind === "milestone" ? await db.get("payment_schedule", id) : null;
    const inv = kind === "invoice" ? await db.get("invoices", id) : ms && (await db.get("invoices", ms.invoice_id));
    if (!inv) return null;
    const c = inv.client_id && (await db.get("clients", inv.client_id));
    return { invoice: inv, milestone: ms, schedule: (await db.list("payment_schedule", { eq: { invoice_id: inv.id } })).sort(byDate), balance: await invoiceBalance(inv),
      workspace: { name: (await db.get("workspaces", inv.workspace_id))?.name }, event: inv.event_id ? { title: (await db.get("events", inv.event_id))?.title } : null, client: c ? { email: c.email, portal_token: c.portal_token } : null };
  },
  async portal(token) {
    if (SB) return db.rpc("public_portal", { p_token: token });
    const c = await db.findOne("clients", { eq: { portal_token: token } }); if (!c) return null;
    const w = await db.get("workspaces", c.workspace_id);
    const evs = (await db.list("events", { eq: { client_id: c.id } })).sort(byDate);
    return { client: { id: c.id, full_name: c.full_name, email: c.email }, workspace: { name: w.name, phone: w.phone, owner_id: w.owner_id },
      events: await Promise.all(evs.map(async (e) => {
        const [tasks, guests, invoices, milestones, documents, site] = await Promise.all([db.list("tasks", { eq: { event_id: e.id } }), db.list("guests", { eq: { event_id: e.id } }), db.list("invoices", { eq: { event_id: e.id } }), db.list("payment_schedule", { eq: { event_id: e.id } }), db.list("documents", { eq: { event_id: e.id } }), siteForEvent(e.id)]);
        return { ...pubEvent(e), tasks_total: tasks.length, tasks_done: tasks.filter((t) => t.status === "done").length, confirmed: guests.filter((g) => g.rsvp_status === "attending").length,
          invoices: invoices.map((i) => ({ id: i.id, number: i.number, amount: i.amount, status: i.status })), milestones: milestones.sort(byDate),
          documents: documents.filter((d) => ["contract", "brief", "report", "other"].includes(d.type)).map((d) => ({ id: d.id, type: d.type, title: d.title, file_url: d.file_url, acknowledged_at: d.acknowledged_at })),
          site: site && { subdomain: site.subdomain, published: site.published } };
      })) };
  },
  async acknowledge(token, docId) {
    if (SB) return db.rpc("acknowledge_document", { p_token: token, p_doc: docId });
    const c = await db.findOne("clients", { eq: { portal_token: token } }); if (!c) throw new Error("Invalid link");
    const d = await db.update("documents", docId, { acknowledged_at: new Date().toISOString(), acknowledged_by: c.full_name });
    const w = await db.get("workspaces", c.workspace_id);
    await db.insert("notifications", { user_id: w.owner_id, read: false, type: "contract", title: `${c.full_name} acknowledged the contract`, body: d.title, link: `dashboard.html#client/${c.id}` });
  },
};
