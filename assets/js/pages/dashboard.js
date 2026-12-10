// Planner workspace app (brief §7 /app/*). Hash routes:
//   #home #leads #clients #client/<id> #events #events/new #event/<id>/<tab> #vendors #ai #documents
//   #analytics #messages #team #settings #notifications
import { db } from "../db.js";
import { CONFIG, PLANS, ROLES, ROLE_ACCESS } from "../config.js";
import { $, $$, esc, money, moneyShort, fmtDate, daysUntil, toast, modal, formData, icon, icons, avatar, statusPill, empty, renderAppShell, router, requireUser, qrSvg } from "../ui.js";
import * as api from "../api.js";
import { EVENT_TYPES, CATEGORIES, CITIES } from "../seed.js";
import { TEMPLATES } from "../templates.js";
import { ACTIONS, runAction } from "../ai.js";
import { DOC_TYPES, generate, openDoc } from "../docs.js";
import { EVENTS as AUTOMATIONS } from "../automations.js";
import { eventView } from "./event-view.js";

const user = await requireUser(["planner", "admin"]);
const info = user && (await api.workspaceFor(user));
if (user && !info) location.href = "signup.html";
const { ws, member } = info || {};
const role = member?.role || "owner";
const can = (k) => ROLE_ACCESS[role] === "*" || (ROLE_ACCESS[role] || []).includes(k);

const ITEMS = [["home", "Dashboard", "layout-dashboard"], ["leads", "Leads", "filter"], ["clients", "Clients", "contact"], ["events", "Events", "calendar-heart"], ["vendors", "Vendors", "store"],
  ["ai", "AI Actions", "sparkles"], ["documents", "Documents", "file-text"], ["analytics", "Analytics", "bar-chart-3"], ["messages", "Messages", "messages-square"], ["team", "Team", "users"], ["settings", "Settings", "settings"]]
  .filter(([k]) => can(k) || (k === "analytics" && can("invoices")));

if (ws) {
  await renderAppShell({ items: ITEMS, title: "Dashboard", role: `${ROLES[role]} · ${ws.name}`, user });
  const sub = await db.findOne("subscriptions", { eq: { workspace_id: ws.id } });
  $(".de-side nav").insertAdjacentHTML("afterend", `<div class="de-plan"><b>${PLANS[ws.plan]?.name || "Free"} plan</b><div style="color:#94a3b8;margin:4px 0 10px">${sub?.status === "trialing" ? `${Math.max(0, daysUntil(sub.expires_at))} days left in trial` : sub?.expires_at ? `Renews ${fmtDate(sub.expires_at)}` : "Forever free"}</div><a href="#settings/billing" style="padding:8px 10px;background:var(--orange);color:#fff;justify-content:center">Upgrade plan</a></div>`);
  router({ home, leads, clients, client, events, event: (v, a) => eventView(v, a, { user, ws, role, can }), vendors, ai, documents, analytics, messages, team, settings, notifications }, "home");
}
function title(t) { $("#de-title").textContent = t; }
function actions(html) { $("#de-top-actions").innerHTML = html; }

// ------------------------------------------------------------------ HOME (F17 basic analytics)
async function home(v) {
  title(`Welcome back, ${user.full_name.split(" ")[0]} 👋`);
  actions(`<a class="de-btn primary" href="#events/new">${icon("plus", 16)} New event</a>`);
  const [evs, invs, ms, tasks, leads, notes] = await Promise.all([db.list("events", { eq: { workspace_id: ws.id } }), db.list("invoices", { eq: { workspace_id: ws.id } }), db.list("payment_schedule", { eq: { workspace_id: ws.id } }),
    db.list("tasks", { eq: { workspace_id: ws.id } }), db.list("leads", { eq: { workspace_id: ws.id } }), db.list("notifications", { eq: { user_id: user.id }, order: ["created_at", "desc"], limit: 6 })]);
  const guests = await db.list("guests", { eq: { workspace_id: ws.id } });
  const upcoming = evs.filter((e) => e.status !== "completed" && e.status !== "cancelled").sort((a, b) => a.date.localeCompare(b.date));
  const invoiced = invs.reduce((s, i) => s + i.amount, 0);
  const collected = (await db.list("payments", { eq: { workspace_id: ws.id } })).filter((p) => ["invoice", "milestone"].includes(p.kind)).reduce((s, p) => s + p.amount, 0);
  const done = evs.filter((e) => e.status === "completed").map((e) => e.id);
  const pastG = guests.filter((g) => done.includes(g.event_id) && g.rsvp_status === "attending");
  const att = pastG.length ? Math.round((pastG.filter((g) => g.checked_in).length / pastG.length) * 100) : 0;
  const due = tasks.filter((t) => t.status !== "done" && daysUntil(t.due_date) <= 7).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 6);
  const msDue = ms.filter((m) => m.status !== "paid" && daysUntil(m.due_date) <= 14).sort((a, b) => a.due_date.localeCompare(b.due_date));
  v.innerHTML = `
    <div class="de-grid g4">
      <div class="de-card de-stat"><span>Events</span><b>${upcoming.length}</b><small class="mut">${done.length} completed</small></div>
      <div class="de-card de-stat"><span>Revenue invoiced</span><b>${moneyShort(invoiced)}</b><small>${moneyShort(collected)} collected</small></div>
      <div class="de-card de-stat"><span>Outstanding</span><b>${moneyShort(Math.max(0, invoiced - collected))}</b><small class="mut">${msDue.length} milestones due soon</small></div>
      <div class="de-card de-stat"><span>Guests managed</span><b>${guests.length.toLocaleString()}</b><small>${att}% avg attendance</small></div>
    </div>
    <div class="de-grid mt24" style="grid-template-columns:1.6fr 1fr">
      <div class="de-card"><div class="de-row between mb16"><h3 style="margin:0">Upcoming events</h3><a class="de-link small" href="#events">View all</a></div>
        ${upcoming.slice(0, 4).map((e) => `<a href="#event/${e.id}" class="de-row" style="text-decoration:none;padding:12px 0;border-bottom:1px solid var(--border)">
          <div style="width:52px;height:52px;border-radius:12px;background:url('${esc(e.cover_url)}') center/cover,var(--bg-soft)"></div>
          <div style="flex:1"><b>${esc(e.title)}</b><div class="muted small">${fmtDate(e.date)} · ${esc(e.city)} · ${e.guest_count} guests</div></div>
          <span class="de-pill ${daysUntil(e.date) < 14 ? "orange" : "gray"}">${daysUntil(e.date)} days</span></a>`).join("") || empty("No upcoming events.", `<a class="de-btn primary sm" href="#events/new">Create event</a>`)}
      </div>
      <div class="de-card"><h3>Payments due</h3>
        ${msDue.slice(0, 5).map((m) => `<a href="#event/${m.event_id}/budget" class="de-row between" style="text-decoration:none;padding:9px 0;border-bottom:1px solid var(--border)"><div><b class="small">${esc(m.label)}</b><div class="mut xs">Due ${fmtDate(m.due_date)}</div></div><b class="small">${money(m.amount)}</b></a>`).join("") || `<p class="mut small">Nothing due in the next 2 weeks.</p>`}
      </div>
    </div>
    <div class="de-grid g3 mt24">
      <div class="de-card"><h3>Tasks this week</h3>${due.map((t) => `<label class="de-check" style="padding:7px 0"><input type="checkbox" data-task="${t.id}"> <span style="flex:1">${esc(t.title)}</span><span class="de-pill ${daysUntil(t.due_date) < 0 ? "red" : "gray"}">${fmtDate(t.due_date, { day: "numeric", month: "short" })}</span></label>`).join("") || `<p class="mut small">All clear.</p>`}</div>
      <div class="de-card"><h3>Lead pipeline</h3>${api.LEAD_STAGES.slice(0, 5).map(([k, l]) => { const n = leads.filter((x) => x.stage === k).length; return `<div class="de-row between small" style="padding:6px 0"><span>${l}</span><b>${n}</b></div><div class="de-progress"><i style="width:${leads.length ? (n / leads.length) * 100 : 0}%"></i></div>`; }).join("")}<a class="de-link small mt16" style="display:inline-block" href="#leads">Open pipeline →</a></div>
      <div class="de-card"><h3>Notifications</h3><div class="de-feed">${notes.map((n) => `<div><a href="${esc(n.link || "#")}" style="text-decoration:none"><b class="small">${esc(n.title)}</b><div class="mut xs">${esc(n.body || "")}</div></a></div>`).join("") || `<p class="mut small">No notifications.</p>`}</div></div>
    </div>
    <div class="de-card mt24"><h3>Quick actions</h3><div class="de-row">
      <a class="de-btn sm" href="#events/new">${icon("calendar-plus", 16)} Create event</a><a class="de-btn sm" href="#leads">${icon("user-plus", 16)} Add lead</a>
      <a class="de-btn sm" href="marketplace.html">${icon("search", 16)} Find vendors</a><a class="de-btn sm" href="templates.html">${icon("layout-template", 16)} Website templates</a>
      <a class="de-btn sm" href="#ai">${icon("sparkles", 16)} AI actions</a><a class="de-btn sm" href="profile.html?u=${ws.slug}" target="_blank">${icon("external-link", 16)} My public profile</a></div></div>`;
  $$("[data-task]", v).forEach((c) => (c.onchange = async () => { try { await api.setTaskStatus(await db.get("tasks", c.dataset.task), "done"); toast("Task done"); } catch (e) { toast(e.message, "err"); c.checked = false; } }));
}

// ------------------------------------------------------------------ LEADS (F02)
async function leads(v) {
  title("Lead pipeline");
  actions(`<button class="de-btn" data-intake>${icon("link", 16)} Intake form link</button><button class="de-btn primary" data-add>${icon("plus", 16)} Add lead</button>`);
  const rows = await db.list("leads", { eq: { workspace_id: ws.id }, order: ["last_contact_at", "desc"] });
  const members = await db.list("workspace_members", { eq: { workspace_id: ws.id } });
  v.innerHTML = `<div class="de-kanban">${api.LEAD_STAGES.map(([k, l]) => {
    const items = rows.filter((r) => r.stage === k);
    return `<div class="de-kcol" data-stage="${k}"><h4>${l}<span>${items.length}</span></h4>${items.map((r) => `
      <div class="de-kcard" draggable="true" data-lead="${r.id}"><b>${esc(r.full_name)}</b><div class="mut xs">${esc(r.event_type || "Event")} · ${r.event_date ? fmtDate(r.event_date) : "date TBC"}</div>
      <div class="de-row between mt8"><span class="de-pill gray">${esc(r.source)}</span><span class="xs mut">${esc(r.budget_range || "")}</span></div></div>`).join("")}</div>`;
  }).join("")}</div><p class="mut small mt16">Drag cards between stages. Inquiries from your <a class="de-link" href="profile.html?u=${ws.slug}" target="_blank">public profile</a> and intake forms land in “Lead”.</p>`;
  $$("[data-lead]", v).forEach((c) => { c.ondragstart = (e) => e.dataTransfer.setData("id", c.dataset.lead); c.onclick = () => leadModal(rows.find((r) => r.id === c.dataset.lead), members); });
  $$("[data-stage]", v).forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); }; col.ondragleave = () => col.classList.remove("over");
    col.ondrop = async (e) => { e.preventDefault(); await api.moveLead(e.dataTransfer.getData("id"), col.dataset.stage); toast(`Moved to ${col.querySelector("h4").firstChild.textContent}`); leads(v); };
  });
  $("[data-add]").onclick = () => leadModal(null, members);
  $("[data-intake]").onclick = async () => {
    const forms = await db.list("intake_forms", { eq: { workspace_id: ws.id } });
    const f = forms[0] || (await db.insert("intake_forms", { workspace_id: ws.id, title: "Event intake", fields: (await db.list("intake_forms", { limit: 1 }))[0]?.fields || [] }));
    const url = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}intake.html?f=${f.id}`;
    modal(`<h3 class="de-h3">Client intake form</h3><p class="muted small">Share this link. Every submission becomes a lead here.</p><input value="${url}" readonly onclick="this.select()" class="mt16"><div class="de-row mt16"><a class="de-btn sm" target="_blank" href="${url}">Open form</a><a class="de-btn sm" target="_blank" href="https://wa.me/?text=${encodeURIComponent("Tell us about your event: " + url)}">${icon("message-circle", 14)} Share on WhatsApp</a></div>`);
  };
}
function leadModal(lead, members) {
  const L = lead || {};
  const m = modal(`<h3 class="de-h3">${lead ? esc(lead.full_name) : "New lead"}</h3>
    <form class="de-form mt16"><div class="de-grid g2"><label class="de-field"><span>Name</span><input name="full_name" required value="${esc(L.full_name || "")}"></label><label class="de-field"><span>Source</span><select name="source">${["Instagram", "WhatsApp", "Referral", "Website", "Public profile", "Walk-in", "Other"].map((s) => `<option ${L.source === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
    <label class="de-field"><span>Email</span><input name="email" type="email" value="${esc(L.email || "")}"></label><label class="de-field"><span>WhatsApp</span><input name="phone" value="${esc(L.phone || "")}"></label>
    <label class="de-field"><span>Event type</span><select name="event_type">${EVENT_TYPES.map((t) => `<option value="${t.id}" ${L.event_type === t.id ? "selected" : ""}>${t.label}</option>`).join("")}</select></label><label class="de-field"><span>Event date</span><input name="event_date" type="date" value="${esc(L.event_date || "")}"></label>
    <label class="de-field"><span>Budget range</span><input name="budget_range" value="${esc(L.budget_range || "")}" placeholder="₦5M–₦8M"></label><label class="de-field"><span>Assigned to</span><select name="assigned_to">${members.filter((x) => x.user_id).map((x) => `<option value="${x.user_id}" ${L.assigned_to === x.user_id ? "selected" : ""}>${esc(x.full_name)}</option>`).join("")}</select></label></div>
    <label class="de-field"><span>Notes</span><textarea name="notes">${esc(L.notes || "")}</textarea></label>
    ${lead ? `<label class="de-field"><span>Stage</span><select name="stage">${api.LEAD_STAGES.map(([k, l]) => `<option value="${k}" ${L.stage === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
    <div class="de-row between">${lead ? `<div class="de-row">${lead.client_id ? `<a class="de-btn sm" href="#client/${lead.client_id}">View client</a>` : `<button type="button" class="de-btn sm ok" data-convert>Won → create client + event</button>`}<button type="button" class="de-btn sm" data-proposal>Send proposal</button>${L.phone ? `<a class="de-btn sm" target="_blank" href="https://wa.me/${L.phone.replace(/\D/g, "")}">${icon("message-circle", 14)} WhatsApp</a>` : ""}</div>` : "<span></span>"}<button class="de-btn primary">Save</button></div></form>`, { width: 640 });
  const f = m.el.querySelector("form");
  f.onsubmit = async (e) => { e.preventDefault(); const d = formData(f);
    try { if (lead) { await db.update("leads", lead.id, { ...d, last_contact_at: new Date().toISOString() }); if (d.stage !== lead.stage) await api.moveLead(lead.id, d.stage); } else await api.createLead(ws.id, d, d.source);
      m.close(); toast("Saved"); dispatchEvent(new HashChangeEvent("hashchange")); } catch (err) { toast(err.message, "err"); } };
  const cv = m.el.querySelector("[data-convert]");
  if (cv) cv.onclick = async () => { try { const r = await api.convertLead(lead, { createEventToo: true, user }); m.close(); toast("Client and event created"); location.hash = `event/${r.event.id}`; } catch (err) { toast(err.message, "err"); } };
  const pp = m.el.querySelector("[data-proposal]");
  if (pp) pp.onclick = () => { m.close(); proposalModal(lead); };
}
function proposalModal(lead) {
  const m = modal(`<h3 class="de-h3">Proposal for ${esc(lead.full_name)}</h3><p class="muted small">The client gets a link, can accept online, and acceptance creates the event + invoice with milestones automatically.</p>
    <form class="de-form mt16"><label class="de-field"><span>Title</span><input name="title" required value="${esc(lead.full_name)} — ${esc(lead.event_type || "Event")}"></label>
    <div class="de-grid g2"><label class="de-field"><span>Event date</span><input name="event_date" type="date" required value="${esc(lead.event_date || "")}"></label><label class="de-field"><span>Guests</span><input name="guest_count" type="number" value="${lead.guest_count || 150}"></label></div>
    <div class="de-field"><span>Packages</span>${(ws.packages?.length ? ws.packages : [{ name: "Full planning", price: 1500000 }]).map((p, i) => `<label class="de-check"><input type="checkbox" name="pk" value="${i}" ${i === 0 ? "checked" : ""}> ${esc(p.name)} — ${money(p.price)}</label>`).join("")}</div>
    <label class="de-field"><span>Message</span><textarea name="notes">Thank you for considering us. Here's what we propose for your event.</textarea></label><button class="de-btn primary">Create & send proposal</button></form>`, { width: 560 });
  m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); const pk = [].concat(d.pk || []).map((i) => ws.packages[i] || { name: "Full planning", price: 1500000 });
    const p = await api.createProposal(ws, { lead_id: lead.id, title: d.title, event_type: lead.event_type, event_date: d.event_date, guest_count: d.guest_count, packages: pk, notes: d.notes });
    const url = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}proposal.html?t=${p.token}`;
    m.el.innerHTML = `<h3 class="de-h3">Proposal ready</h3><input class="mt16" readonly value="${url}" onclick="this.select()"><div class="de-row mt16"><a class="de-btn sm" target="_blank" href="${url}">Preview</a>${lead.phone ? `<a class="de-btn sm primary" target="_blank" href="https://wa.me/${lead.phone.replace(/\D/g, "")}?text=${encodeURIComponent("Your proposal: " + url)}">Send on WhatsApp</a>` : ""}</div>`; };
}

// ------------------------------------------------------------------ CLIENTS (F03)
async function clients(v) {
  title("Clients");
  actions(`<button class="de-btn primary" data-add>${icon("plus", 16)} Add client</button>`);
  const rows = await db.list("clients", { eq: { workspace_id: ws.id } });
  const evs = await db.list("events", { eq: { workspace_id: ws.id } });
  v.innerHTML = rows.length ? `<div class="de-table-wrap"><table class="de-table"><tr><th>Client</th><th>Contact</th><th>Company</th><th>Source</th><th>Events</th></tr>${rows.map((c) => `<tr class="click" data-c="${c.id}"><td><div class="de-row">${avatar(c.full_name, 32)}<b>${esc(c.full_name)}</b></div></td><td>${esc(c.email)}<div class="mut xs">${esc(c.phone)}</div></td><td>${esc(c.company || "—")}</td><td>${esc(c.source || "")}</td><td>${evs.filter((e) => e.client_id === c.id).length}</td></tr>`).join("")}</table></div>` : empty("No clients yet. Won leads become clients automatically.");
  $$("[data-c]", v).forEach((r) => (r.onclick = () => (location.hash = `client/${r.dataset.c}`)));
  $("[data-add]").onclick = () => { const m = modal(`<h3 class="de-h3">New client</h3><form class="de-form mt16"><label class="de-field"><span>Full name</span><input name="full_name" required></label><div class="de-grid g2"><label class="de-field"><span>Email</span><input name="email" type="email"></label><label class="de-field"><span>WhatsApp</span><input name="phone"></label></div><label class="de-field"><span>Company</span><input name="company"></label><label class="de-field"><span>Notes</span><textarea name="notes"></textarea></label><button class="de-btn primary">Save client</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const c = await db.insert("clients", { ...formData(e.target), workspace_id: ws.id, source: "Manual", portal_token: api.uid("ptl_") }); m.close(); location.hash = `client/${c.id}`; }; };
}
async function client(v, [id]) {
  const c = await db.get("clients", id); if (!c) return (v.innerHTML = empty("Client not found."));
  title(c.full_name);
  const evs = await db.list("events", { eq: { client_id: id } }); const invs = await db.list("invoices", { eq: { client_id: id } });
  const docs = (await Promise.all(evs.map((e) => db.list("documents", { eq: { event_id: e.id } })))).flat();
  const log = c.conversation || [];
  const portal = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}portal.html?t=${c.portal_token}`;
  actions(`<a class="de-btn" target="_blank" href="${portal}">${icon("external-link", 16)} Client portal</a><a class="de-btn primary" href="#events/new?client=${c.id}">${icon("plus", 16)} New event</a>`);
  v.innerHTML = `<div class="de-grid" style="grid-template-columns:1fr 1.6fr">
    <div class="de-col"><div class="de-card"><div class="de-row">${avatar(c.full_name, 52)}<div><b style="font-size:17px">${esc(c.full_name)}</b><div class="muted small">${esc(c.company || "")}</div></div></div>
      <dl class="de-kv mt16"><dt>Email</dt><dd>${esc(c.email || "—")}</dd><dt>WhatsApp</dt><dd>${esc(c.phone || "—")} ${c.phone ? `<a class="de-link small" target="_blank" href="https://wa.me/${c.phone.replace(/\D/g, "")}">Chat</a>` : ""}</dd><dt>Source</dt><dd>${esc(c.source || "")}</dd><dt>Notes</dt><dd>${esc(c.notes || "")}</dd></dl></div>
      <div class="de-card"><h3>Contract</h3>${docs.filter((d) => d.type === "contract").map((d) => `<div class="de-row between small"><span>${esc(d.title)}</span>${d.acknowledged_at ? `<span class="de-pill green">Acknowledged ${fmtDate(d.acknowledged_at)}</span>` : `<span class="de-pill amber">Awaiting client</span>`}</div>`).join("") || `<p class="mut small">No contract yet.</p>`}
        <label class="de-btn sm mt16" style="cursor:pointer">${icon("upload", 14)} Upload contract<input type="file" hidden data-contract accept=".pdf,.doc,.docx,image/*"></label><p class="mut xs mt8">The client acknowledges it in their portal.</p></div></div>
    <div class="de-col"><div class="de-card"><h3>Events</h3>${evs.map((e) => `<a href="#event/${e.id}" class="de-row between" style="text-decoration:none;padding:8px 0;border-bottom:1px solid var(--border)"><span><b>${esc(e.title)}</b> <span class="mut small">${fmtDate(e.date)}</span></span>${statusPill(e.status)}</a>`).join("") || `<p class="mut small">No events.</p>`}</div>
      <div class="de-card"><h3>Invoices</h3>${invs.map((i) => `<div class="de-row between small" style="padding:7px 0"><span>${esc(i.number)} · ${money(i.amount)}</span>${statusPill(i.status)}</div>`).join("") || `<p class="mut small">No invoices.</p>`}</div>
      <div class="de-card"><h3>Conversation log</h3><form class="de-row" data-log><select name="channel" style="width:130px"><option>WhatsApp</option><option>Call</option><option>Email</option><option>Meeting</option></select><input name="text" placeholder="What was discussed?" required style="flex:1"><button class="de-btn sm">Log</button></form>
        <div class="de-feed mt16">${log.slice().reverse().map((l) => `<div><span class="de-pill gray">${esc(l.channel)}</span> <span class="small">${esc(l.text)}</span><div class="mut xs">${new Date(l.at).toLocaleString()} · ${esc(l.by)}</div></div>`).join("") || `<p class="mut small">Log calls, WhatsApp chats and meetings here.</p>`}</div></div></div></div>`;
  $("[data-log]", v).onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); await db.update("clients", c.id, { conversation: [...log, { ...d, at: new Date().toISOString(), by: user.full_name }] }); client(v, [id]); };
  $("[data-contract]", v).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const url = await db.uploadFile(f); await db.insert("documents", { workspace_id: ws.id, event_id: evs[0]?.id || null, client_id: c.id, type: "contract", title: f.name, file_url: url, generated_at: new Date().toISOString(), acknowledged_at: null }); toast("Contract uploaded — shared in client portal"); client(v, [id]); };
}

// ------------------------------------------------------------------ EVENTS list + wizard
async function events(v, args) {
  if ((args[0] || "").startsWith("new")) return newEvent(v, new URLSearchParams((args[0].split("?")[1]) || "").get("tpl"));
  title("Events");
  actions(`<a class="de-btn primary" href="#events/new">${icon("plus", 16)} New event</a>`);
  const rows = await db.list("events", { eq: { workspace_id: ws.id }, order: ["date", "asc"] });
  const clientsById = Object.fromEntries((await db.list("clients", { eq: { workspace_id: ws.id } })).map((c) => [c.id, c]));
  let filter = "active";
  const draw = () => {
    const list = rows.filter((e) => filter === "all" || (filter === "active" ? !["completed", "cancelled", "archived"].includes(e.status) : e.status === filter));
    $("#ev-list").innerHTML = list.length ? `<div class="de-grid g3">${list.map((e) => `<a class="de-card pad0 hover" href="#event/${e.id}" style="text-decoration:none">
      <div style="height:120px;background:url('${esc(e.cover_url)}') center/cover,linear-gradient(135deg,#ffedd5,#fde68a)"></div>
      <div style="padding:16px"><div class="de-row between"><b>${esc(e.title)}</b>${statusPill(e.status)}</div><div class="muted small mt8">${fmtDate(e.date)} · ${esc(e.venue || "")}</div>
      <div class="mut xs mt8">${esc(clientsById[e.client_id]?.full_name || "No client")} · ${e.guest_count} guests · ${money(e.budget)}</div></div></a>`).join("")}</div>` : empty("No events here.");
  };
  v.innerHTML = `<div class="de-chips mb16">${[["active", "Active"], ["planning", "Planning"], ["live", "Live"], ["completed", "Completed"], ["cancelled", "Cancelled"], ["all", "All"]].map(([k, l]) => `<button class="de-chip ${k === filter ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div><div id="ev-list"></div>`;
  $$("[data-f]", v).forEach((b) => (b.onclick = () => { filter = b.dataset.f; $$("[data-f]", v).forEach((x) => x.classList.toggle("on", x === b)); draw(); }));
  draw();
}
async function newEvent(v, tplPick) {
  title("Create event");
  const pre = Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] || ""));
  const cl = await db.list("clients", { eq: { workspace_id: ws.id } });
  const events = await db.list("events", { eq: { workspace_id: ws.id } });
  v.innerHTML = `<div class="de-card" style="max-width:860px"><form class="de-form" id="nf">
    <div class="de-grid g2"><label class="de-field"><span>Event title</span><input name="title" required placeholder="Wedding of David & Sarah"></label>
    <label class="de-field"><span>Event type</span><select name="type">${EVENT_TYPES.map((t) => `<option value="${t.id}">${t.label}</option>`).join("")}</select></label>
    <label class="de-field"><span>Client</span><select name="client_id"><option value="">— none —</option>${cl.map((c) => `<option value="${c.id}" ${pre.client === c.id ? "selected" : ""}>${esc(c.full_name)}</option>`).join("")}</select></label>
    <label class="de-field"><span>Hosts / names on the website</span><input name="hosts" placeholder="David & Sarah"></label>
    <label class="de-field"><span>Date</span><input name="date" type="date" required></label><label class="de-field"><span>Start time</span><input name="start_time" type="time" value="14:00"></label>
    <label class="de-field"><span>Venue</span><input name="venue"></label><label class="de-field"><span>City</span><input name="city" list="cities"><datalist id="cities">${CITIES.map((c) => `<option>${c}</option>`).join("")}</datalist></label>
    <label class="de-field"><span>Guest count</span><input name="guest_count" type="number" value="150"><small>${PLANS[ws.plan]?.guests ? `Your plan allows ${PLANS[ws.plan].guests} guests per event.` : "Unlimited guests on your plan."}</small></label><label class="de-field"><span>Budget (₦)</span><input name="budget" type="number" value="5000000"></label>
    <label class="de-field"><span>Theme / colours</span><input name="theme"></label><label class="de-field"><span>Copy structure from (F20)</span><select name="clone"><option value="">Start fresh</option>${events.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join("")}</select></label></div>
    <label class="de-check"><input type="checkbox" name="ticketing_enabled"> Sell tickets / paid registration for this event</label>
    <div class="de-field"><span>Website template</span><div class="de-grid g4" id="tpls">${TEMPLATES.map((t, i) => `<label class="de-card flat" style="padding:0;overflow:hidden;cursor:pointer"><input type="radio" name="template_id" value="${t.id}" ${(tplPick ? t.id === tplPick : i === 0) ? "checked" : ""} hidden><div style="height:80px;background:url('${t.cover.replace("w=1600", "w=400")}') center/cover,${t.theme.primary}"></div><div style="padding:9px"><b class="small">${t.name}</b><div class="mut xs">${t.types.slice(0, 2).join(", ")}</div></div></label>`).join("")}</div><small><a class="de-link" href="templates.html" target="_blank">Preview all templates</a></small></div>
    <div class="de-row end"><a class="de-btn ghost" href="#events">Cancel</a><button class="de-btn primary lg">Create event</button></div></form></div>`;
  const f = $("#nf");
  const pick = () => $$("#tpls label").forEach((l) => (l.style.outline = l.querySelector("input").checked ? "2px solid var(--orange)" : ""));
  $$("#tpls input").forEach((i) => (i.onchange = pick)); pick();
  f.type.onchange = () => { const t = TEMPLATES.find((x) => x.types.includes(f.type.value)); if (t) { f.querySelector(`[value="${t.id}"]`).checked = true; pick(); } };
  f.onsubmit = async (e) => {
    e.preventDefault(); const d = formData(f); d.ticketing_enabled = !!d.ticketing_enabled; d.workspace_id = ws.id;
    try { const ev = d.clone ? await api.cloneEvent(user, { ...(await db.get("events", d.clone)), ...d, id: d.clone }, { title: d.title, date: d.date }) : await api.createEvent(user, d);
      toast("Event created with tasks, checklist and website"); location.hash = `event/${ev.id}`; } catch (err) { toast(err.message, "err"); }
  };
}

// ------------------------------------------------------------------ VENDORS (F05)
async function vendors(v) {
  title("Vendors & venues");
  actions(`<a class="de-btn" href="marketplace.html">${icon("search", 16)} Browse marketplace</a><button class="de-btn primary" data-add>${icon("plus", 16)} Add private vendor</button>`);
  const evv = await db.list("event_vendors", { eq: { workspace_id: ws.id } });
  const ids = [...new Set(evv.map((r) => r.vendor_id))];
  const priv = await db.list("vendors", { eq: { workspace_id: ws.id } });
  const favs = await db.list("favorites", { eq: { user_id: user.id } });
  const all = [...priv, ...(await Promise.all([...new Set([...ids, ...favs.map((f) => f.vendor_id)])].filter((id) => !priv.some((p) => p.id === id)).map((id) => db.get("vendors", id)))).filter(Boolean)];
  let cat = "";
  const draw = () => { const list = all.filter((x) => !cat || x.category === cat);
    $("#vl").innerHTML = list.length ? `<div class="de-table-wrap"><table class="de-table"><tr><th>Vendor</th><th>Category</th><th>Contact</th><th>Rating</th><th>Performance</th><th>Events</th><th></th></tr>${list.map((x) => { const n = evv.filter((r) => r.vendor_id === x.id); return `<tr><td><b>${esc(x.business_name)}</b><div class="mut xs">${x.listed ? (x.verified ? "✔ Marketplace · verified" : "Marketplace") : "Private directory"}${x.capacity ? ` · capacity ${x.capacity}` : ""}</div></td><td>${esc(CATEGORIES.find((c) => c.id === x.category)?.label || x.category)}</td><td class="small">${esc(x.contact_name || "")} ${esc(x.phone || "")}</td><td>${x.rating ? "★ " + x.rating : "—"}</td><td>${x.performance_score != null ? `<div class="de-row" style="gap:6px"><div class="de-progress" style="width:70px"><i style="width:${x.performance_score}%"></i></div><b class="small">${x.performance_score}</b></div>` : "—"}</td><td>${n.length}</td><td>${x.listed ? `<a class="de-link small" href="vendor.html?id=${x.id}">Profile</a>` : `<button class="de-link small" data-edit="${x.id}">Edit</button>`}</td></tr>`; }).join("")}</table></div>` : empty("No vendors yet. Book from the marketplace or add your own.");
    $$("[data-edit]").forEach((b) => (b.onclick = () => vendorModal(all.find((x) => x.id === b.dataset.edit)))); };
  v.innerHTML = `<div class="de-chips mb16"><button class="de-chip on" data-c="">All</button>${CATEGORIES.map((c) => `<button class="de-chip" data-c="${c.id}">${c.label}</button>`).join("")}</div><div id="vl"></div><p class="mut small mt16">Performance score (0–100) is calculated from attendance, timeliness, delivery and complaints you record after each event.</p>`;
  $$("[data-c]", v).forEach((b) => (b.onclick = () => { cat = b.dataset.c; $$("[data-c]", v).forEach((x) => x.classList.toggle("on", x === b)); draw(); }));
  draw();
  $("[data-add]").onclick = () => vendorModal();
  function vendorModal(x = {}) {
    const m = modal(`<h3 class="de-h3">${x.id ? "Edit" : "Add"} private vendor</h3><p class="muted small">Only your workspace sees this vendor.</p><form class="de-form mt16"><label class="de-field"><span>Business name</span><input name="business_name" required value="${esc(x.business_name || "")}"></label>
      <div class="de-grid g2"><label class="de-field"><span>Category</span><select name="category">${CATEGORIES.map((c) => `<option value="${c.id}" ${x.category === c.id ? "selected" : ""}>${c.label}</option>`).join("")}</select></label><label class="de-field"><span>City</span><input name="city" value="${esc(x.city || "")}"></label>
      <label class="de-field"><span>Contact person</span><input name="contact_name" value="${esc(x.contact_name || "")}"></label><label class="de-field"><span>Phone / WhatsApp</span><input name="phone" value="${esc(x.phone || "")}"></label>
      <label class="de-field"><span>Typical price (₦)</span><input name="price_from" type="number" value="${x.price_from || ""}"></label><label class="de-field"><span>Venue capacity</span><input name="capacity" type="number" value="${x.capacity || ""}"></label></div>
      <label class="de-field"><span>Negotiation notes</span><textarea name="notes">${esc(x.notes || "")}</textarea></label><button class="de-btn primary">Save</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); x.id ? await db.update("vendors", x.id, { ...d, price_from: Number(d.price_from || 0) }) : await api.addPrivateVendor(ws.id, d); m.close(); vendors(v); };
  }
}

// ------------------------------------------------------------------ AI (F14)
async function ai(v) {
  title("AI actions");
  const evs = (await db.list("events", { eq: { workspace_id: ws.id } })).filter((e) => e.status !== "archived");
  const plan = PLANS[ws.plan] || PLANS.free;
  v.innerHTML = `${!plan.ai ? `<div class="de-card mb16" style="border-color:var(--orange)"><b>AI actions are part of Pro and Agency.</b> <a class="de-link" href="#settings/billing">Upgrade</a></div>` : ""}
    <div class="de-card mb16"><div class="de-row"><span class="b small">Event context</span><select id="aiev" style="max-width:360px">${evs.map((e) => `<option value="${e.id}">${esc(e.title)} · ${fmtDate(e.date)}</option>`).join("")}</select><span class="mut xs">${CONFIG.WORKER_URL ? "Powered by Gemini" : "Offline drafts (connect the AI Worker for Gemini)"}</span></div></div>
    <div class="de-grid g3">${ACTIONS.map((a) => `<div class="de-card hover" data-a="${a.id}"><div class="de-row"><span class="de-icon-btn" style="background:#fff7f0;color:var(--orange);border-color:#fed7aa">${icon(a.icon)}</span><b>${a.title}</b></div><p class="muted small mt8">${a.desc}</p></div>`).join("")}</div>
    <div class="de-card mt24" id="aiout" hidden><div class="de-row between"><h3 style="margin:0" id="aititle"></h3><div class="de-row"><button class="de-btn sm" data-copy>${icon("copy", 14)} Copy</button><button class="de-btn sm" data-save>${icon("save", 14)} Save to documents</button></div></div><pre id="aitext" style="white-space:pre-wrap;font:13.5px/1.6 ui-monospace,Menlo,monospace;margin-top:14px"></pre></div>`;
  $$("[data-a]", v).forEach((c) => (c.onclick = async () => {
    try { await api.assertLimit(ws, "ai"); } catch (e) { return toast(e.message, "err"); }
    const a = ACTIONS.find((x) => x.id === c.dataset.a); let input = "";
    if (a.input) { input = prompt(a.input) || ""; }
    $("#aiout").hidden = false; $("#aititle").textContent = a.title; $("#aitext").textContent = "Thinking…";
    try { $("#aitext").textContent = await runAction(a.id, $("#aiev").value, input); } catch (e) { $("#aitext").textContent = e.message; }
  }));
  v.querySelector("[data-copy]").onclick = () => { navigator.clipboard.writeText($("#aitext").textContent); toast("Copied"); };
  v.querySelector("[data-save]").onclick = async () => { await db.insert("documents", { workspace_id: ws.id, event_id: $("#aiev").value, type: "ai", title: $("#aititle").textContent, content: $("#aitext").textContent, generated_at: new Date().toISOString() }); toast("Saved to documents"); };
}

// ------------------------------------------------------------------ DOCUMENTS (F16)
async function documents(v) {
  title("Documents");
  const evs = await db.list("events", { eq: { workspace_id: ws.id } });
  const docs = await db.list("documents", { eq: { workspace_id: ws.id }, order: ["generated_at", "desc"] });
  v.innerHTML = `<div class="de-card mb24"><h3>Generate a document</h3><div class="de-row"><select id="dev" style="max-width:320px">${evs.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join("")}</select>${DOC_TYPES.map(([k, l]) => `<button class="de-btn sm" data-g="${k}">${l}</button>`).join("")}</div></div>
    <div class="de-table-wrap"><table class="de-table"><tr><th>Document</th><th>Type</th><th>Event</th><th>Created</th><th></th></tr>${docs.map((d) => `<tr><td><b>${esc(d.title)}</b></td><td>${esc(d.type)}</td><td>${esc(evs.find((e) => e.id === d.event_id)?.title || "—")}</td><td>${fmtDate((d.generated_at || d.created_at || "").slice(0, 10))}</td><td>${d.file_url ? `<a class="de-link small" target="_blank" href="${esc(d.file_url)}">Open</a>` : d.content ? `<button class="de-link small" data-open="${d.id}">Open</button>` : `<button class="de-link small" data-regen="${d.type}|${d.event_id}">Regenerate</button>`}</td></tr>`).join("") || `<tr><td colspan="5" class="mut">No documents yet.</td></tr>`}</table></div>`;
  $$("[data-g]", v).forEach((b) => (b.onclick = async () => { try { await api.assertLimit(ws, "docs"); await generate(b.dataset.g, $("#dev").value); documents(v); } catch (e) { toast(e.message, "err"); } }));
  $$("[data-regen]", v).forEach((b) => (b.onclick = () => { const [t, e] = b.dataset.regen.split("|"); generate(t, e); }));
  $$("[data-open]", v).forEach((b) => (b.onclick = () => { const d = docs.find((x) => x.id === b.dataset.open); d.content.startsWith("<!DOCTYPE") ? openDoc(d.content) : modal(`<h3 class="de-h3">${esc(d.title)}</h3><pre style="white-space:pre-wrap;font:13px ui-monospace,monospace">${esc(d.content)}</pre>`, { width: 760 }); }));
}

// ------------------------------------------------------------------ ANALYTICS (F17 + F21 export)
async function analytics(v) {
  title("Analytics");
  const plan = PLANS[ws.plan] || PLANS.free;
  const [evs, invs, pays, guests, tasks, evv] = await Promise.all(["events", "invoices", "payments", "guests", "tasks", "event_vendors"].map((t) => db.list(t, { eq: { workspace_id: ws.id } })));
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setMonth(d.getMonth() - 5 + i); return d.toISOString().slice(0, 7); });
  const rev = months.map((m) => pays.filter((p) => (p.created_at || "").startsWith(m) && ["invoice", "milestone"].includes(p.kind)).reduce((s, p) => s + p.amount, 0));
  const max = Math.max(1, ...rev);
  const byType = {}; evs.forEach((e) => (byType[e.type] = (byType[e.type] || 0) + 1));
  const confirmed = guests.filter((g) => g.rsvp_status === "attending");
  v.innerHTML = `<div class="de-grid g4">
    <div class="de-card de-stat"><span>Total invoiced</span><b>${moneyShort(invs.reduce((s, i) => s + i.amount, 0))}</b></div>
    <div class="de-card de-stat"><span>Collected</span><b>${moneyShort(pays.filter((p) => ["invoice", "milestone"].includes(p.kind)).reduce((s, p) => s + p.amount, 0))}</b></div>
    <div class="de-card de-stat"><span>Events (upcoming / done)</span><b>${evs.filter((e) => e.status !== "completed").length} / ${evs.filter((e) => e.status === "completed").length}</b></div>
    <div class="de-card de-stat"><span>RSVP → check-in</span><b>${confirmed.length ? Math.round((confirmed.filter((g) => g.checked_in).length / confirmed.length) * 100) : 0}%</b></div></div>
    <div class="de-grid g2 mt24"><div class="de-card"><h3>Revenue collected (6 months)</h3><div class="de-bar" style="margin-bottom:24px">${rev.map((r, i) => `<div style="height:${(r / max) * 100}%" title="${money(r)}"><span>${new Date(months[i] + "-01").toLocaleDateString("en", { month: "short" })}</span></div>`).join("")}</div></div>
    <div class="de-card"><h3>Events by type</h3>${Object.entries(byType).map(([k, n]) => `<div class="de-row between small" style="padding:5px 0"><span style="text-transform:capitalize">${k}</span><b>${n}</b></div><div class="de-progress"><i style="width:${(n / evs.length) * 100}%"></i></div>`).join("")}</div></div>
    ${plan.analytics !== "basic" ? `<div class="de-grid g2 mt24"><div class="de-card"><h3>Task completion</h3>${evs.map((e) => { const t = tasks.filter((x) => x.event_id === e.id); const d = t.filter((x) => x.status === "done").length; return t.length ? `<div class="de-row between small" style="padding:5px 0"><span>${esc(e.title)}</span><b>${Math.round((d / t.length) * 100)}%</b></div>` : ""; }).join("")}</div>
      <div class="de-card"><h3>Vendor reliability</h3>${(await Promise.all([...new Set(evv.map((r) => r.vendor_id))].map((id) => db.get("vendors", id)))).filter(Boolean).sort((a, b) => (b.performance_score || 0) - (a.performance_score || 0)).map((x) => `<div class="de-row between small" style="padding:5px 0"><span>${esc(x.business_name)}</span><b>${x.performance_score ?? "—"}</b></div>`).join("")}</div></div>` : `<div class="de-card mt24"><b>Full analytics</b> (task completion, vendor reliability, export) are included in Pro and Agency. <a class="de-link" href="#settings/billing">Upgrade</a></div>`}
    ${plan.analytics === "export" ? `<button class="de-btn mt24" data-export>${icon("download", 16)} Export CSV</button>` : ""}`;
  const ex = v.querySelector("[data-export]");
  if (ex) ex.onclick = () => { const csv = "event,type,date,status,guests,budget\n" + evs.map((e) => [e.title, e.type, e.date, e.status, e.guest_count, e.budget].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "downtown-events-analytics.csv"; a.click(); };
}

// ------------------------------------------------------------------ MESSAGES (vendor threads)
async function messages(v, [tid]) {
  title("Messages");
  const threads = (await db.list("threads", { eq: { planner_profile_id: user.id }, order: ["last_message_at", "desc"] }));
  const cur = threads.find((t) => t.id === tid) || threads[0];
  const msgs = cur ? await db.list("messages", { eq: { thread_id: cur.id }, order: ["created_at", "asc"] }) : [];
  const vnames = Object.fromEntries(await Promise.all(threads.map(async (t) => [t.vendor_id, (await db.get("vendors", t.vendor_id))?.business_name])));
  v.innerHTML = threads.length ? `<div class="de-grid" style="grid-template-columns:300px 1fr"><div class="de-card pad0">${threads.map((t) => `<a href="#messages/${t.id}" style="display:block;padding:14px;border-bottom:1px solid var(--border);text-decoration:none;${t === cur ? "background:var(--bg-soft)" : ""}"><b class="small">${esc(vnames[t.vendor_id] || "Vendor")}</b><div class="mut xs">${esc(t.subject)}</div></a>`).join("")}</div>
    <div class="de-card" style="display:flex;flex-direction:column;min-height:420px"><b>${esc(vnames[cur.vendor_id] || "")}</b><div class="mut xs mb16">${esc(cur.subject)}</div><div style="flex:1;display:flex;flex-direction:column;gap:10px">${msgs.map((m) => `<div style="align-self:${m.sender_id === user.id ? "flex-end" : "flex-start"};max-width:70%;padding:10px 14px;border-radius:14px;background:${m.sender_id === user.id ? "var(--orange);color:#fff" : "var(--bg-soft)"}"><div class="small">${esc(m.body)}</div><div class="xs" style="opacity:.7;margin-top:4px">${new Date(m.created_at).toLocaleString()}</div></div>`).join("")}</div>
    <form class="de-row mt16" data-send><input name="body" required placeholder="Write a message…" style="flex:1"><button class="de-btn primary">Send</button></form></div></div>` : empty("No conversations yet. Booking a vendor opens a thread.", `<a class="de-btn primary sm" href="marketplace.html">Find vendors</a>`);
  const f = v.querySelector("[data-send]"); if (f) f.onsubmit = async (e) => { e.preventDefault(); await api.sendMessage(user, cur, f.body.value); messages(v, [cur.id]); };
}

// ------------------------------------------------------------------ TEAM (F01)
async function team(v) {
  title("Team");
  const rows = await db.list("workspace_members", { eq: { workspace_id: ws.id } });
  const limit = PLANS[ws.plan]?.seats;
  actions(role === "owner" || role === "admin" ? `<button class="de-btn primary" data-inv>${icon("user-plus", 16)} Invite member</button>` : "");
  v.innerHTML = `<p class="muted mb16">${rows.length} of ${limit || "unlimited"} seats used on the ${PLANS[ws.plan]?.name} plan.</p><div class="de-table-wrap"><table class="de-table"><tr><th>Member</th><th>Role</th><th>Status</th><th>WhatsApp</th><th></th></tr>${rows.map((m) => `<tr><td><div class="de-row">${avatar(m.full_name || m.email, 30)}<div><b>${esc(m.full_name || "—")}</b><div class="mut xs">${esc(m.email)}</div></div></div></td>
    <td>${m.role === "owner" ? "Owner" : `<select data-role="${m.id}" ${role !== "owner" && role !== "admin" ? "disabled" : ""}>${Object.entries(ROLES).filter(([k]) => k !== "owner").map(([k, l]) => `<option value="${k}" ${m.role === k ? "selected" : ""}>${l}</option>`).join("")}</select>`}</td><td>${statusPill(m.status)}</td><td class="small">${esc(m.phone || "")}</td>
    <td>${m.status === "invited" ? `<button class="de-link small" data-copy="${m.invite_token}">Copy invite link</button>` : ""}${m.role !== "owner" && (role === "owner" || role === "admin") ? ` <button class="de-link small" style="color:var(--bad)" data-rm="${m.id}">Remove</button>` : ""}</td></tr>`).join("")}</table></div>
    <div class="de-card mt24"><h3>What each role can do</h3><dl class="de-kv small"><dt>Owner / Admin</dt><dd>Everything, including billing and team.</dd><dt>Coordinator</dt><dd>Leads, clients, events, vendors, AI, documents.</dd><dt>Finance</dt><dd>Budgets, invoices, payment milestones, analytics.</dd><dt>Vendor Manager</dt><dd>Vendors, bookings and vendor messages.</dd><dt>Check-In Staff</dt><dd>Event Day Mode check-in and guest lookup.</dd><dt>Day-of Staff</dt><dd>Read-only on event day; can log incidents.</dd></dl></div>`;
  $$("[data-role]", v).forEach((s) => (s.onchange = async () => { await db.update("workspace_members", s.dataset.role, { role: s.value }); toast("Role updated"); }));
  $$("[data-rm]", v).forEach((b) => (b.onclick = async () => { if (confirm("Remove this member?")) { await db.remove("workspace_members", b.dataset.rm); team(v); } }));
  $$("[data-copy]", v).forEach((b) => (b.onclick = () => { navigator.clipboard.writeText(`${location.origin}${location.pathname.replace(/[^/]*$/, "")}signup.html?invite=${b.dataset.copy}`); toast("Invite link copied"); }));
  const inv = v.parentElement.parentElement.querySelector("[data-inv]");
  if (inv) inv.onclick = () => { const m = modal(`<h3 class="de-h3">Invite a team member</h3><form class="de-form mt16"><label class="de-field"><span>Name</span><input name="full_name"></label><label class="de-field"><span>Email</span><input name="email" type="email" required></label><label class="de-field"><span>WhatsApp</span><input name="phone"></label><label class="de-field"><span>Role</span><select name="role">${Object.entries(ROLES).filter(([k]) => k !== "owner").map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label><button class="de-btn primary">Send invite</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); try { await api.inviteMember(ws, formData(e.target)); m.close(); toast("Invite sent"); team(v); } catch (err) { toast(err.message, "err"); } }; };
}

// ------------------------------------------------------------------ SETTINGS
async function settings(v, [tab = "profile"]) {
  title("Settings");
  const tabs = [["profile", "Workspace & public profile"], ["notifications", "WhatsApp & notifications"], ["billing", "Plan & billing"], ["integrations", "Integrations"], ["automations", "Automation log"]];
  v.innerHTML = `<div class="de-tabs">${tabs.map(([k, l]) => `<a href="#settings/${k}" class="${k === tab ? "on" : ""}">${l}</a>`).join("")}</div><div id="st"></div>`;
  const st = $("#st");
  if (tab === "profile") {
    st.innerHTML = `<form class="de-card de-form" style="max-width:820px"><div class="de-grid g2"><label class="de-field"><span>Business name</span><input name="name" value="${esc(ws.name)}"></label><label class="de-field"><span>Public URL</span><input name="slug" value="${esc(ws.slug)}"><small>${CONFIG.ROOT_DOMAIN}/p/${esc(ws.slug)} · <a class="de-link" target="_blank" href="profile.html?u=${ws.slug}">view</a></small></label>
      <label class="de-field"><span>City</span><input name="city" value="${esc(ws.city || "")}"></label><label class="de-field"><span>Years of experience</span><input name="years_experience" type="number" value="${ws.years_experience || ""}"></label>
      <label class="de-field"><span>Public email</span><input name="email" value="${esc(ws.email || "")}"></label><label class="de-field"><span>WhatsApp</span><input name="phone" value="${esc(ws.phone || "")}"></label>
      <label class="de-field"><span>Instagram</span><input name="instagram" value="${esc(ws.instagram || "")}"></label><label class="de-field"><span>Specialties (comma separated)</span><input name="specialties" value="${esc((ws.specialties || []).join(", "))}"></label></div>
      <label class="de-field"><span>Bio</span><textarea name="bio">${esc(ws.bio || "")}</textarea></label>
      <div class="de-field"><span>Service packages</span><div id="pk">${(ws.packages || []).map((p) => pkRow(p)).join("")}</div><button type="button" class="de-btn sm" data-addpk>+ Add package</button></div>
      <label class="de-check"><input type="checkbox" name="public" ${ws.public ? "checked" : ""}> Show my public profile and list me in Discover</label>
      ${PLANS[ws.plan]?.branding ? `<label class="de-field"><span>Brand colour (white-label)</span><input type="color" name="brand_color" value="${ws.settings?.brand_color || "#FF6B00"}" style="width:80px;padding:4px"></label>` : ""}
      <button class="de-btn primary">Save</button></form>`;
    const f = st.querySelector("form");
    f.querySelector("[data-addpk]").onclick = () => $("#pk").insertAdjacentHTML("beforeend", pkRow({}));
    f.onsubmit = async (e) => { e.preventDefault(); const d = formData(f);
      const packages = $$("#pk .pkr").map((r) => ({ name: r.querySelector("[name=pn]").value, price: Number(r.querySelector("[name=pp]").value || 0), desc: r.querySelector("[name=pd]").value })).filter((p) => p.name);
      await db.update("workspaces", ws.id, { name: d.name, slug: d.slug, city: d.city, years_experience: Number(d.years_experience || 0), email: d.email, phone: d.phone, instagram: d.instagram, bio: d.bio, specialties: d.specialties.split(",").map((s) => s.trim()).filter(Boolean), packages, public: !!d.public, settings: { ...ws.settings, brand_color: d.brand_color || ws.settings?.brand_color } });
      toast("Saved"); };
  } else if (tab === "notifications") {
    const s = ws.settings?.whatsapp || {};
    const types = [["rsvp", "RSVP confirmations with QR (WF-01)"], ["reminders", "RSVP reminders 72h before (WF-02)"], ["tasks", "Task reminders to team (WF-03)"], ["invoices", "Invoice + milestone payment links (WF-04, WF-14)"], ["vendor", "Vendor day-before reminders (WF-07)"], ["briefing", "Event-day 07:00 team briefing (WF-08)"], ["feedback", "Post-event feedback (WF-09)"]];
    const log = await db.list("notifications_log", { eq: { workspace_id: ws.id }, order: ["sent_at", "desc"], limit: 30 });
    st.innerHTML = `<div class="de-card" style="max-width:720px">${!PLANS[ws.plan]?.whatsapp ? `<p class="mb16"><b>WhatsApp notifications are part of Pro and Agency.</b></p>` : ""}${types.map(([k, l]) => `<label class="de-check" style="padding:9px 0;border-bottom:1px solid var(--border)"><input type="checkbox" data-k="${k}" ${s[k] !== false ? "checked" : ""}> ${l}</label>`).join("")}</div>
      <h3 class="mt32 mb16">Notifications log</h3><div class="de-table-wrap"><table class="de-table"><tr><th>When</th><th>Channel</th><th>Recipient</th><th>Type</th><th>Status</th></tr>${log.map((l) => `<tr><td class="small">${new Date(l.sent_at).toLocaleString()}</td><td>${esc(l.channel)}</td><td class="small">${esc(l.recipient)}</td><td>${esc(l.message_type)}</td><td>${statusPill(l.status)}</td></tr>`).join("") || `<tr><td colspan="5" class="mut">Nothing sent yet.</td></tr>`}</table></div>`;
    $$("[data-k]", st).forEach((c) => (c.onchange = async () => { const w = await db.get("workspaces", ws.id); await db.update("workspaces", ws.id, { settings: { ...w.settings, whatsapp: { ...(w.settings?.whatsapp || {}), [c.dataset.k]: c.checked } } }); toast("Saved"); }));
  } else if (tab === "billing") {
    const sub = await db.findOne("subscriptions", { eq: { workspace_id: ws.id } });
    const u = await api.usage(ws);
    st.innerHTML = `<div class="de-card mb24"><div class="de-row between"><div><b>${PLANS[ws.plan]?.name} plan</b> ${statusPill(sub?.status || "active")}<div class="muted small mt8">${sub?.status === "trialing" ? `Trial ends ${fmtDate(sub.expires_at)}` : sub?.expires_at ? `Renews ${fmtDate(sub.expires_at)}` : ""} · ${u.activeEvents} active event(s) · ${u.leads} leads</div></div></div></div>
      <div class="de-grid g3">${["free", "pro", "agency"].map((k) => { const p = PLANS[k]; return `<div class="de-card" style="${ws.plan === k ? "border-color:var(--orange)" : ""}"><b>${p.name}</b><div class="de-h2 mt8">${p.price ? money(p.price) : "₦0"}<span class="mut small">/mo</span></div><ul class="small muted" style="padding-left:18px;line-height:1.9"><li>${p.events ?? "Unlimited"} active events</li><li>${p.guests ?? "Unlimited"} guests/event</li><li>${p.seats} team seats</li><li>${p.ai ? "AI actions, WhatsApp, documents" : "No AI / WhatsApp"}</li><li>${p.branding ? "Custom branding" : "Downtown Events branding"}</li></ul>
        ${ws.plan === k ? `<span class="de-pill green">Current plan</span>` : k === "free" ? "" : `<div class="de-row"><button class="de-btn primary sm" data-up="${k}|monthly">Monthly</button><button class="de-btn sm" data-up="${k}|annual">Annual −20%</button></div>`}</div>`; }).join("")}</div>
      <h3 class="mt32 mb16">Billing history</h3><div class="de-table-wrap"><table class="de-table"><tr><th>Date</th><th>Description</th><th>Amount</th><th>Ref</th></tr>${(await db.list("payments", { eq: { workspace_id: ws.id, kind: "subscription" } })).map((p) => `<tr><td>${fmtDate((p.created_at || "").slice(0, 10))}</td><td>Subscription</td><td>${money(p.amount)}</td><td class="small">${esc(p.ref)}</td></tr>`).join("") || `<tr><td colspan="4" class="mut">No payments yet.</td></tr>`}</table></div>`;
    $$("[data-up]", st).forEach((b) => (b.onclick = async () => { const [plan, interval] = b.dataset.up.split("|"); try { await api.startSubscription(user, plan, interval, ws.id); toast("Plan upgraded"); location.reload(); } catch (e) { toast(e.message, "err"); } }));
  } else if (tab === "integrations") {
    const row = (name, ok, desc) => `<div class="de-row between" style="padding:14px 0;border-bottom:1px solid var(--border)"><div><b>${name}</b><div class="muted small">${desc}</div></div>${ok ? `<span class="de-pill green">Connected</span>` : `<span class="de-pill gray">Not configured</span>`}</div>`;
    st.innerHTML = `<div class="de-card" style="max-width:760px">${row("Supabase", db.mode === "supabase", "Auth, database (RLS) and file storage. Set SUPABASE_URL + SUPABASE_ANON_KEY in assets/js/env.js.")}${row("Flutterwave", !!CONFIG.FLUTTERWAVE_PUBLIC_KEY, "Card, bank transfer and USSD payments, payment links and recurring plans.")}${row("Cloudflare Worker", !!CONFIG.WORKER_URL, "Payment verification + webhooks, QR, and the Gemini AI proxy (workers/api).")}${row("n8n", !!CONFIG.N8N_WEBHOOK_BASE, "WF-01…WF-19 automations: WhatsApp (GreenAPI), email, reminders.")}${row("Gemini AI", !!CONFIG.WORKER_URL, "Configured inside the Worker (GEMINI_API_KEY secret).")}${row("GreenAPI WhatsApp", !!CONFIG.N8N_WEBHOOK_BASE, "Configured inside n8n credentials; inbound webhook → WF-13.")}<p class="muted small mt16">Setup steps: <code>docs/SETUP.md</code>. Secret keys never go in the browser.</p></div>`;
  } else if (tab === "automations") {
    const log = await db.list("automation_log", { order: ["at", "desc"], limit: 60 });
    st.innerHTML = `<p class="muted mb16">Every action below is sent to n8n at <code>${esc(CONFIG.N8N_WEBHOOK_BASE || "N8N_WEBHOOK_BASE (not set)")}/&lt;event&gt;</code>.</p><div class="de-grid g2"><div class="de-table-wrap"><table class="de-table"><tr><th>Event</th><th>Workflow</th><th>What n8n does</th></tr>${Object.entries(AUTOMATIONS).map(([k, [wf, d]]) => `<tr><td><code>${k}</code></td><td class="small nowrap">${wf}</td><td class="small">${d}</td></tr>`).join("")}</table></div>
      <div class="de-table-wrap"><table class="de-table"><tr><th>Recent</th><th>When</th><th>Delivered</th></tr>${log.map((l) => `<tr><td><code>${esc(l.event)}</code></td><td class="small">${new Date(l.at).toLocaleTimeString()}</td><td>${l.target ? (l.delivered ? "✓" : "✗") : "logged"}</td></tr>`).join("") || `<tr><td colspan="3" class="mut">No events yet — try creating a lead.</td></tr>`}</table></div></div>`;
  }
}
function pkRow(p) { return `<div class="de-row pkr mb8"><input name="pn" placeholder="Package" value="${esc(p.name || "")}" style="flex:1"><input name="pp" type="number" placeholder="Price" value="${p.price || ""}" style="width:140px"><input name="pd" placeholder="Short description" value="${esc(p.desc || "")}" style="flex:2"></div>`; }

// ------------------------------------------------------------------ NOTIFICATIONS
async function notifications(v) {
  title("Notifications");
  const rows = await db.list("notifications", { eq: { user_id: user.id }, order: ["created_at", "desc"] });
  for (const n of rows.filter((n) => !n.read)) await db.update("notifications", n.id, { read: true });
  $("#de-bell-n").textContent = "";
  v.innerHTML = `<div class="de-card de-feed">${rows.map((n) => `<div><a href="${esc(n.link || "#")}" style="text-decoration:none"><b>${esc(n.title)}</b> <span class="mut xs">${new Date(n.created_at).toLocaleString()}</span><div class="muted small">${esc(n.body || "")}</div></a></div>`).join("") || `<p class="mut">No notifications.</p>`}</div>`;
}
