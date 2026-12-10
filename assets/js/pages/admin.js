// Platform admin. Hash routes: #home #vendors #bookings #workspaces #users #payments #automations
// Vendor verification queue (WF-16), dispute handling + escrow release (WF-19), platform revenue.
import { db } from "../db.js";
import { CONFIG, PLANS } from "../config.js";
import { $, $$, esc, money, moneyShort, fmtDate, toast, modal, icon, statusPill, empty, renderAppShell, router, requireUser } from "../ui.js";
import { CATEGORIES } from "../seed.js";
import * as api from "../api.js";
import { EVENTS } from "../automations.js";

const user = await requireUser(["admin"]);
if (user) {
  await renderAppShell({ items: [["home", "Overview", "layout-dashboard"], ["vendors", "Vendor verification", "badge-check"], ["bookings", "Bookings & disputes", "scale"], ["workspaces", "Workspaces", "building-2"], ["users", "Users", "users"], ["payments", "Payments", "wallet"], ["automations", "Automations", "workflow"]], title: "Admin", role: "Platform admin", user });
  router({ home, vendors, bookings, workspaces, users, payments, automations, notifications }, "home");
}
function title(t) { $("#de-title").textContent = t; }

async function home(el) {
  title("Platform overview");
  const [profiles, ws, vendors, bk, pays, subs, evs] = await Promise.all(["profiles", "workspaces", "vendors", "bookings", "payments", "subscriptions", "events"].map((t) => db.list(t)));
  const mrr = subs.filter((s) => s.status === "active").reduce((s, x) => s + (PLANS[x.plan]?.price || 0) * (x.interval === "annual" ? 0.8 : 1), 0);
  const fees = bk.reduce((s, b) => s + (b.platform_fee || 0), 0);
  const gmv = pays.filter((p) => p.status === "success").reduce((s, p) => s + p.amount, 0);
  const pending = vendors.filter((v) => v.status === "pending"), disputes = bk.filter((b) => b.status === "disputed");
  el.innerHTML = `<div class="de-grid g4">${[["Planner workspaces", ws.length, `${profiles.filter((p) => p.role === "planner").length} planners`], ["Listed vendors", vendors.filter((v) => v.listed && v.status === "approved").length, `${pending.length} awaiting verification`], ["GMV processed", moneyShort(gmv), `${pays.length} payments`], ["MRR", moneyShort(mrr), `${moneyShort(fees)} booking fees`]]
    .map(([l, n, s]) => `<div class="de-card de-stat"><span>${l}</span><b>${n}</b><small class="mut">${s}</small></div>`).join("")}</div>
    <div class="de-grid g2 mt24"><div class="de-card"><div class="de-row between mb16"><h3 style="margin:0">Verification queue</h3><a class="de-link small" href="#vendors">Open</a></div>${pending.map((v) => `<div class="de-row between" style="padding:9px 0;border-bottom:1px solid var(--border)"><span><b>${esc(v.business_name)}</b> <span class="small muted">${esc(v.city)} · ${esc(v.category)}</span></span><a class="de-btn xs" href="#vendors/${v.id}">Review</a></div>`).join("") || `<p class="muted small">Queue is empty.</p>`}</div>
    <div class="de-card"><div class="de-row between mb16"><h3 style="margin:0">Open disputes</h3><a class="de-link small" href="#bookings">Open</a></div>${disputes.map((b) => `<div class="small" style="padding:9px 0;border-bottom:1px solid var(--border)"><b>${esc(b.client_name)}</b> · ${money(b.deposit_amount)} held<div class="mut">${esc(b.dispute_reason || "")}</div></div>`).join("") || `<p class="muted small">No disputes.</p>`}</div></div>
    <div class="de-card mt24"><h3>Activity</h3><div class="small muted">${evs.length} events planned · ${bk.length} vendor bookings · ${bk.filter((b) => b.escrow_status === "held").length} deposits held in escrow (${money(bk.filter((b) => b.escrow_status === "held").reduce((s, b) => s + b.deposit_amount, 0))})</div></div>`;
}

async function vendors(el, [id]) {
  title("Vendor verification");
  const all = (await db.list("vendors")).filter((v) => v.listed !== false);
  const kyc = Object.fromEntries((await db.list("vendor_kyc")).map((k) => [k.vendor_id, k]));
  let filter = sessionStorage.de_av || "pending";
  const paint = () => {
    const list = all.filter((v) => filter === "all" || v.status === filter);
    el.innerHTML = `<div class="de-tabs">${["pending", "approved", "rejected", "suspended", "all"].map((k) => `<button class="${k === filter ? "on" : ""}" data-f="${k}">${k[0].toUpperCase() + k.slice(1)} (${all.filter((v) => k === "all" || v.status === k).length})</button>`).join("")}</div>
      <div class="de-table-wrap"><table class="de-table"><tr><th>Business</th><th>Category</th><th>City</th><th>KYC</th><th>Submitted</th><th>Status</th><th></th></tr>${list.map((v) => `<tr><td><b>${esc(v.business_name)}</b><div class="xs mut">${esc(v.email || "")}</div></td><td>${esc(CATEGORIES.find((c) => c.id === v.category)?.label || v.category)}</td><td>${esc(v.city)}</td><td class="small">${kyc[v.id]?.cac_number ? "CAC ✓" : "No CAC"} · ${kyc[v.id]?.id_type ? esc(kyc[v.id].id_type) + " ✓" : "No ID"}</td><td class="small">${fmtDate(String(v.created_at || "").slice(0, 10))}</td><td>${statusPill(v.status)}</td><td><button class="de-btn xs" data-open="${v.id}">Review</button></td></tr>`).join("") || `<tr><td colspan="7" class="mut">Nothing here.</td></tr>`}</table></div>`;
    $$("[data-f]", el).forEach((b) => (b.onclick = () => { filter = sessionStorage.de_av = b.dataset.f; paint(); }));
    $$("[data-open]", el).forEach((b) => (b.onclick = () => review(b.dataset.open)));
  };
  const review = async (vid) => {
    const v = await db.get("vendors", vid);
    const pk = await db.list("vendor_packages", { eq: { vendor_id: vid } });
    const k = await api.kycFor(vid);
    const [cacUrl, idUrl] = await Promise.all([db.fileUrl(k.cac_doc_url), db.fileUrl(k.id_doc_url)]);
    const doc = (u, l) => u ? (u.startsWith("data:application/pdf") || u.endsWith(".pdf") ? `<a class="de-link" href="${esc(u)}" target="_blank">${l} (PDF)</a>` : `<a href="${esc(u)}" target="_blank"><img src="${esc(u)}" style="height:90px;border-radius:8px"></a>`) : `<span class="mut">${l}: not uploaded</span>`;
    const m = modal(`<h2 class="de-h3">${esc(v.business_name)}</h2><div class="small muted mb16">${esc(v.category)} · ${esc(v.city)} · ${esc(v.phone || "")} · ${esc(v.email || "")}</div>
      <div style="height:150px;border-radius:12px;background:url('${esc(v.cover_url || "")}') center/cover var(--bg-soft)"></div>
      <p class="small mt16">${esc(v.about || "")}</p>
      <div class="de-grid g2 small"><div><b>CAC:</b> ${esc(k.cac_number || "—")}<div class="mt8">${doc(cacUrl, "CAC certificate")}</div></div><div><b>ID:</b> ${esc(k.id_type || "—")} ${k.id_number_last4 ? "••" + esc(k.id_number_last4) : ""}<div class="mt8">${doc(idUrl, "ID document")}</div></div></div>
      <div class="small mt16"><b>Payout:</b> ${esc(k.bank_name || "—")} ${k.account_number ? "••••" + esc(String(k.account_number).slice(-4)) : ""} · ${esc(k.account_name || "")}</div>
      <div class="small mt8"><b>Packages:</b> ${pk.map((p) => `${esc(p.name)} ${money(p.price)}`).join(" · ") || "none"} · <b>Photos:</b> ${(v.gallery || []).length}</div>
      <label class="de-field mt16"><span>Note to vendor (required to reject)</span><textarea id="note">${esc(v.review_note || "")}</textarea></label>
      <div class="de-row end mt16"><a class="de-btn sm" target="_blank" href="vendor.html?id=${esc(v.slug)}">Preview listing</a>${v.status === "approved" ? `<button class="de-btn sm danger" data-s="suspended">Suspend</button>` : `<button class="de-btn sm danger" data-s="rejected">Reject</button><button class="de-btn sm ok" data-s="approved">Approve & publish</button>`}</div>`, { width: 640 });
    $$("[data-s]", m.el).forEach((b) => (b.onclick = async () => {
      const note = $("#note", m.el).value.trim();
      if (b.dataset.s !== "approved" && !note) return toast("Add a note explaining why", "err");
      await api.setVendorStatus(vid, b.dataset.s, note);
      toast(b.dataset.s === "approved" ? "Approved. The vendor is live and has been notified (WF-16)." : `Vendor ${b.dataset.s}`);
      m.close(); vendors(el, []);
    }));
  };
  paint();
  if (id) review(id);
}

async function bookings(el) {
  title("Bookings & disputes");
  const [bk, vendors] = await Promise.all([db.list("bookings", { order: ["event_date", "desc"] }), db.list("vendors")]);
  const vn = Object.fromEntries(vendors.map((v) => [v.id, v.business_name]));
  el.innerHTML = `<div class="de-table-wrap"><table class="de-table"><tr><th>Client</th><th>Vendor</th><th>Date</th><th>Amount</th><th>Deposit</th><th>Status</th><th>Escrow</th><th></th></tr>${bk.map((b) => `<tr><td>${esc(b.client_name)}</td><td>${esc(vn[b.vendor_id] || "")}</td><td>${fmtDate(b.event_date)}</td><td>${money(b.amount)}</td><td>${money(b.deposit_amount)}</td><td>${statusPill(b.status)}${b.dispute_reason ? `<div class="xs mut">${esc(b.dispute_reason)}</div>` : ""}</td><td>${statusPill(b.escrow_status)}</td>
    <td>${b.escrow_status === "held" ? `<button class="de-btn xs ok" data-rel="${b.id}">Release</button> <button class="de-btn xs danger" data-ref="${b.id}">Refund</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="mut">No bookings.</td></tr>`}</table></div>
    <p class="small muted mt16">Release pays the vendor the deposit minus the ${CONFIG.PLATFORM_FEE_PERCENT}% platform fee. Refund returns the deposit to the planner. In production both run through the Worker's Flutterwave transfer/refund endpoints.</p>`;
  $$("[data-rel]", el).forEach((b) => (b.onclick = async () => { await api.completeBooking(b.dataset.rel); toast("Escrow released to vendor"); bookings(el); }));
  $$("[data-ref]", el).forEach((b) => (b.onclick = async () => { await db.update("bookings", b.dataset.ref, { status: "cancelled", escrow_status: "refunded", refunded_at: new Date().toISOString() }); toast("Deposit refunded to planner"); bookings(el); }));
}

async function workspaces(el) {
  title("Workspaces");
  const [ws, mem, evs] = await Promise.all([db.list("workspaces"), db.list("workspace_members"), db.list("events")]);
  el.innerHTML = `<div class="de-table-wrap"><table class="de-table"><tr><th>Workspace</th><th>Plan</th><th>Members</th><th>Events</th><th>City</th><th>Public profile</th></tr>${ws.map((w) => `<tr><td><b>${esc(w.name)}</b></td><td>${statusPill(w.plan)}</td><td>${mem.filter((m) => m.workspace_id === w.id).length}</td><td>${evs.filter((e) => e.workspace_id === w.id).length}</td><td>${esc(w.city || "")}</td><td><a class="de-link small" href="profile.html?u=${esc(w.slug)}" target="_blank">/${esc(w.slug)}</a></td></tr>`).join("")}</table></div>`;
}
async function users(el) {
  title("Users");
  const list = await db.list("profiles", { order: ["created_at", "desc"] });
  el.innerHTML = `<div class="de-table-wrap"><table class="de-table"><tr><th>Name</th><th>Email</th><th>Role</th><th>Phone</th><th>Joined</th></tr>${list.map((p) => `<tr><td>${esc(p.full_name)}</td><td>${esc(p.email)}</td><td>${statusPill(p.role)}</td><td>${esc(p.phone || "")}</td><td class="small">${fmtDate(String(p.created_at || "").slice(0, 10))}</td></tr>`).join("")}</table></div>`;
}
async function payments(el) {
  title("Payments");
  const list = await db.list("payments", { order: ["created_at", "desc"] });
  el.innerHTML = `<div class="de-table-wrap"><table class="de-table"><tr><th>Reference</th><th>Kind</th><th>Amount</th><th>Provider</th><th>Status</th><th>When</th></tr>${list.map((p) => `<tr><td><code>${esc(p.ref || p.tx_ref || p.id)}</code></td><td>${esc(p.kind)}</td><td>${money(p.amount)}</td><td>${esc(p.provider || "flutterwave")}</td><td>${statusPill(p.status)}</td><td class="small">${new Date(p.created_at).toLocaleString()}</td></tr>`).join("") || `<tr><td colspan="6" class="mut">No payments yet.</td></tr>`}</table></div>`;
}
async function automations(el) {
  title("Automations");
  const log = await db.list("automation_log", { order: ["at", "desc"], limit: 100 });
  el.innerHTML = `<p class="muted mb16">n8n webhook base: <code>${esc(CONFIG.N8N_WEBHOOK_BASE || "not set (events are logged only)")}</code></p>
    <div class="de-grid g2"><div class="de-table-wrap"><table class="de-table"><tr><th>Event</th><th>Workflow</th><th>Purpose</th></tr>${Object.entries(EVENTS).map(([k, [wf, d]]) => `<tr><td><code>${k}</code></td><td class="nowrap small">${wf}</td><td class="small">${d}</td></tr>`).join("")}</table></div>
    <div class="de-table-wrap"><table class="de-table"><tr><th>Recent event</th><th>When</th><th>Delivered</th></tr>${log.map((l) => `<tr><td><code>${esc(l.event)}</code></td><td class="small">${new Date(l.at).toLocaleString()}</td><td>${l.target ? (l.delivered ? "✓" : "✗") : "logged"}</td></tr>`).join("") || `<tr><td colspan="3" class="mut">Nothing yet.</td></tr>`}</table></div></div>`;
}
async function notifications(el) {
  title("Notifications");
  const list = await db.list("notifications", { eq: { user_id: user.id }, order: ["created_at", "desc"] });
  el.innerHTML = `<div class="de-card">${list.map((n) => `<a href="${esc(n.link || "#")}" class="de-row between" style="padding:12px 0;border-bottom:1px solid var(--border);text-decoration:none"><div><b class="small">${esc(n.title)}</b><div class="xs mut">${esc(n.body || "")}</div></div><span class="xs mut">${new Date(n.created_at).toLocaleString()}</span></a>`).join("") || empty("You're all caught up.")}</div>`;
  for (const n of list.filter((n) => !n.read)) await db.update("notifications", n.id, { read: true });
}
