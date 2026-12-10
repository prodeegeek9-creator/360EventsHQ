// Client portal (brief F18). URL: portal.html?t=<client portal_token>. Read-only progress, invoices + pay links,
// contract acknowledgement, event website, guest numbers, media delivery and feedback after the event.
import { db } from "../db.js";
import { $$, esc, params, money, fmtDate, daysUntil, icon, icons, toast, logo, empty, statusPill } from "../ui.js";
import * as api from "../api.js";

const client = params().t ? await db.findOne("clients", { eq: { portal_token: params().t } }) : null;
document.body.style.background = "var(--bg-soft)";
if (!client) document.body.innerHTML = `<div class="de-wrap">${empty("This portal link is invalid. Ask your planner for a new one.")}</div>`;
else draw();

async function draw() {
  const ws = await db.get("workspaces", client.workspace_id);
  const evs = await db.list("events", { eq: { client_id: client.id }, order: ["date", "asc"] });
  const line = "padding:8px 0;border-bottom:1px solid var(--border)";
  const blocks = await Promise.all(evs.map(async (ev) => {
    const [tasks, invs, ms, docs, guests, site] = await Promise.all([db.list("tasks", { eq: { event_id: ev.id } }), db.list("invoices", { eq: { event_id: ev.id } }), db.list("payment_schedule", { eq: { event_id: ev.id }, order: ["due_date", "asc"] }), db.list("documents", { eq: { event_id: ev.id } }), db.list("guests", { eq: { event_id: ev.id } }), api.siteForEvent(ev.id)]);
    const pct = tasks.length ? Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100) : 0;
    const d = daysUntil(ev.date);
    const conf = guests.filter((g) => g.rsvp_status === "attending").length;
    return `<div class="de-card mb24" style="padding:0;overflow:hidden"><div style="height:160px;background:linear-gradient(180deg,transparent,rgba(0,0,0,.7)),url('${esc(ev.cover_url || "")}') center/cover,#1e293b;display:flex;align-items:flex-end;padding:20px;color:#fff"><div><h2 class="de-h2">${esc(ev.title)}</h2><div class="small">${fmtDate(ev.date)} · ${esc(ev.venue)}, ${esc(ev.city)}</div></div><div class="de-spacer"></div><div class="center"><b style="font:700 34px Poppins">${Math.max(0, d)}</b><div class="xs">days to go</div></div></div>
      <div style="padding:22px"><div class="de-grid g3"><div><div class="small muted">Planning progress</div><div class="de-progress mt8"><i style="width:${pct}%"></i></div><b class="small">${pct}% of tasks done</b></div><div><div class="small muted">Guests confirmed</div><b style="font-size:22px">${conf}</b> <span class="small muted">of ${ev.guest_count}</span></div><div><div class="small muted">Status</div>${statusPill(ev.status)}</div></div>
      <h3 class="mt24">Payments</h3>${invs.map((i) => `<div class="de-row between small" style="${line}"><b>${esc(i.number)} · ${money(i.amount)}</b>${statusPill(i.status)}<button class="de-btn xs" data-pdf="${i.id}">${icon("file-down", 13)} Invoice</button></div>`).join("") || `<p class="small muted">No invoices yet.</p>`}
      ${ms.map((m) => `<div class="de-row between small" style="${line}"><span>${esc(m.label)} · due ${fmtDate(m.due_date)}</span><b>${money(m.amount)}</b>${m.status === "paid" ? `<span class="de-pill green">Paid</span>` : `<a class="de-btn xs primary" href="pay.html?kind=milestone&id=${m.id}">Pay now</a>`}</div>`).join("")}
      <h3 class="mt24">Documents</h3>${docs.map((dc) => `<div class="de-row between small" style="${line}"><span>${icon("file-text", 14)} ${esc(dc.title)}</span>${dc.file_url ? `<a class="de-link" href="${esc(dc.file_url)}" target="_blank">Open</a>` : ""}${dc.type === "contract" ? (dc.acknowledged_at ? `<span class="de-pill green">Acknowledged ${fmtDate(String(dc.acknowledged_at).slice(0, 10))}</span>` : `<button class="de-btn xs primary" data-ack="${dc.id}">I've read and agree</button>`) : ""}</div>`).join("") || `<p class="small muted">No documents shared yet.</p>`}
      <div class="de-row mt24">${site ? `<a class="de-btn sm" target="_blank" href="site.html?s=${esc(site.subdomain)}">${icon("globe", 15)} Event website ${site.published ? "" : "(draft)"}</a>` : ""}${ev.media_url ? `<a class="de-btn sm primary" target="_blank" href="${esc(ev.media_url)}">${icon("images", 15)} Photos & videos</a>` : ""}${ev.status === "completed" ? `<a class="de-btn sm" href="feedback.html?e=${ev.id}&r=client">${icon("star", 15)} Leave feedback</a>` : ""}</div></div></div>`;
  }));
  document.body.innerHTML = `<div class="de-wrap" style="max-width:900px"><div class="de-row between mb24">${logo()}<div class="small muted">Planned by <b>${esc(ws.name)}</b></div></div>
    <h1 class="de-h2 mb8">Hi ${esc(client.full_name.split(" ")[0])} 👋</h1><p class="muted mb24">Everything about your event in one place. This page updates as ${esc(ws.name)} works.</p>
    ${blocks.join("") || empty("Your planner hasn't created your event yet.")}
    <div class="de-card flat center"><b>Questions?</b> <a class="de-link" target="_blank" href="https://wa.me/${esc(String(ws.phone || "").replace(/\D/g, ""))}">Message ${esc(ws.name)} on WhatsApp</a></div></div>`;
  icons();
  $$("[data-ack]").forEach((b) => (b.onclick = async () => {
    await db.update("documents", b.dataset.ack, { acknowledged_at: new Date().toISOString(), acknowledged_by: client.full_name });
    await db.insert("notifications", { user_id: ws.owner_id, read: false, type: "contract", title: `${client.full_name} acknowledged the contract`, body: "", link: `dashboard.html#client/${client.id}` });
    toast("Thank you. Your planner has been notified."); draw();
  }));
  $$("[data-pdf]").forEach((b) => (b.onclick = async () => {
    const docs = await import("../docs.js");
    const inv = await db.get("invoices", b.dataset.pdf);
    docs.openDoc(await docs.invoiceHtml(inv));
  }));
}
