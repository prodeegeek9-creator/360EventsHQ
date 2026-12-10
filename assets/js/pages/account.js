// Guest / host account. Hash routes: #passes #tickets #bookings #saved #profile
// Shows RSVP passes (guests matched by email), bought tickets, vendor bookings made as a host, saved vendors.
import { db } from "../db.js";
import { CONFIG } from "../config.js";
import { $, $$, esc, money, fmtDate, daysUntil, icon, toast, statusPill, empty, renderAppShell, router, requireUser, formData, qrSvg } from "../ui.js";
import * as api from "../api.js";

const user = await requireUser(["guest", "planner", "vendor", "admin"]);
if (user) {
  await renderAppShell({ items: [["passes", "My invitations", "mail-open"], ["tickets", "My tickets", "ticket"], ["bookings", "Vendor bookings", "calendar-check"], ["saved", "Saved vendors", "heart"], ["profile", "Profile", "user"]], title: "My account", role: "Guest", user });
  router({ passes, tickets, bookings, saved, profile, notifications }, "passes");
}
function title(t) { $("#de-title").textContent = t; }

async function passes(el) {
  title("My invitations");
  const gs = (await db.list("guests", { eq: { email: user.email.toLowerCase() } }));
  const evs = Object.fromEntries(await Promise.all(gs.map(async (g) => [g.event_id, await db.get("events", g.event_id)])));
  const sites = Object.fromEntries(await Promise.all(gs.map(async (g) => [g.event_id, await api.siteForEvent(g.event_id)])));
  el.innerHTML = gs.length ? `<div class="de-grid g3">${gs.map((g) => { const e = evs[g.event_id]; if (!e) return ""; return `<div class="de-card pad0"><div style="height:110px;background:url('${esc(e.cover_url || "")}') center/cover,var(--bg-soft)"></div><div style="padding:16px"><b>${esc(e.title)}</b><div class="small muted">${fmtDate(e.date)} · ${esc(e.city)}</div><div class="de-row mt8">${statusPill(g.rsvp_status)}${g.table_number ? `<span class="de-pill gray">Table ${esc(g.table_number)}</span>` : ""}</div>
    <div class="de-row mt16">${g.rsvp_status === "attending" ? `<a class="de-btn sm primary" href="ticket.html?g=${encodeURIComponent(g.id)}">${icon("qr-code", 15)} My pass</a>` : ""}${sites[g.event_id]?.published ? `<a class="de-btn sm" href="site.html?s=${esc(sites[g.event_id].subdomain)}#rsvp">${g.rsvp_status === "attending" ? "Change RSVP" : "RSVP"}</a>` : ""}${daysUntil(e.date) < 0 ? `<a class="de-btn sm" href="feedback.html?e=${e.id}">Feedback</a>` : ""}</div></div></div>`; }).join("")}</div>`
    : empty("No invitations yet. When a host adds your email or you RSVP on an event website, it shows up here.", `<a class="de-btn" href="discover.html">Discover events</a>`);
}
async function tickets(el) {
  title("My tickets");
  const ts = await db.list("tickets", { eq: { holder_email: user.email.toLowerCase() } });
  const evs = Object.fromEntries(await Promise.all(ts.map(async (t) => [t.event_id, await db.get("events", t.event_id)])));
  el.innerHTML = ts.length ? `<div class="de-grid g3">${ts.map((t) => `<a class="de-card center" style="text-decoration:none" href="ticket.html?code=${esc(t.code)}"><div style="width:130px;margin:0 auto">${qrSvg(t.code)}</div><b>${esc(evs[t.event_id]?.title || "")}</b><div class="small muted">${fmtDate(evs[t.event_id]?.date)} · ${esc(t.seat)}</div><div class="mt8">${statusPill(t.status)}</div></a>`).join("")}</div>`
    : empty("No tickets yet.", `<a class="de-btn primary" href="tickets.html">Find events with tickets</a>`);
}
async function bookings(el) {
  title("Vendor bookings");
  const bk = await db.list("bookings", { eq: { requester_id: user.id }, order: ["event_date", "asc"] });
  const vn = Object.fromEntries(await Promise.all(bk.map(async (b) => [b.vendor_id, await db.get("vendors", b.vendor_id)])));
  el.innerHTML = `<p class="muted mb16">Hosting your own event? Book vendors from the <a class="de-link" href="marketplace.html">marketplace</a>. Deposits are held in escrow until your event is delivered.</p>` + (bk.length ? `<div class="de-table-wrap"><table class="de-table"><tr><th>Vendor</th><th>Date</th><th>Total</th><th>Deposit</th><th>Status</th><th></th></tr>${bk.map((b) => `<tr><td><a class="de-link" href="vendor.html?id=${esc(vn[b.vendor_id]?.slug || "")}">${esc(vn[b.vendor_id]?.business_name || "")}</a></td><td>${fmtDate(b.event_date)}</td><td>${money(b.amount)}</td><td>${money(b.deposit_amount)}</td><td>${statusPill(b.status)}</td>
    <td>${b.status === "accepted" ? `<button class="de-btn xs primary" data-dep="${b.id}">Pay deposit</button>` : ""}${b.status === "deposit_paid" && daysUntil(b.event_date) <= 0 ? `<button class="de-btn xs ok" data-rel="${b.id}">Release payment</button> <button class="de-btn xs danger" data-dis="${b.id}">Dispute</button>` : ""}</td></tr>`).join("")}</table></div>` : empty("No bookings yet."));
  $$("[data-dep]", el).forEach((b) => (b.onclick = async () => { try { await api.payDeposit(bk.find((x) => x.id === b.dataset.dep)); toast("Deposit secured in escrow"); bookings(el); } catch (e) { toast(e.message, "err"); } }));
  $$("[data-rel]", el).forEach((b) => (b.onclick = async () => { await api.completeBooking(b.dataset.rel); toast("Payment released. Please leave a review!"); bookings(el); }));
  $$("[data-dis]", el).forEach((b) => (b.onclick = async () => { const r = prompt("What went wrong?"); if (r) { await api.disputeBooking(b.dataset.dis, r); toast("Dispute opened. Our team will contact you within 24h."); bookings(el); } }));
}
async function saved(el) {
  title("Saved vendors");
  const favs = await db.list("favorites", { eq: { user_id: user.id } });
  const vs = (await Promise.all(favs.map((f) => db.get("vendors", f.vendor_id)))).filter(Boolean);
  el.innerHTML = vs.length ? `<div class="de-grid g3">${vs.map((v) => `<a class="de-vcard" href="vendor.html?id=${esc(v.slug)}"><div class="img" style="background-image:url('${esc(v.cover_url)}')"></div><div class="body"><b>${esc(v.business_name)}</b><div class="small muted">${esc(v.city)} · ★ ${v.rating} · from ${money(v.price_from)}</div></div></a>`).join("")}</div>` : empty("Tap the heart on any vendor to save it here.", `<a class="de-btn" href="marketplace.html">Browse vendors</a>`);
}
async function profile(el) {
  title("Profile");
  el.innerHTML = `<form class="de-card de-form" style="max-width:520px" id="pf"><label class="de-field"><span>Full name</span><input name="full_name" value="${esc(user.full_name)}" required></label><label class="de-field"><span>WhatsApp</span><input name="phone" value="${esc(user.phone || "")}"></label><label class="de-field"><span>City</span><input name="city" value="${esc(user.city || "")}"></label><label class="de-field"><span>Email</span><input value="${esc(user.email)}" disabled></label><button class="de-btn primary">Save</button>
    <p class="small muted">Planning events professionally? <a class="de-link" href="signup.html">Create a planner workspace</a> · Offering a service? <a class="de-link" href="vendor-register.html">List as a vendor</a></p></form>`;
  $("#pf").onsubmit = async (e) => { e.preventDefault(); await db.update("profiles", user.id, formData(e.target)); toast("Saved"); };
}
async function notifications(el) {
  title("Notifications");
  const list = await db.list("notifications", { eq: { user_id: user.id }, order: ["created_at", "desc"] });
  el.innerHTML = `<div class="de-card">${list.map((n) => `<a href="${esc(n.link || "#")}" class="de-row between" style="padding:12px 0;border-bottom:1px solid var(--border);text-decoration:none"><div><b class="small">${esc(n.title)}</b><div class="xs mut">${esc(n.body || "")}</div></div><span class="xs mut">${new Date(n.created_at).toLocaleString()}</span></a>`).join("") || empty("You're all caught up.")}</div>`;
  for (const n of list.filter((n) => !n.read)) await db.update("notifications", n.id, { read: true });
}
