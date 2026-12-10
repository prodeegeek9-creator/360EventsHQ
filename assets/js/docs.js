// F16 Document generator + invoice PDFs. Documents render as branded printable HTML
// (browser "Save as PDF"); in production WF-10 can also store a server-rendered PDF.
import { db } from "./db.js";
import { esc, money, fmtDate, qrSvg } from "./ui.js";
import { contextFor } from "./ai.js";
import { invoiceBalance } from "./api.js";
import { CONFIG } from "./config.js";

export const DOC_TYPES = [
  ["brief", "Event brief", "Client, date, venue, headcount and budget summary"],
  ["contract", "Vendor contract", "Auto-filled agreement for a confirmed vendor"],
  ["ros", "Run-of-show", "Chronological event-day programme"],
  ["guestlist", "Guest list with QR", "Printable check-in list with each guest's QR pass"],
  ["report", "Final event report", "Attendance, spend vs budget, incidents and feedback"],
  ["seating", "Seating chart", "Guests grouped by table, with meal preferences"],
  ["vendor_sheet", "Vendor contact & arrival sheet", "Every confirmed vendor with contact, amount and payment status"],
  ["budget", "Budget report", "Estimated vs committed vs actual by category"],
  ["checklist", "Planning checklist", "All tasks by phase with due dates and status"],
  ["logistics", "Logistics & equipment list", "Items, quantities, status and critical flags"],
];

const shell = (ws, title, body) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:0;padding:40px;font-size:13.5px;line-height:1.55}h1{font-family:Poppins,Arial;font-size:26px;margin:0 0 4px}h2{font-size:15px;margin:26px 0 8px;text-transform:uppercase;letter-spacing:.06em;color:#FF6B00}
table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border-bottom:1px solid #e5e7eb;padding:8px 6px;text-align:left;vertical-align:top}th{font-size:11px;text-transform:uppercase;color:#64748b}.r{text-align:right}
.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #FF6B00;padding-bottom:16px;margin-bottom:20px}.muted{color:#64748b}.qr svg{width:64px;height:64px}.tot td{font-weight:700;font-size:15px;border:0}
.bar{position:fixed;top:0;left:0;right:0;background:#0f172a;color:#fff;padding:10px 16px;display:flex;gap:10px;justify-content:flex-end}.bar button{background:#FF6B00;color:#fff;border:0;padding:8px 14px;border-radius:8px;font-weight:600;cursor:pointer}@media print{.bar{display:none}body{padding:10px}}</style></head>
<body><div class="bar"><button onclick="print()">Download / Print PDF</button></div><div style="height:30px"></div>
<div class="head"><div><h1>${esc(title)}</h1><div class="muted">${esc(ws?.name || CONFIG.BRAND)} · generated ${fmtDate(new Date().toISOString().slice(0, 10))}</div></div><div style="text-align:right;font-weight:700;color:#FF6B00">${esc(ws?.name || "")}<div class="muted" style="font-weight:400">${esc(ws?.email || "")}<br>${esc(ws?.phone || "")}</div></div></div>${body}
<p class="muted" style="margin-top:40px;font-size:11px">Prepared with ${CONFIG.BRAND}</p></body></html>`;

export function openDoc(html) {
  const w = window.open("", "_blank");
  if (!w) { alert("Allow pop-ups to view documents."); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

export async function generate(type, eventId, opts = {}) {
  const ctx = await contextFor(eventId);
  const e = ctx.event; const ws = await db.get("workspaces", e.workspace_id);
  let title, body;
  if (type === "brief") {
    title = `Event brief — ${e.title}`;
    const est = ctx.budget.reduce((s, b) => s + (b.estimated || 0), 0);
    body = `<table><tr><th>Client</th><td>${esc(ctx.client?.full_name || "—")}</td><th>Date</th><td>${fmtDate(e.date)} ${esc(e.start_time || "")}</td></tr><tr><th>Venue</th><td>${esc(e.venue)}, ${esc(e.city)}</td><th>Guests</th><td>${e.guest_count} expected · ${ctx.guests.attending} confirmed</td></tr><tr><th>Type</th><td>${esc(e.type)}</td><th>Theme</th><td>${esc(e.theme || "—")}</td></tr><tr><th>Budget</th><td>${money(e.budget)}</td><th>Planned spend</th><td>${money(est)}</td></tr></table>
      <h2>Vendors</h2><table><tr><th>Vendor</th><th>Status</th><th class="r">Agreed</th><th class="r">Paid</th></tr>${ctx.vendors.map((v) => `<tr><td>${esc(v.name)}</td><td>${esc(v.status)}</td><td class="r">${money(v.agreed_amount)}</td><td class="r">${money(v.amount_paid)}</td></tr>`).join("")}</table>
      <h2>Open tasks</h2><table>${ctx.tasks.filter((t) => t.status !== "done").map((t) => `<tr><td>${esc(t.title)}</td><td>${fmtDate(t.due_date)}</td><td>${esc(t.priority)}</td></tr>`).join("")}</table>`;
  } else if (type === "contract") {
    const evv = ctx.vendors.find((v) => v.id === opts.event_vendor_id) || ctx.vendors[0];
    const vendor = evv ? await db.get("vendors", evv.vendor_id) : null;
    title = `Vendor agreement — ${vendor?.business_name || "Vendor"}`;
    body = `<p>This agreement is made between <b>${esc(ws.name)}</b> ("Planner") and <b>${esc(vendor?.business_name || "")}</b> ("Vendor") for <b>${esc(e.title)}</b> on <b>${fmtDate(e.date)}</b> at <b>${esc(e.venue)}, ${esc(e.city)}</b>.</p>
      <h2>Services</h2><p>${esc(evv?.notes || "As agreed in the booking.")}</p>
      <h2>Fees & payment</h2><p>Total fee: <b>${money(evv?.agreed_amount)}</b>. A ${CONFIG.BOOKING_DEPOSIT_PERCENT}% deposit is held in ${CONFIG.BRAND} escrow and released to the Vendor within 48 hours after the event unless a dispute is raised. The balance is due 7 days before the event.</p>
      <h2>Obligations</h2><ol><li>Vendor arrives at least 3 hours before guest arrival unless agreed otherwise.</li><li>Vendor supplies all listed equipment in working order, including backup power where applicable.</li><li>Changes to scope must be agreed in writing (in-app messages count).</li></ol>
      <h2>Cancellation</h2><p>Cancellation by the Planner more than 30 days before the event refunds the deposit less 10%. Within 30 days the deposit is non-refundable. Cancellation by the Vendor refunds all payments in full.</p>
      <table style="margin-top:50px"><tr><td>Planner signature: ____________________<br>${esc(ws.name)}</td><td>Vendor signature: ____________________<br>${esc(vendor?.business_name || "")}</td></tr></table>`;
  } else if (type === "ros") {
    title = `Run of show — ${e.title}`;
    const { runAction } = await import("./ai.js");
    body = `<pre style="font-family:ui-monospace,Menlo,monospace;font-size:12.5px;white-space:pre-wrap">${esc(await runAction("run_sheet", e.id))}</pre>`;
  } else if (type === "guestlist") {
    title = `Guest list — ${e.title}`;
    const guests = (await db.list("guests", { eq: { event_id: e.id } })).filter((g) => g.rsvp_status === "attending").sort((a, b) => a.full_name.localeCompare(b.full_name));
    body = `<p class="muted">${guests.length} confirmed guests · scan the QR at the door or tick manually.</p><table><tr><th>✓</th><th>Name</th><th>Tier</th><th>Table</th><th>Meal</th><th>Pass</th></tr>${guests.map((g) => `<tr><td>☐</td><td><b>${esc(g.full_name)}</b>${g.plus_ones ? ` +${g.plus_ones}` : ""}<div class="muted">${esc(g.phone || "")}</div></td><td>${esc(g.tier)}</td><td>${esc(g.table_number || "")}</td><td>${esc(g.meal_pref || "")}</td><td class="qr">${qrSvg("G-" + g.id, 2)}</td></tr>`).join("")}</table>`;
  } else if (type === "report") {
    title = `Final event report — ${e.title}`;
    const guests = await db.list("guests", { eq: { event_id: e.id } });
    const came = guests.filter((g) => g.checked_in).length, conf = guests.filter((g) => g.rsvp_status === "attending").length;
    const est = ctx.budget.reduce((s, b) => s + (b.estimated || 0), 0), act = ctx.budget.reduce((s, b) => s + (b.actual || 0), 0);
    const inc = await db.list("incidents", { eq: { event_id: e.id } }); const fb = await db.list("feedback", { eq: { event_id: e.id } });
    body = `<table><tr><th>Confirmed</th><td>${conf}</td><th>Checked in</th><td>${came} (${conf ? Math.round((came / conf) * 100) : 0}%)</td></tr><tr><th>Budget (est.)</th><td>${money(est)}</td><th>Actual spend</th><td>${money(act)} (${est ? Math.round((act / est) * 100) : 0}%)</td></tr><tr><th>Avg feedback</th><td>${fb.length ? (fb.reduce((s, f) => s + f.rating, 0) / fb.length).toFixed(1) + " / 5" : "—"}</td><th>Incidents</th><td>${inc.length}</td></tr></table>
      <h2>Spend by category</h2><table><tr><th>Category</th><th class="r">Estimated</th><th class="r">Committed</th><th class="r">Actual</th></tr>${ctx.budget.map((b) => `<tr><td>${esc(b.category)} — ${esc(b.description)}</td><td class="r">${money(b.estimated)}</td><td class="r">${money(b.committed)}</td><td class="r">${money(b.actual)}</td></tr>`).join("")}</table>
      <h2>Incident log</h2><table>${inc.map((i) => `<tr><td>${new Date(i.created_at).toLocaleString()}</td><td>${esc(i.severity)}</td><td>${esc(i.description)}</td><td>${esc(i.reported_by)}</td></tr>`).join("") || "<tr><td>No incidents logged.</td></tr>"}</table>
      <h2>Feedback</h2>${fb.map((f) => `<p><b>${"★".repeat(f.rating)}</b> ${esc(f.comment)} <span class="muted">— ${esc(f.respondent_name)} (${esc(f.respondent_type)})</span></p>`).join("") || "<p class='muted'>No feedback yet.</p>"}`;
  } else if (type === "seating") {
    title = `Seating chart — ${e.title}`;
    const guests = (await db.list("guests", { eq: { event_id: e.id } })).filter((g) => g.rsvp_status === "attending");
    const tables = {}; for (const g of guests) (tables[g.table_number || "Unassigned"] = tables[g.table_number || "Unassigned"] || []).push(g);
    body = Object.keys(tables).sort((a, b) => (a === "Unassigned") - (b === "Unassigned") || a.localeCompare(b, undefined, { numeric: true })).map((t) =>
      `<h2>Table ${esc(t)} <span class="muted">(${tables[t].reduce((s, g) => s + 1 + (g.plus_ones || 0), 0)} seats)</span></h2><table>${tables[t].map((g) => `<tr><td>${esc(g.full_name)}${g.plus_ones ? ` +${g.plus_ones}` : ""}</td><td>${esc(g.tier || "")}</td><td>${esc(g.meal_pref || "")}</td></tr>`).join("")}</table>`).join("") || "<p>No confirmed guests yet.</p>";
  } else if (type === "vendor_sheet") {
    title = `Vendor sheet — ${e.title}`;
    const rows = [];
    for (const v of ctx.vendors) { const vd = await db.get("vendors", v.vendor_id); rows.push(`<tr><td><b>${esc(vd?.business_name || "")}</b><br><span class="muted">${esc(vd?.category || "")}</span></td><td>${esc(vd?.contact_name || "")}<br>${esc(vd?.phone || "")}</td><td>${esc(v.status)}</td><td class="r">${money(v.agreed_amount)}</td><td class="r">${money(v.amount_paid)}</td><td>☐ arrived</td></tr>`); }
    body = `<p>${fmtDate(e.date)} · ${esc(e.venue || "")}. Vendors should arrive at least 3 hours before guests.</p><table><tr><th>Vendor</th><th>Contact</th><th>Status</th><th class="r">Agreed</th><th class="r">Paid</th><th></th></tr>${rows.join("")}</table>`;
  } else if (type === "budget") {
    title = `Budget report — ${e.title}`;
    const t = (k) => ctx.budget.reduce((s, b) => s + (b[k] || 0), 0);
    body = `<table><tr><th>Event budget</th><td>${money(e.budget)}</td><th>Actual spend</th><td>${money(t("actual"))}</td></tr><tr><th>Committed</th><td>${money(t("committed"))}</td><th>Remaining</th><td>${money((e.budget || 0) - t("actual"))}</td></tr></table>
      <h2>By category</h2><table><tr><th>Category</th><th>Item</th><th class="r">Estimated</th><th class="r">Committed</th><th class="r">Actual</th><th class="r">Variance</th></tr>${ctx.budget.map((b) => `<tr><td>${esc(b.category)}</td><td>${esc(b.description || "")}</td><td class="r">${money(b.estimated)}</td><td class="r">${money(b.committed)}</td><td class="r">${money(b.actual)}</td><td class="r">${money((b.estimated || 0) - (b.actual || 0))}</td></tr>`).join("")}</table>`;
  } else if (type === "checklist") {
    title = `Planning checklist — ${e.title}`;
    const { PHASES } = await import("./api.js");
    body = PHASES.map((ph) => { const ts = ctx.tasks.filter((t) => (t.phase || "Planning") === ph).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
      return ts.length ? `<h2>${esc(ph)}</h2><table>${ts.map((t) => `<tr><td>${t.status === "done" ? "☑" : "☐"} ${esc(t.title)}</td><td>${fmtDate(t.due_date)}</td><td>${esc(t.priority || "")}</td></tr>`).join("")}</table>` : ""; }).join("");
  } else if (type === "logistics") {
    title = `Logistics list — ${e.title}`;
    const items = await db.list("logistics", { eq: { event_id: e.id } });
    body = `<table><tr><th>Category</th><th>Item</th><th class="r">Qty</th><th>Status</th><th>Critical</th><th>Notes</th></tr>${items.map((l) => `<tr><td>${esc(l.category)}</td><td>${esc(l.item)}</td><td class="r">${l.quantity}</td><td>${esc(l.status.replace("_", " "))}</td><td>${l.is_critical ? "⚠ yes" : ""}</td><td>${esc(l.notes || "")}</td></tr>`).join("")}</table>`;
  }
  const html = shell(ws, title, body);
  await db.insert("documents", { event_id: e.id, workspace_id: e.workspace_id, type, title, file_url: "", generated_at: new Date().toISOString(), content: db.mode === "demo" ? "" : html });
  openDoc(html);
}

export async function invoiceHtml(inv) {
  const ws = await db.get("workspaces", inv.workspace_id); const client = inv.client_id ? await db.get("clients", inv.client_id) : null; const ev = inv.event_id ? await db.get("events", inv.event_id) : null;
  const ms = await db.list("payment_schedule", { eq: { invoice_id: inv.id } }); const bal = await invoiceBalance(inv);
  const payUrl = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}pay.html?kind=invoice&id=${inv.id}`;
  return shell(ws, `Invoice ${inv.number}`, `
    <table><tr><td><b>Billed to</b><br>${esc(client?.full_name || "")}<br>${esc(client?.company || "")}<br>${esc(client?.email || "")}<br>${esc(client?.phone || "")}</td><td><b>Event</b><br>${esc(ev?.title || "")}<br>${ev ? fmtDate(ev.date) : ""}</td><td class="r"><b>Issued</b> ${fmtDate(inv.issued_at)}<br><b>Due</b> ${fmtDate(inv.due_date)}<br><b>Status</b> ${esc(inv.status)}</td></tr></table>
    <h2>Items</h2><table><tr><th>Description</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr>${inv.items.map((i) => `<tr><td>${esc(i.desc)}</td><td class="r">${i.qty || 1}</td><td class="r">${money(i.price)}</td><td class="r">${money((i.qty || 1) * i.price)}</td></tr>`).join("")}
    <tr class="tot"><td colspan="3" class="r">Total</td><td class="r">${money(inv.amount)}</td></tr><tr class="tot"><td colspan="3" class="r">Balance due</td><td class="r" style="color:#FF6B00">${money(bal)}</td></tr></table>
    ${ms.length ? `<h2>Payment schedule</h2><table><tr><th>Milestone</th><th>Due</th><th class="r">Amount</th><th>Status</th></tr>${ms.map((m) => `<tr><td>${esc(m.label)}</td><td>${fmtDate(m.due_date)}</td><td class="r">${money(m.amount)}</td><td>${esc(m.status)}</td></tr>`).join("")}</table>` : ""}
    <h2>Pay online</h2><table><tr><td>Card, bank transfer or USSD via Flutterwave:<br><a href="${payUrl}">${payUrl}</a></td><td class="qr r">${qrSvg(payUrl, 2)}</td></tr></table>
    ${inv.notes ? `<p class="muted">${esc(inv.notes)}</p>` : ""}`);
}
