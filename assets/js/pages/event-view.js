// Event detail: #event/<id>/<tab>. Tabs follow brief §7 (Overview, Guests, Vendors, Budget, Tasks,
// Logistics, Notes, Docs) plus Website, Tickets, Invitations (built now) and Close (post-event F13).
import { db } from "../db.js";
import { CONFIG, PLANS } from "../config.js";
import { $, $$, esc, money, moneyShort, fmtDate, daysUntil, toast, modal, formData, icon, icons, avatar, statusPill, empty, qrSvg } from "../ui.js";
import * as api from "../api.js";
import { CATEGORIES } from "../seed.js";
import { getTemplate } from "../templates.js";
import { DOC_TYPES, generate, invoiceHtml, openDoc } from "../docs.js";
import { INVITES, inviteCard } from "../invitations.js";

const TABS = [["overview", "Overview"], ["guests", "Guests"], ["vendors", "Vendors"], ["budget", "Budget & payments"], ["tasks", "Tasks"], ["logistics", "Logistics"], ["notes", "Notes"],
  ["docs", "Documents"], ["website", "Website"], ["invitations", "Invitations"], ["tickets", "Tickets"], ["close", "Post-event"]];
const TAB_ROLES = { guests: ["checkin", "dayof"], vendors: ["vendor_manager"], budget: ["finance"] };

export async function eventView(v, [id, tab = "overview"], ctx) {
  const ev = await db.get("events", id);
  if (!ev || ev.workspace_id !== ctx.ws.id) return (v.innerHTML = empty("Event not found."));
  const { role } = ctx;
  const allowed = TABS.filter(([k]) => ["owner", "admin", "coordinator"].includes(role) || k === "overview" || k === "notes" || (TAB_ROLES[k] || []).includes(role));
  $("#de-title").innerHTML = `${esc(ev.title)} <span style="font-size:14px;vertical-align:middle">${statusPill(ev.status)}</span>`;
  $("#de-top-actions").innerHTML = `<a class="de-btn" href="live.html?e=${ev.id}">${icon("radio", 16)} Event Day Mode</a>${["owner", "admin", "coordinator"].includes(role) ? `<button class="de-btn" data-clone>${icon("copy", 16)} Clone</button>` : ""}`;
  $("[data-clone]")?.addEventListener("click", () => {
    const m = modal(`<h3 class="de-h3">Clone event structure</h3><p class="muted small">Copies tasks (re-dated), vendors, logistics, budget lines and website design. Guests and payments are not copied.</p><form class="de-form mt16"><label class="de-field"><span>New title</span><input name="title" required value="${esc(ev.title)} (copy)"></label><label class="de-field"><span>New date</span><input name="date" type="date" required></label><button class="de-btn primary">Clone</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); try { const n = await api.cloneEvent(ctx.user, ev, formData(e.target)); m.close(); location.hash = `event/${n.id}`; } catch (err) { toast(err.message, "err"); } };
  });
  v.innerHTML = `<div class="de-tabs">${allowed.map(([k, l]) => `<a href="#event/${ev.id}/${k}" class="${k === tab ? "on" : ""}">${l}</a>`).join("")}</div><div id="tab"></div>`;
  const T = $("#tab");
  const fn = { overview, guests, vendors, budget, tasks, logistics, notes, docs, website, invitations, tickets, close }[tab] || overview;
  await fn(T, ev, ctx);
  icons();
}
const reload = () => dispatchEvent(new HashChangeEvent("hashchange"));

// ---------------------------------------------------------------- overview
async function overview(T, ev, { ws, user }) {
  const [guests, tasks, budget, evv, ms, notes] = await Promise.all(["guests", "tasks", "budget_items", "event_vendors", "payment_schedule", "event_notes"].map((t) => db.list(t, { eq: { event_id: ev.id } })));
  const client = ev.client_id ? await db.get("clients", ev.client_id) : null;
  const site = await api.siteForEvent(ev.id);
  const yes = guests.filter((g) => g.rsvp_status === "attending").length;
  const done = tasks.filter((t) => t.status === "done").length;
  const spent = budget.reduce((s, b) => s + (b.actual || 0), 0);
  const phases = api.PHASES.map((p) => { const t = tasks.filter((x) => x.phase === p); return t.length ? [p, Math.round((t.filter((x) => x.status === "done").length / t.length) * 100)] : null; }).filter(Boolean);
  T.innerHTML = `<div class="de-grid g4">
    <div class="de-card de-stat"><span>Days to go</span><b>${Math.max(0, daysUntil(ev.date))}</b><small class="mut">${fmtDate(ev.date)} ${esc(ev.start_time || "")}</small></div>
    <div class="de-card de-stat"><span>RSVPs in</span><b>${yes} <span class="mut" style="font-size:16px">/ ${ev.guest_count}</span></b><div class="de-progress mt8"><i style="width:${Math.min(100, (yes / Math.max(1, ev.guest_count)) * 100)}%"></i></div></div>
    <div class="de-card de-stat"><span>Budget used</span><b>${moneyShort(spent)} <span class="mut" style="font-size:16px">/ ${moneyShort(ev.budget)}</span></b><div class="de-progress mt8"><i style="width:${Math.min(100, (spent / Math.max(1, ev.budget)) * 100)}%"></i></div></div>
    <div class="de-card de-stat"><span>Tasks done</span><b>${done} <span class="mut" style="font-size:16px">/ ${tasks.length}</span></b><div class="de-progress mt8"><i style="width:${(done / Math.max(1, tasks.length)) * 100}%"></i></div></div></div>
  <div class="de-grid mt24" style="grid-template-columns:1.3fr 1fr">
    <div class="de-card"><div class="de-row between"><h3 style="margin:0">Details</h3><button class="de-btn sm" data-edit>${icon("pencil", 14)} Edit</button></div>
      <dl class="de-kv mt16"><dt>Client</dt><dd>${client ? `<a class="de-link" href="#client/${client.id}">${esc(client.full_name)}</a>` : "—"}</dd><dt>Type</dt><dd style="text-transform:capitalize">${esc(ev.type)}</dd><dt>Venue</dt><dd>${esc(ev.venue)}, ${esc(ev.city)}</dd><dt>Theme</dt><dd>${esc(ev.theme || "—")}</dd>
      <dt>Website</dt><dd>${site ? `<a class="de-link" target="_blank" href="site.html?s=${site.subdomain}">${site.subdomain}.${CONFIG.ROOT_DOMAIN}</a> ${statusPill(site.published ? "published" : "draft")}` : "—"}</dd><dt>Vendors</dt><dd>${evv.length} (${evv.filter((x) => ["confirmed", "paid"].includes(x.status)).length} confirmed)</dd>
      <dt>Emergency</dt><dd>${(ev.emergency_contacts || []).map((c) => `${esc(c.name)} <a class="de-link" href="tel:${esc(c.phone)}">${esc(c.phone)}</a>`).join("<br>") || "—"}</dd></dl></div>
    <div class="de-card"><h3>Progress by phase</h3>${phases.map(([p, pc]) => `<div class="de-row between small" style="padding:5px 0"><span>${p}</span><b>${pc}%</b></div><div class="de-progress"><i style="width:${pc}%"></i></div>`).join("")}
      <h3 class="mt24">Next payments</h3>${ms.filter((m) => m.status !== "paid").slice(0, 3).map((m) => `<div class="de-row between small" style="padding:5px 0"><span>${esc(m.label)} · ${fmtDate(m.due_date)}</span><b>${money(m.amount)}</b></div>`).join("") || `<p class="mut small">No pending milestones.</p>`}
      <h3 class="mt24">Latest note</h3><p class="small muted">${esc(notes.sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.content || "No notes yet.")}</p></div></div>
  <div class="de-card mt24"><div class="de-row between"><div><b>Status</b><div class="muted small">Planning → Live (event day) → Completed (triggers feedback flow WF-09) → Archived</div></div><div class="de-row">${["planning", "live", "completed", "cancelled", "archived"].map((s) => `<button class="de-btn sm ${ev.status === s ? "dark" : ""}" data-s="${s}">${s}</button>`).join("")}</div></div></div>`;
  $$("[data-s]", T).forEach((b) => (b.onclick = async () => { await api.setEventStatus(ev, b.dataset.s, user); toast(`Event is now ${b.dataset.s}`); reload(); }));
  $("[data-edit]", T).onclick = () => {
    const m = modal(`<h3 class="de-h3">Edit event</h3><form class="de-form mt16"><div class="de-grid g2">${[["title", "Title"], ["hosts", "Hosts"], ["date", "Date", "date"], ["start_time", "Start", "time"], ["venue", "Venue"], ["city", "City"], ["guest_count", "Guest count", "number"], ["budget", "Budget (₦)", "number"], ["theme", "Theme"]].map(([k, l, t]) => `<label class="de-field"><span>${l}</span><input name="${k}" type="${t || "text"}" value="${esc(ev[k] ?? "")}"></label>`).join("")}</div>
      <label class="de-field"><span>Emergency contacts (one per line: name, phone)</span><textarea name="em">${esc((ev.emergency_contacts || []).map((c) => `${c.name}, ${c.phone}`).join("\n"))}</textarea></label><label class="de-check"><input type="checkbox" name="ticketing_enabled" ${ev.ticketing_enabled ? "checked" : ""}> Ticketing enabled</label><button class="de-btn primary">Save</button></form>`, { width: 640 });
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target);
      await db.update("events", ev.id, { title: d.title, hosts: d.hosts, date: d.date, start_time: d.start_time, venue: d.venue, city: d.city, guest_count: Number(d.guest_count), budget: Number(d.budget), theme: d.theme, ticketing_enabled: !!d.ticketing_enabled,
        emergency_contacts: d.em.split("\n").map((l) => l.split(",").map((s) => s.trim())).filter((x) => x[0]).map(([name, phone]) => ({ name, phone: phone || "" })) });
      await api.addNote(ev, user, "Event details updated."); m.close(); reload(); };
  };
}

// ---------------------------------------------------------------- guests (F10)
async function guests(T, ev, { ws, user }) {
  const rows = await db.list("guests", { eq: { event_id: ev.id } });
  const wl = await db.list("waitlist", { eq: { event_id: ev.id }, order: ["position", "asc"] });
  let q = "", tier = "", status = "";
  const counts = (s) => rows.filter((g) => g.rsvp_status === s).length;
  T.innerHTML = `<div class="de-grid g4 mb16">${[["attending", "Attending"], ["pending", "Pending"], ["declined", "Declined"], ["checked", "Checked in"]].map(([k, l]) => `<div class="de-card de-stat"><span>${l}</span><b>${k === "checked" ? rows.filter((g) => g.checked_in).length : counts(k)}</b></div>`).join("")}</div>
    <div class="de-row mb16"><div class="de-search" style="flex:1;min-width:200px">${icon("search", 16)}<input id="gq" placeholder="Search guests"></div>
      <select id="gt" style="width:130px"><option value="">All tiers</option><option>General</option><option>VIP</option><option>VVIP</option></select>
      <select id="gs" style="width:150px"><option value="">All RSVPs</option><option value="attending">Attending</option><option value="pending">Pending</option><option value="declined">Declined</option><option value="cancelled">Cancelled</option></select>
      <button class="de-btn sm" data-add>${icon("user-plus", 14)} Add</button><label class="de-btn sm" style="cursor:pointer">${icon("upload", 14)} Import CSV<input type="file" accept=".csv" hidden data-csv></label>
      <button class="de-btn sm" data-invite>${icon("send", 14)} Send invites</button><a class="de-btn sm" href="#event/${ev.id}/invitations">${icon("mail", 14)} Invitation designs</a><button class="de-btn sm" data-export>${icon("download", 14)} Export</button></div>
    <div class="de-table-wrap"><table class="de-table" id="gtab"></table></div>
    <div class="de-grid g2 mt24"><div class="de-card"><h3>RSVP link</h3><p class="muted small">Guests confirm on your event website. Confirmed guests get a QR pass by WhatsApp (WF-01).</p><input readonly value="${api.rsvpLink(ev)}" onclick="this.select()"></div>
    <div class="de-card"><h3>Waitlist (${wl.filter((w) => w.status === "waiting").length})</h3><p class="muted small">When the event is full, new RSVPs join the waitlist. Cancelling a guest invites the next person automatically (WF-15).</p>${wl.map((w) => `<div class="de-row between small" style="padding:5px 0"><span>#${w.position} ${esc(w.full_name)}</span>${statusPill(w.status)}</div>`).join("") || `<p class="mut small">Empty.</p>`}</div></div>
    <div class="de-card mt24"><h3>Seating</h3><div class="de-grid g4" id="seats"></div></div>`;
  const draw = () => {
    const list = rows.filter((g) => (!q || g.full_name.toLowerCase().includes(q) || (g.email || "").includes(q) || (g.phone || "").includes(q)) && (!tier || g.tier === tier) && (!status || g.rsvp_status === status));
    $("#gtab").innerHTML = `<tr><th><input type="checkbox" id="gall"></th><th>Guest</th><th>Tier</th><th>RSVP</th><th>Table</th><th>Meal</th><th>Invite</th><th>Check-in</th><th></th></tr>` + list.map((g) => `<tr>
      <td><input type="checkbox" class="gsel" value="${g.id}"></td><td><b>${esc(g.full_name)}</b>${g.plus_ones ? ` <span class="mut">+${g.plus_ones}</span>` : ""}<div class="mut xs">${esc(g.email || "")} ${esc(g.phone || "")}</div></td>
      <td><select data-f="tier" data-id="${g.id}">${["General", "VIP", "VVIP"].map((t) => `<option ${g.tier === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
      <td>${statusPill(g.rsvp_status)}</td><td><input data-f="table_number" data-id="${g.id}" value="${esc(g.table_number || "")}" style="width:64px"></td><td class="small">${esc(g.meal_pref || "")}</td>
      <td>${statusPill(g.invite_status)}</td><td>${g.checked_in ? `<span class="de-pill green">${new Date(g.checked_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>` : "—"}</td>
      <td class="nowrap"><button class="de-link small" data-qr="${g.id}">QR</button>${g.rsvp_status !== "cancelled" ? ` · <button class="de-link small" data-cancel="${g.id}">Cancel</button>` : ""}</td></tr>`).join("");
    $("#gall").onchange = (e) => $$(".gsel").forEach((c) => (c.checked = e.target.checked));
    $$("[data-f]", T).forEach((i) => (i.onchange = async () => { await db.update("guests", i.dataset.id, { [i.dataset.f]: i.value }); Object.assign(rows.find((g) => g.id === i.dataset.id), { [i.dataset.f]: i.value }); seats(); }));
    $$("[data-qr]", T).forEach((b) => (b.onclick = () => { const g = rows.find((x) => x.id === b.dataset.qr); modal(`<div class="center"><h3 class="de-h3">${esc(g.full_name)}</h3><p class="muted small">${esc(g.tier)}${g.table_number ? " · Table " + esc(g.table_number) : ""}</p><div style="width:220px;margin:16px auto">${qrSvg(api.guestPass(g), 5)}</div><code>${api.guestPass(g)}</code>${g.phone ? `<div class="mt16"><a class="de-btn sm" target="_blank" href="https://wa.me/${g.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${g.full_name.split(" ")[0]}, here is your pass for ${ev.title}: ${location.origin}${location.pathname.replace(/[^/]*$/, "")}ticket.html?g=${g.id}`)}">Send on WhatsApp</a></div>` : ""}</div>`, { width: 360 }); }));
    $$("[data-cancel]", T).forEach((b) => (b.onclick = async () => { if (!confirm("Cancel this guest? The first waitlisted person will be invited.")) return; const p = await api.cancelGuest(rows.find((x) => x.id === b.dataset.cancel)); toast(p ? `${p.full_name} promoted from the waitlist` : "Guest cancelled"); reload(); }));
  };
  const seats = () => { const by = {}; rows.filter((g) => g.table_number && g.rsvp_status === "attending").forEach((g) => (by[g.table_number] ||= []).push(g));
    $("#seats").innerHTML = Object.keys(by).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((t) => `<div class="de-card flat"><b>Table ${esc(t)}</b> <span class="mut xs">${by[t].reduce((s, g) => s + 1 + (g.plus_ones || 0), 0)} seats</span><div class="small muted mt8">${by[t].map((g) => esc(g.full_name) + (g.tier !== "General" ? ` <span class="de-pill purple">${g.tier}</span>` : "")).join("<br>")}</div></div>`).join("") || `<p class="mut small">Type a table number in the guest list to seat guests.</p>`; };
  draw(); seats();
  $("#gq").oninput = (e) => { q = e.target.value.toLowerCase(); draw(); }; $("#gt").onchange = (e) => { tier = e.target.value; draw(); }; $("#gs").onchange = (e) => { status = e.target.value; draw(); };
  $("[data-add]", T).onclick = () => { const m = modal(`<h3 class="de-h3">Add guest</h3><form class="de-form mt16"><label class="de-field"><span>Full name</span><input name="full_name" required></label><div class="de-grid g2"><label class="de-field"><span>Email</span><input name="email" type="email"></label><label class="de-field"><span>WhatsApp</span><input name="phone"></label><label class="de-field"><span>Tier</span><select name="tier"><option>General</option><option>VIP</option><option>VVIP</option></select></label><label class="de-field"><span>Plus-ones</span><input name="plus_ones" type="number" value="0"></label><label class="de-field"><span>Table</span><input name="table_number"></label><label class="de-field"><span>Meal</span><input name="meal_pref"></label></div><button class="de-btn primary">Add guest</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); try { await api.addGuest(ev, formData(e.target)); m.close(); reload(); } catch (err) { toast(err.message, "err"); } }; };
  $("[data-csv]", T).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const r = await api.importGuests(ev, api.parseCSV(await f.text())); toast(`Imported ${r.added} guests${r.skipped ? `, skipped ${r.skipped} duplicates/blank` : ""}`); reload(); } catch (err) { toast(err.message, "err"); } };
  $("[data-invite]", T).onclick = async () => { const ids = $$(".gsel:checked").map((c) => c.value); const target = ids.length ? ids : rows.filter((g) => g.invite_status === "not_sent").map((g) => g.id); if (!target.length) return toast("Everyone has been invited", "info");
    if (!PLANS[ws.plan]?.whatsapp) toast("WhatsApp delivery needs Pro — invites logged for email instead", "info");
    await api.sendInvites(ev, target); toast(`Invites queued for ${target.length} guests (WhatsApp via n8n)`); reload(); };
  $("[data-export]", T).onclick = () => { const csv = "full_name,email,phone,tier,rsvp_status,table_number,meal_pref,plus_ones,checked_in,pass\n" + rows.map((g) => [g.full_name, g.email, g.phone, g.tier, g.rsvp_status, g.table_number, g.meal_pref, g.plus_ones, g.checked_in ? "yes" : "", api.guestPass(g)].map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `${ev.slug}-guests.csv`; a.click(); };
}

// ---------------------------------------------------------------- vendors (F05)
async function vendors(T, ev, { ws }) {
  const rows = await db.list("event_vendors", { eq: { event_id: ev.id } });
  const vend = Object.fromEntries((await Promise.all(rows.map((r) => db.get("vendors", r.vendor_id)))).filter(Boolean).map((x) => [x.id, x]));
  const bookings = Object.fromEntries((await db.list("bookings", { eq: { event_id: ev.id } })).map((b) => [b.id, b]));
  T.innerHTML = `<div class="de-row between mb16"><p class="muted small" style="margin:0">Contacted → Negotiating → Confirmed → Paid. Marketplace bookings move along automatically; escrow deposits show as paid.</p><div class="de-row"><button class="de-btn sm" data-add>${icon("plus", 14)} Assign from directory</button><a class="de-btn sm primary" href="marketplace.html?event=${ev.id}">${icon("search", 14)} Book from marketplace</a></div></div>
    <div class="de-kanban">${api.EV_STATUSES.map(([k, l]) => `<div class="de-kcol" data-st="${k}"><h4>${l}<span>${rows.filter((r) => r.status === k).length}</span></h4>${rows.filter((r) => r.status === k).map((r) => { const x = vend[r.vendor_id] || {}; const b = bookings[r.booking_id];
      return `<div class="de-kcard" draggable="true" data-id="${r.id}"><b>${esc(x.business_name || "Vendor")}</b><div class="mut xs">${esc(CATEGORIES.find((c) => c.id === x.category)?.label || x.category || "")}</div>
        <div class="de-row between mt8 small"><span>${money(r.agreed_amount)}</span><span class="mut">paid ${money(r.amount_paid)}</span></div>
        ${b ? `<div class="mt8">${statusPill(b.status)} ${b.escrow_status !== "none" ? `<span class="de-pill amber">escrow ${esc(b.escrow_status)}</span>` : ""}</div>${b.status === "accepted" ? `<button class="de-btn xs primary mt8" data-dep="${b.id}">Pay ${money(b.deposit_amount)} deposit</button>` : ""}${b.status === "deposit_paid" && daysUntil(ev.date) < 0 ? `<button class="de-btn xs ok mt8" data-rel="${b.id}">Confirm delivered → release</button>` : ""}` : ""}
        <div class="de-row mt8"><button class="de-link xs" data-ed="${r.id}">Notes & amount</button>${ev.status === "completed" ? `<button class="de-link xs" data-score="${r.id}">Score</button>` : ""}<button class="de-link xs" data-contract="${r.id}">Contract</button></div></div>`; }).join("")}</div>`).join("")}</div>`;
  $$(".de-kcard", T).forEach((c) => (c.ondragstart = (e) => e.dataTransfer.setData("id", c.dataset.id)));
  $$("[data-st]", T).forEach((col) => { col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); }; col.ondragleave = () => col.classList.remove("over");
    col.ondrop = async (e) => { e.preventDefault(); await api.setEventVendorStatus(rows.find((r) => r.id === e.dataTransfer.getData("id")), col.dataset.st); reload(); }; });
  $$("[data-dep]", T).forEach((b) => (b.onclick = async () => { try { await api.payDeposit(bookings[b.dataset.dep]); toast("Deposit held in escrow — vendor confirmed"); reload(); } catch (e) { toast(e.message, "err"); } }));
  $$("[data-rel]", T).forEach((b) => (b.onclick = async () => { await api.completeBooking(b.dataset.rel); toast("Escrow released to vendor"); reload(); }));
  $$("[data-contract]", T).forEach((b) => (b.onclick = () => generate("contract", ev.id, { event_vendor_id: b.dataset.contract })));
  $$("[data-ed]", T).forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.id === b.dataset.ed); const m = modal(`<h3 class="de-h3">${esc(vend[r.vendor_id]?.business_name)}</h3><form class="de-form mt16"><div class="de-grid g2"><label class="de-field"><span>Agreed amount</span><input name="agreed_amount" type="number" value="${r.agreed_amount}"></label><label class="de-field"><span>Amount paid</span><input name="amount_paid" type="number" value="${r.amount_paid}"></label></div><label class="de-field"><span>Negotiation notes</span><textarea name="notes">${esc(r.notes || "")}</textarea></label><label class="de-field"><span>Attachment</span><input type="file" name="file"></label>${(r.files || []).map((f) => `<a class="de-link small" target="_blank" href="${esc(f.url)}">${esc(f.name)}</a>`).join("<br>")}<button class="de-btn primary">Save</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const f = e.target.file.files[0]; const files = r.files || []; if (f) files.push({ name: f.name, url: await db.uploadFile(f) }); await db.update("event_vendors", r.id, { agreed_amount: Number(e.target.agreed_amount.value), amount_paid: Number(e.target.amount_paid.value), notes: e.target.notes.value, files }); m.close(); reload(); }; }));
  $$("[data-score]", T).forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.id === b.dataset.score); const s = r.score || {}; const m = modal(`<h3 class="de-h3">Score ${esc(vend[r.vendor_id]?.business_name)}</h3><form class="de-form mt16">${[["attendance", "Showed up as agreed"], ["timeliness", "On time"], ["delivery", "Quality of delivery"]].map(([k, l]) => `<label class="de-field"><span>${l} (1–5)</span><input name="${k}" type="number" min="1" max="5" value="${s[k] || 5}"></label>`).join("")}<label class="de-field"><span>Complaints received</span><input name="complaints" type="number" min="0" value="${s.complaints || 0}"></label><button class="de-btn primary">Save score</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const sc = await api.scoreVendor(r, formData(e.target)); m.close(); toast(`Performance score now ${sc}`); }; }));
  $("[data-add]", T).onclick = async () => {
    const list = [...(await db.list("vendors", { eq: { workspace_id: ws.id } })), ...(await db.list("vendors", { eq: { listed: true, status: "approved" } }))];
    const m = modal(`<h3 class="de-h3">Assign a vendor</h3><form class="de-form mt16"><label class="de-field"><span>Vendor</span><select name="vendor_id">${list.map((x) => `<option value="${x.id}">${esc(x.business_name)} — ${esc(x.category)}${x.listed ? "" : " (private)"}</option>`).join("")}</select></label><label class="de-field"><span>Agreed / quoted amount</span><input name="agreed_amount" type="number"></label><label class="de-field"><span>Notes</span><textarea name="notes"></textarea></label><button class="de-btn primary">Assign</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); await api.assignVendor(ev, list.find((x) => x.id === d.vendor_id), { agreed_amount: Number(d.agreed_amount || 0), notes: d.notes }); m.close(); reload(); };
  };
}

// ---------------------------------------------------------------- budget, invoices, milestones (F06, F07)
async function budget(T, ev, { ws }) {
  const [items, invs, ms] = await Promise.all([db.list("budget_items", { eq: { event_id: ev.id } }), db.list("invoices", { eq: { event_id: ev.id } }), db.list("payment_schedule", { eq: { event_id: ev.id } })]);
  const client = ev.client_id ? await db.get("clients", ev.client_id) : null;
  const sum = (k) => items.reduce((s, b) => s + (Number(b[k]) || 0), 0);
  const revenue = invs.reduce((s, i) => s + i.amount, 0);
  T.innerHTML = `<div class="de-grid g4 mb16"><div class="de-card de-stat"><span>Budget</span><b>${moneyShort(ev.budget)}</b></div><div class="de-card de-stat"><span>Estimated</span><b>${moneyShort(sum("estimated"))}</b></div><div class="de-card de-stat"><span>Committed</span><b>${moneyShort(sum("committed"))}</b><small class="mut">contracted / agreed</small></div><div class="de-card de-stat"><span>Actual spent</span><b>${moneyShort(sum("actual"))}</b><small class="${sum("actual") > ev.budget ? "" : "mut"}" style="${sum("actual") > ev.budget ? "color:var(--bad)" : ""}">${Math.round((sum("actual") / Math.max(1, ev.budget)) * 100)}% of budget</small></div></div>
  <div class="de-card pad0"><div class="de-row between" style="padding:16px 18px"><h3 style="margin:0">Budget lines</h3><button class="de-btn sm" data-addline>${icon("plus", 14)} Add line / expense</button></div>
    <div class="de-table-wrap" style="border:0;border-radius:0"><table class="de-table"><tr><th>Category</th><th>Description</th><th class="right">Estimated</th><th class="right">Committed</th><th class="right">Actual</th><th>Receipt</th></tr>${items.map((b) => `<tr><td>${esc(b.category)}</td><td>${esc(b.description)}</td>${["estimated", "committed", "actual"].map((k) => `<td class="right"><input type="number" data-b="${b.id}" data-k="${k}" value="${b[k] || 0}" style="width:120px;text-align:right"></td>`).join("")}<td>${b.receipt_url ? `<a class="de-link small" target="_blank" href="${esc(b.receipt_url)}">View</a>` : `<label class="de-link small" style="cursor:pointer">Upload<input type="file" hidden data-rc="${b.id}" accept="image/*,.pdf"></label>`}</td></tr>`).join("")}
    <tr><td colspan="2"><b>Total</b></td><td class="right"><b>${money(sum("estimated"))}</b></td><td class="right"><b>${money(sum("committed"))}</b></td><td class="right"><b>${money(sum("actual"))}</b></td><td></td></tr></table></div></div>
  <div class="de-grid g2 mt24"><div class="de-card"><div class="de-row between"><h3 style="margin:0">Client invoices</h3><button class="de-btn sm primary" data-inv>${icon("file-plus", 14)} New invoice</button></div>
    ${invs.map((i) => `<div style="padding:12px 0;border-bottom:1px solid var(--border)"><div class="de-row between"><b>${esc(i.number)} · ${money(i.amount)}</b>${statusPill(i.status)}</div><div class="mut xs">Issued ${fmtDate(i.issued_at)} · due ${fmtDate(i.due_date)}</div>
      <div class="de-row mt8"><button class="de-btn xs" data-pdf="${i.id}">${icon("file-down", 12)} PDF</button><a class="de-btn xs" target="_blank" href="pay.html?kind=invoice&id=${i.id}">${icon("link", 12)} Pay link</a>${client?.phone ? `<a class="de-btn xs" target="_blank" href="https://wa.me/${client.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${client.full_name.split(" ")[0]}, your invoice ${i.number} for ${ev.title}: ${location.origin}${location.pathname.replace(/[^/]*$/, "")}pay.html?kind=invoice&id=${i.id}`)}">${icon("message-circle", 12)} WhatsApp</a>` : ""}</div></div>`).join("") || `<p class="mut small mt16">No invoices yet.</p>`}</div>
    <div class="de-card"><h3>Payment milestones</h3><p class="muted xs">Clients get a WhatsApp reminder with a Flutterwave link 3 days before each due date (WF-14).</p>
    ${ms.map((m) => `<div class="de-row between" style="padding:10px 0;border-bottom:1px solid var(--border)"><div><b class="small">${esc(m.label)}</b><div class="mut xs">${money(m.amount)} · due ${fmtDate(m.due_date)}${m.reminder_sent ? " · reminder sent" : ""}</div></div><div class="de-row">${m.status === "paid" ? statusPill("paid") : `<button class="de-btn xs" data-link="${m.id}">Send link</button><button class="de-btn xs ok" data-mpaid="${m.id}">Mark paid</button>`}</div></div>`).join("") || `<p class="mut small">Add milestones when you create an invoice.</p>`}</div></div>
  <div class="de-card mt24"><h3>Profit & loss</h3><dl class="de-kv"><dt>Client revenue</dt><dd>${money(revenue)}</dd><dt>Vendor & event costs</dt><dd>${money(sum("actual"))} actual · ${money(sum("committed"))} committed</dd><dt>Projected margin</dt><dd><b>${money(revenue - Math.max(sum("committed"), sum("actual")))}</b></dd></dl></div>`;
  $$("[data-b]", T).forEach((i) => (i.onchange = async () => { await db.update("budget_items", i.dataset.b, { [i.dataset.k]: Number(i.value) }); reload(); }));
  $$("[data-rc]", T).forEach((i) => (i.onchange = async () => { const f = i.files[0]; if (f) { await db.update("budget_items", i.dataset.rc, { receipt_url: await db.uploadFile(f) }); toast("Receipt saved"); reload(); } }));
  $$("[data-pdf]", T).forEach((b) => (b.onclick = async () => openDoc(await invoiceHtml(invs.find((i) => i.id === b.dataset.pdf)))));
  $$("[data-mpaid]", T).forEach((b) => (b.onclick = async () => { await db.update("payment_schedule", b.dataset.mpaid, { status: "paid", paid_at: api.today(), method: "manual" }); const m = ms.find((x) => x.id === b.dataset.mpaid); const bal = await api.invoiceBalance(await db.get("invoices", m.invoice_id)); await db.update("invoices", m.invoice_id, { status: bal <= 0 ? "paid" : "partial" }); toast("Marked as paid"); reload(); }));
  $$("[data-link]", T).forEach((b) => (b.onclick = async () => { const m = ms.find((x) => x.id === b.dataset.link); const l = await api.sendPaymentLink(m, client); modal(`<h3 class="de-h3">Payment link for ${esc(m.label)}</h3><input class="mt16" readonly value="${esc(l.url)}" onclick="this.select()"><p class="muted small mt8">Queued for WhatsApp delivery to the client via n8n.</p>${client?.phone ? `<a class="de-btn sm mt16" target="_blank" href="https://wa.me/${client.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`${m.label} for ${ev.title}: ${money(m.amount)}. Pay securely: ${l.url}`)}">Open WhatsApp</a>` : ""}`); }));
  $("[data-addline]", T).onclick = () => { const m = modal(`<h3 class="de-h3">Budget line / expense</h3><form class="de-form mt16"><div class="de-grid g2"><label class="de-field"><span>Category</span><input name="category" list="cats" required><datalist id="cats">${["Venue", "Catering", "Decoration", "Photography", "Entertainment", "Attire", "AV", "Transport", "Power", "Security", "Stationery", "Contingency"].map((c) => `<option>${c}</option>`).join("")}</datalist></label><label class="de-field"><span>Description</span><input name="description" required></label><label class="de-field"><span>Estimated</span><input name="estimated" type="number" value="0"></label><label class="de-field"><span>Committed</span><input name="committed" type="number" value="0"></label><label class="de-field"><span>Actual</span><input name="actual" type="number" value="0"></label><label class="de-field"><span>Receipt</span><input name="receipt" type="file"></label></div><button class="de-btn primary">Save</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); const f = e.target.receipt.files[0]; await db.insert("budget_items", { event_id: ev.id, workspace_id: ev.workspace_id, category: d.category, description: d.description, estimated: Number(d.estimated), committed: Number(d.committed), actual: Number(d.actual), vendor_id: null, receipt_url: f ? await db.uploadFile(f) : "" }); m.close(); reload(); }; };
  $("[data-inv]", T).onclick = () => {
    const dm = api.defaultMilestones(1000000, ev.date);
    const m = modal(`<h3 class="de-h3">New invoice${client ? " for " + esc(client.full_name) : ""}</h3><form class="de-form mt16"><div id="lines"><div class="de-row mb8 ln"><input name="d" placeholder="Description" value="Event planning services" style="flex:2"><input name="q" type="number" value="1" style="width:70px"><input name="p" type="number" placeholder="Price" value="1000000" style="width:140px"></div></div><button type="button" class="de-btn xs" data-l>+ line</button>
      <div class="de-field mt16"><span>Payment milestones (F07)</span><div id="mss">${dm.map((x) => `<div class="de-row mb8 msr"><input name="ml" value="${x.label}" style="flex:1"><input name="mp" type="number" value="${x.label === "Booking fee" ? 20 : 40}" style="width:80px"><span class="small">%</span><input name="md" type="date" value="${x.due_date}" style="width:170px"></div>`).join("")}</div><small>${PLANS[ws.plan]?.milestones ? `Free plan: ${PLANS[ws.plan].milestones} milestone per invoice.` : "Percentages of the invoice total."}</small></div>
      <label class="de-field"><span>Notes</span><textarea name="notes">Thank you for your business.</textarea></label><button class="de-btn primary">Create & send invoice</button></form>`, { width: 640 });
    m.el.querySelector("[data-l]").onclick = () => $("#lines").insertAdjacentHTML("beforeend", `<div class="de-row mb8 ln"><input name="d" placeholder="Description" style="flex:2"><input name="q" type="number" value="1" style="width:70px"><input name="p" type="number" placeholder="Price" style="width:140px"></div>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault();
      const lines = $$(".ln", m.el).map((r) => ({ desc: r.querySelector("[name=d]").value, qty: Number(r.querySelector("[name=q]").value || 1), price: Number(r.querySelector("[name=p]").value || 0) })).filter((x) => x.desc && x.price);
      const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
      const mss = $$(".msr", m.el).map((r) => ({ label: r.querySelector("[name=ml]").value, amount: Math.round(total * Number(r.querySelector("[name=mp]").value || 0) / 100), due_date: r.querySelector("[name=md]").value })).filter((x) => x.amount > 0);
      await api.createInvoice(ws, { event_id: ev.id, client_id: ev.client_id, items: lines, milestones: mss, notes: e.target.notes.value }); m.close(); toast("Invoice created — payment link sent via WF-04"); reload(); };
  };
}

// ---------------------------------------------------------------- tasks (F08)
async function tasks(T, ev, { ws }) {
  const rows = await db.list("tasks", { eq: { event_id: ev.id }, order: ["due_date", "asc"] });
  const members = await db.list("workspace_members", { eq: { workspace_id: ws.id, status: "active" } });
  const name = (id) => members.find((m) => m.user_id === id)?.full_name || "—";
  let view = sessionStorage.getItem("taskview") || "board";
  T.innerHTML = `<div class="de-row between mb16"><div class="de-chips">${[["board", "Board"], ["list", "List"], ["timeline", "Timeline"]].map(([k, l]) => `<button class="de-chip ${view === k ? "on" : ""}" data-v="${k}">${l}</button>`).join("")}</div><div class="de-row"><button class="de-btn sm" data-ros>${icon("file-text", 14)} Run-of-show PDF</button><button class="de-btn sm primary" data-add>${icon("plus", 14)} Task</button></div></div><div id="tv"></div><p class="mut xs mt16">Assignees get WhatsApp + email reminders 48h and 2h before due (WF-03). Tasks with a dependency can't start until the earlier task is done.</p>`;
  const card = (t) => `<div class="de-kcard" draggable="true" data-id="${t.id}"><b>${esc(t.title)}</b><div class="de-row between xs mut"><span>${fmtDate(t.due_date, { day: "numeric", month: "short" })} · ${esc(name(t.assignee_id))}</span><span class="de-pill ${t.priority === "high" ? "red" : t.priority === "medium" ? "amber" : "gray"}">${t.priority}</span></div>${t.depends_on ? `<div class="xs mut mt8">↳ after “${esc(rows.find((x) => x.id === t.depends_on)?.title || "")}”</div>` : ""}<div class="xs mut">${esc(t.phase || "")}</div></div>`;
  const draw = () => {
    const tv = $("#tv");
    if (view === "board") {
      tv.innerHTML = `<div class="de-kanban">${[["todo", "To do"], ["in_progress", "In progress"], ["done", "Done"]].map(([k, l]) => `<div class="de-kcol" data-st="${k}"><h4>${l}<span>${rows.filter((t) => t.status === k).length}</span></h4>${rows.filter((t) => t.status === k).map(card).join("")}</div>`).join("")}</div>`;
      $$(".de-kcard", tv).forEach((c) => { c.ondragstart = (e) => e.dataTransfer.setData("id", c.dataset.id); c.onclick = () => edit(rows.find((t) => t.id === c.dataset.id)); });
      $$("[data-st]", tv).forEach((col) => { col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); }; col.ondragleave = () => col.classList.remove("over");
        col.ondrop = async (e) => { e.preventDefault(); try { await api.setTaskStatus(rows.find((t) => t.id === e.dataTransfer.getData("id")), col.dataset.st); reload(); } catch (err) { toast(err.message, "err"); col.classList.remove("over"); } }; });
    } else if (view === "list") {
      tv.innerHTML = `<div class="de-table-wrap"><table class="de-table"><tr><th></th><th>Task</th><th>Phase</th><th>Assignee</th><th>Due</th><th>Priority</th></tr>${rows.map((t) => `<tr class="click" data-id="${t.id}"><td><input type="checkbox" data-done="${t.id}" ${t.status === "done" ? "checked" : ""} onclick="event.stopPropagation()"></td><td><b>${esc(t.title)}</b></td><td>${esc(t.phase || "")}</td><td>${esc(name(t.assignee_id))}</td><td class="${daysUntil(t.due_date) < 0 && t.status !== "done" ? "" : ""}" style="${daysUntil(t.due_date) < 0 && t.status !== "done" ? "color:var(--bad)" : ""}">${fmtDate(t.due_date)}</td><td>${t.priority}</td></tr>`).join("")}</table></div>`;
      $$("[data-done]", tv).forEach((c) => (c.onchange = async () => { try { await api.setTaskStatus(rows.find((t) => t.id === c.dataset.done), c.checked ? "done" : "todo"); reload(); } catch (e) { toast(e.message, "err"); c.checked = false; } }));
      $$("tr[data-id]", tv).forEach((r) => (r.onclick = () => edit(rows.find((t) => t.id === r.dataset.id))));
    } else {
      const start = new Date(rows[0]?.due_date || ev.date), end = new Date(ev.date); const span = Math.max(1, (end - start) / 864e5 + 7);
      tv.innerHTML = `<div class="de-card">${api.PHASES.map((p) => { const ts = rows.filter((t) => t.phase === p); return ts.length ? `<div class="de-row" style="padding:8px 0;border-bottom:1px solid var(--border);align-items:flex-start"><b class="small" style="width:110px">${p}</b><div style="position:relative;flex:1;height:${ts.length * 26}px">${ts.map((t, i) => `<div title="${esc(t.title)}" style="position:absolute;top:${i * 26}px;left:${Math.max(0, ((new Date(t.due_date) - start) / 864e5 / span) * 100)}%;white-space:nowrap;font-size:12px"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${t.status === "done" ? "var(--ok)" : "var(--orange)"};vertical-align:middle"></span> ${esc(t.title)} <span class="mut">${fmtDate(t.due_date, { day: "numeric", month: "short" })}</span></div>`).join("")}</div></div>` : ""; }).join("")}<div class="de-row between xs mut mt8"><span>${fmtDate(start.toISOString().slice(0, 10))}</span><span>🎉 ${fmtDate(ev.date)}</span></div></div>`;
    }
  };
  $$("[data-v]", T).forEach((b) => (b.onclick = () => { view = b.dataset.v; sessionStorage.setItem("taskview", view); $$("[data-v]", T).forEach((x) => x.classList.toggle("on", x === b)); draw(); }));
  $("[data-ros]", T).onclick = () => generate("ros", ev.id);
  $("[data-add]", T).onclick = () => edit({});
  draw();
  function edit(t) {
    const m = modal(`<h3 class="de-h3">${t.id ? "Edit task" : "New task"}</h3><form class="de-form mt16"><label class="de-field"><span>Title</span><input name="title" required value="${esc(t.title || "")}"></label><div class="de-grid g2">
      <label class="de-field"><span>Assignee</span><select name="assignee_id">${members.map((m) => `<option value="${m.user_id}" ${t.assignee_id === m.user_id ? "selected" : ""}>${esc(m.full_name)}</option>`).join("")}</select></label><label class="de-field"><span>Due date</span><input name="due_date" type="date" required value="${t.due_date || ""}"></label>
      <label class="de-field"><span>Priority</span><select name="priority">${["low", "medium", "high"].map((p) => `<option ${t.priority === p ? "selected" : ""}>${p}</option>`).join("")}</select></label><label class="de-field"><span>Phase</span><select name="phase">${api.PHASES.map((p) => `<option ${t.phase === p ? "selected" : ""}>${p}</option>`).join("")}</select></label></div>
      <label class="de-field"><span>Depends on</span><select name="depends_on"><option value="">— none —</option>${rows.filter((x) => x.id !== t.id).map((x) => `<option value="${x.id}" ${t.depends_on === x.id ? "selected" : ""}>${esc(x.title)}</option>`).join("")}</select></label>
      <div class="de-row between">${t.id ? `<button type="button" class="de-btn sm danger" data-del>Delete</button>` : "<span></span>"}<button class="de-btn primary">Save</button></div></form>`);
    const f = m.el.querySelector("form");
    f.onsubmit = async (e) => { e.preventDefault(); const d = formData(f); d.depends_on = d.depends_on || null; t.id ? await db.update("tasks", t.id, d) : await db.insert("tasks", { ...d, event_id: ev.id, workspace_id: ev.workspace_id, status: "todo" }); m.close(); reload(); };
    const del = m.el.querySelector("[data-del]"); if (del) del.onclick = async () => { await db.remove("tasks", t.id); m.close(); reload(); };
  }
}

// ---------------------------------------------------------------- logistics (F11)
async function logistics(T, ev, { user }) {
  const rows = await db.list("logistics", { eq: { event_id: ev.id } });
  const cats = ["Decor", "AV Equipment", "Catering Supplies", "Transport", "Power", "Security"];
  const ST = [["not_started", "Not started"], ["in_progress", "In progress"], ["confirmed", "Confirmed"], ["delivered", "Delivered"], ["issue", "Issue"]];
  T.innerHTML = `<div class="de-row between mb16"><p class="muted small" style="margin:0">Flag critical items — they alert the team lead on WhatsApp until delivered.</p><div class="de-row">${ev.signed_off_at ? `<span class="de-pill green">Signed off by ${esc(ev.signed_off_by)} · ${fmtDate(ev.signed_off_at.slice(0, 10))}</span>` : `<button class="de-btn sm ok" data-sign>${icon("badge-check", 14)} Team-lead sign-off</button>`}<button class="de-btn sm primary" data-add>${icon("plus", 14)} Item</button></div></div>
    ${cats.map((c) => { const items = rows.filter((r) => r.category === c); return items.length ? `<div class="de-card pad0 mb16"><div style="padding:12px 16px;font-weight:600">${c}</div><table class="de-table">${items.map((r) => `<tr><td style="width:40%"><b>${esc(r.item)}</b> <span class="mut small">× ${r.quantity}</span>${r.notes ? `<div class="mut xs">${esc(r.notes)}</div>` : ""}</td><td><select data-st="${r.id}">${ST.map(([k, l]) => `<option value="${k}" ${r.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></td><td><label class="de-check small"><input type="checkbox" data-crit="${r.id}" ${r.is_critical ? "checked" : ""}> Critical</label></td><td>${r.status === "issue" ? statusPill("issue") : r.is_critical && r.status !== "delivered" ? `<span class="de-pill red">⚠ escalated</span>` : ""}</td></tr>`).join("")}</table></div>` : ""; }).join("") || empty("No checklist items.")}`;
  $$("[data-st]", T).forEach((s) => (s.onchange = async () => { await api.setLogistics(rows.find((r) => r.id === s.dataset.st), { status: s.value }, ev); reload(); }));
  $$("[data-crit]", T).forEach((c) => (c.onchange = async () => { await api.setLogistics(rows.find((r) => r.id === c.dataset.crit), { is_critical: c.checked }, ev); if (c.checked) toast("Team lead alerted on WhatsApp"); reload(); }));
  $("[data-sign]", T)?.addEventListener("click", async () => { const open = rows.filter((r) => !["confirmed", "delivered"].includes(r.status)); if (open.length && !confirm(`${open.length} item(s) are not confirmed yet. Sign off anyway?`)) return; await db.update("events", ev.id, { signed_off_at: new Date().toISOString(), signed_off_by: user.full_name }); await api.addNote(ev, user, "Logistics checklist signed off."); reload(); });
  $("[data-add]", T).onclick = () => { const m = modal(`<h3 class="de-h3">Checklist item</h3><form class="de-form mt16"><div class="de-grid g2"><label class="de-field"><span>Category</span><select name="category">${cats.map((c) => `<option>${c}</option>`).join("")}</select></label><label class="de-field"><span>Quantity</span><input name="quantity" type="number" value="1"></label></div><label class="de-field"><span>Item</span><input name="item" required></label><label class="de-field"><span>Notes</span><input name="notes"></label><label class="de-check"><input type="checkbox" name="is_critical"> Critical</label><button class="de-btn primary">Add</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); await db.insert("logistics", { ...d, quantity: Number(d.quantity), is_critical: !!d.is_critical, status: "not_started", event_id: ev.id, workspace_id: ev.workspace_id, assignee_id: user.id }); m.close(); reload(); }; };
}

// ---------------------------------------------------------------- notes (F09)
async function notes(T, ev, { user }) {
  const rows = (await db.list("event_notes", { eq: { event_id: ev.id } })).sort((a, b) => b.created_at.localeCompare(a.created_at));
  T.innerHTML = `<div class="de-card" style="max-width:760px"><form class="de-row" data-n><input name="content" required placeholder="Log an update: venue changed, vendor replaced, client request…" style="flex:1"><button class="de-btn primary">Post</button></form>
    <div class="de-feed mt16">${rows.map((n) => `<div class="de-row top">${avatar(n.author_name, 32)}<div style="flex:1"><b class="small">${esc(n.author_name)}</b> <span class="mut xs">${new Date(n.created_at).toLocaleString()}</span><div class="small mt8">${esc(n.content)}</div></div></div>`).join("") || `<p class="mut small">No notes yet.</p>`}</div></div>`;
  $("[data-n]", T).onsubmit = async (e) => { e.preventDefault(); await api.addNote(ev, user, e.target.content.value); reload(); };
}

// ---------------------------------------------------------------- documents (F16)
async function docs(T, ev, { ws }) {
  const rows = await db.list("documents", { eq: { event_id: ev.id } });
  T.innerHTML = `<div class="de-grid g3">${DOC_TYPES.map(([k, l, d]) => `<div class="de-card hover" data-g="${k}"><b>${l}</b><p class="muted small mt8">${d}</p></div>`).join("")}</div>
    <h3 class="mt32 mb16">Generated & uploaded</h3><div class="de-table-wrap"><table class="de-table"><tr><th>Title</th><th>Type</th><th>Date</th></tr>${rows.map((d) => `<tr><td>${d.file_url ? `<a class="de-link" target="_blank" href="${esc(d.file_url)}">${esc(d.title)}</a>` : esc(d.title)}</td><td>${esc(d.type)}</td><td>${fmtDate((d.generated_at || d.created_at || "").slice(0, 10))}</td></tr>`).join("") || `<tr><td colspan="3" class="mut">None yet.</td></tr>`}</table></div>`;
  $$("[data-g]", T).forEach((c) => (c.onclick = async () => { try { await api.assertLimit(ws, "docs"); await generate(c.dataset.g, ev.id); reload(); } catch (e) { toast(e.message, "err"); } }));
}

// ---------------------------------------------------------------- website (F22)
async function website(T, ev) {
  const site = await api.siteForEvent(ev.id);
  const tpl = getTemplate(site.template_id);
  const rs = await db.list("rsvps", { eq: { event_id: ev.id } });
  T.innerHTML = `<div class="de-grid" style="grid-template-columns:1.2fr 1fr"><div class="de-card pad0"><div style="height:260px;background:url('${esc(ev.cover_url || tpl.cover)}') center/cover,${tpl.theme.primary}"></div><div style="padding:18px"><div class="de-row between"><div><b>${tpl.name}</b><div class="muted small">${site.subdomain}.${CONFIG.ROOT_DOMAIN}</div></div>${statusPill(site.published ? "published" : "draft")}</div>
      <div class="de-row mt16"><a class="de-btn primary" href="builder.html?e=${ev.id}">${icon("paintbrush", 16)} Open builder</a><a class="de-btn" target="_blank" href="site.html?s=${site.subdomain}">${icon("eye", 16)} View site</a><button class="de-btn" data-pub>${site.published ? "Unpublish" : "Publish"}</button><a class="de-btn ghost" href="templates.html?e=${ev.id}">Change template</a></div></div></div>
    <div class="de-card"><h3>Share</h3><input readonly value="https://${site.subdomain}.${CONFIG.ROOT_DOMAIN}" onclick="this.select()"><div style="width:160px;margin:16px 0">${qrSvg(`https://${site.subdomain}.${CONFIG.ROOT_DOMAIN}`, 4)}</div>
      <h3 class="mt16">Website RSVPs</h3><p class="muted small">${rs.length} responses through the website · ${rs.filter((r) => r.attending).length} attending</p></div></div>`;
  $("[data-pub]", T).onclick = async () => { await api.publishSite(site, !site.published); toast(site.published ? "Unpublished" : "Published"); reload(); };
}

// ---------------------------------------------------------------- invitations (10 designs)
async function invitations(T, ev) {
  const rows = (await db.list("guests", { eq: { event_id: ev.id } })).filter((g) => g.rsvp_status !== "declined" && g.rsvp_status !== "cancelled");
  let design = ev.invite_design || "gilded", guestId = "";
  T.innerHTML = `<div class="de-grid" style="grid-template-columns:320px 1fr"><div class="de-col"><div class="de-card"><h3>Design</h3><div class="de-grid g2">${INVITES.map((d) => `<button class="de-card flat" data-d="${d.id}" style="padding:10px;cursor:pointer;text-align:left;${d.id === design ? "outline:2px solid var(--orange)" : ""}"><div style="height:36px;border-radius:8px;background:${d.bg};border:3px solid ${d.ac}"></div><div class="xs b mt8">${d.name}</div></button>`).join("")}</div></div>
    <div class="de-card"><h3>Personalise for</h3><select id="ig"><option value="">Generic (scan to RSVP)</option>${rows.map((g) => `<option value="${g.id}">${esc(g.full_name)}</option>`).join("")}</select>
      <div class="de-row mt16"><button class="de-btn sm" data-print>${icon("printer", 14)} Print / PDF</button><button class="de-btn sm" data-all>${icon("layers", 14)} Print all guests</button><button class="de-btn sm primary" data-wa>${icon("message-circle", 14)} WhatsApp</button></div></div></div>
    <div class="de-card" style="display:flex;justify-content:center;align-items:center;background:var(--bg-soft)"><div id="ipv"></div></div></div>`;
  const draw = () => { $("#ipv").innerHTML = inviteCard(design, ev, rows.find((g) => g.id === guestId), api.rsvpLink(ev)); };
  $$("[data-d]", T).forEach((b) => (b.onclick = async () => { design = b.dataset.d; await db.update("events", ev.id, { invite_design: design }); $$("[data-d]", T).forEach((x) => (x.style.outline = x === b ? "2px solid var(--orange)" : "")); draw(); }));
  $("#ig").onchange = (e) => { guestId = e.target.value; draw(); };
  const printCards = (html) => { const w = window.open("", "_blank"); w.document.write(`<html><head><title>Invitations</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${INVITES.find((d) => d.id === design).hf.replace(/ /g, "+")}&display=swap"><style>body{margin:0;display:flex;flex-wrap:wrap;gap:20px;padding:20px;font-family:Inter,Arial}.inv-card{page-break-inside:avoid}svg{width:100%;height:100%}</style></head><body>${html}<script>setTimeout(()=>print(),600)<\/script></body></html>`); w.document.close(); };
  $("[data-print]", T).onclick = () => printCards($("#ipv").innerHTML);
  $("[data-all]", T).onclick = () => printCards(rows.map((g) => inviteCard(design, ev, g, api.rsvpLink(ev))).join(""));
  $("[data-wa]", T).onclick = () => { const g = rows.find((x) => x.id === guestId); const text = `${g ? `Hi ${g.full_name.split(" ")[0]}! ` : ""}You're invited to ${ev.title} on ${fmtDate(ev.date)} at ${ev.venue}. RSVP here: ${api.rsvpLink(ev)}`; open(`https://wa.me/${g?.phone ? g.phone.replace(/\D/g, "") : ""}?text=${encodeURIComponent(text)}`, "_blank"); };
  draw();
}

// ---------------------------------------------------------------- tickets
async function tickets(T, ev) {
  const types = await db.list("ticket_types", { eq: { event_id: ev.id } });
  const tix = await db.list("tickets", { eq: { event_id: ev.id } });
  const orders = await db.list("orders", { eq: { event_id: ev.id } });
  if (!ev.ticketing_enabled) { T.innerHTML = empty("Ticketing is off for this event.", `<button class="de-btn primary sm" data-on>Turn on ticketing</button>`); $("[data-on]", T).onclick = async () => { await db.update("events", ev.id, { ticketing_enabled: true }); reload(); }; return; }
  T.innerHTML = `<div class="de-grid g4 mb16"><div class="de-card de-stat"><span>Sold</span><b>${types.reduce((s, t) => s + t.sold, 0)}</b></div><div class="de-card de-stat"><span>Revenue</span><b>${moneyShort(orders.filter((o) => o.status === "paid").reduce((s, o) => s + o.total, 0))}</b></div><div class="de-card de-stat"><span>Checked in</span><b>${tix.filter((t) => t.status === "checked_in").length}</b></div><div class="de-card de-stat"><span>Sales page</span><a class="de-link small" target="_blank" href="tickets.html?e=${ev.slug}">tickets.html?e=${ev.slug}</a></div></div>
    <div class="de-card pad0"><div class="de-row between" style="padding:14px 16px"><h3 style="margin:0">Ticket types</h3><button class="de-btn sm primary" data-add>${icon("plus", 14)} Ticket type</button></div><table class="de-table"><tr><th>Name</th><th>Price</th><th>Sold / capacity</th><th></th></tr>${types.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${t.price ? money(t.price) : "Free"}</td><td>${t.sold} / ${t.quantity}<div class="de-progress mt8" style="width:160px"><i style="width:${(t.sold / t.quantity) * 100}%"></i></div></td><td><button class="de-link small" data-del="${t.id}">Remove</button></td></tr>`).join("")}</table></div>
    <h3 class="mt32 mb16">Orders</h3><div class="de-table-wrap"><table class="de-table"><tr><th>Buyer</th><th>Total</th><th>Status</th><th>Ref</th><th>Date</th></tr>${orders.map((o) => `<tr><td>${esc(o.buyer_name)}<div class="mut xs">${esc(o.buyer_email)}</div></td><td>${money(o.total)}</td><td>${statusPill(o.status)}</td><td class="small">${esc(o.payment_ref || "")}</td><td class="small">${fmtDate((o.created_at || "").slice(0, 10))}</td></tr>`).join("") || `<tr><td colspan="5" class="mut">No orders yet.</td></tr>`}</table></div>`;
  $$("[data-del]", T).forEach((b) => (b.onclick = async () => { await db.remove("ticket_types", b.dataset.del); reload(); }));
  $("[data-add]", T).onclick = () => { const m = modal(`<h3 class="de-h3">Ticket type</h3><form class="de-form mt16"><label class="de-field"><span>Name</span><input name="name" required placeholder="VIP"></label><div class="de-grid g2"><label class="de-field"><span>Price (₦, 0 = free)</span><input name="price" type="number" value="0"></label><label class="de-field"><span>Quantity</span><input name="quantity" type="number" value="100"></label></div><button class="de-btn primary">Add</button></form>`);
    m.el.querySelector("form").onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); await db.insert("ticket_types", { event_id: ev.id, name: d.name, price: Number(d.price), quantity: Number(d.quantity), sold: 0 }); m.close(); reload(); }; };
}

// ---------------------------------------------------------------- post-event (F13)
async function close(T, ev, { user }) {
  const [fb, inc, invs] = await Promise.all([db.list("feedback", { eq: { event_id: ev.id } }), db.list("incidents", { eq: { event_id: ev.id } }), db.list("invoices", { eq: { event_id: ev.id } })]);
  const bal = (await Promise.all(invs.map((i) => api.invoiceBalance(i)))).reduce((s, x) => s + x, 0);
  const fbUrl = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}feedback.html?e=${ev.id}`;
  T.innerHTML = `<div class="de-grid g3"><div class="de-card"><h3>1. Close the event</h3><p class="muted small">Marking it completed sends feedback requests to checked-in guests and the client 2 hours later (WF-09).</p>${ev.status === "completed" ? statusPill("completed") : `<button class="de-btn primary sm" data-complete>Mark completed</button>`}</div>
    <div class="de-card"><h3>2. Final invoice</h3><p class="muted small">Outstanding: <b>${money(bal)}</b></p><a class="de-btn sm" href="#event/${ev.id}/budget">Reconcile payments</a></div>
    <div class="de-card"><h3>3. Deliver media</h3><form data-media class="de-col"><input name="media_url" placeholder="Google Drive / WeTransfer link" value="${esc(ev.media_url || "")}"><button class="de-btn sm">Share with client</button></form><p class="mut xs mt8">Appears in the client portal.</p></div></div>
    <div class="de-grid g2 mt24"><div class="de-card"><div class="de-row between"><h3 style="margin:0">Feedback (${fb.length})</h3><a class="de-link small" target="_blank" href="${fbUrl}">Form link</a></div>${fb.map((f) => `<div style="padding:10px 0;border-bottom:1px solid var(--border)"><b>${"★".repeat(f.rating)}<span class="mut">${"★".repeat(5 - f.rating)}</span></b> <span class="small">${esc(f.comment)}</span><div class="mut xs">${esc(f.respondent_name)} · ${esc(f.respondent_type)} ${f.testimonial ? `<span class="de-pill green">on public profile</span>` : f.respondent_type === "client" ? `<button class="de-link xs" data-pub="${f.id}">Publish as testimonial</button>` : ""}</div></div>`).join("") || `<p class="mut small mt16">No feedback yet.</p>`}</div>
    <div class="de-card"><h3>Incident log</h3>${inc.map((i) => `<div style="padding:8px 0;border-bottom:1px solid var(--border)"><span class="de-pill ${i.severity === "critical" || i.severity === "high" ? "red" : "amber"}">${esc(i.severity)}</span> <span class="small">${esc(i.description)}</span><div class="mut xs">${new Date(i.created_at).toLocaleString()} · ${esc(i.reported_by)}</div></div>`).join("") || `<p class="mut small">No incidents logged.</p>`}</div></div>
    <div class="de-row mt24"><button class="de-btn" data-report>${icon("file-bar-chart", 16)} Final event report</button><button class="de-btn" data-attn>${icon("download", 16)} Attendance export</button>${ev.status === "completed" ? `<button class="de-btn" data-archive>${icon("archive", 16)} Archive event</button>` : ""}</div>`;
  $("[data-complete]", T)?.addEventListener("click", async () => { await api.setEventStatus(ev, "completed", user); toast("Completed — feedback flow scheduled"); reload(); });
  $("[data-archive]", T)?.addEventListener("click", async () => { await api.setEventStatus(ev, "archived", user); toast("Archived — all data preserved"); reload(); });
  $("[data-media]", T).onsubmit = async (e) => { e.preventDefault(); await db.update("events", ev.id, { media_url: e.target.media_url.value }); await api.addNote(ev, user, "Media shared with client."); toast("Shared in client portal"); };
  $$("[data-pub]", T).forEach((b) => (b.onclick = async () => { await db.update("feedback", b.dataset.pub, { testimonial: true }); reload(); }));
  $("[data-report]", T).onclick = () => generate("report", ev.id);
  $("[data-attn]", T).onclick = async () => { const g = await db.list("guests", { eq: { event_id: ev.id } }); const t = await db.list("tickets", { eq: { event_id: ev.id } }); const csv = "name,type,tier_or_ticket,checked_in_at\n" + [...g.map((x) => [x.full_name, "guest", x.tier, x.checked_in_at || ""]), ...t.map((x) => [x.holder_name, "ticket", x.seat, x.checked_in_at || ""])].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `${ev.slug}-attendance.csv`; a.click(); };
}
