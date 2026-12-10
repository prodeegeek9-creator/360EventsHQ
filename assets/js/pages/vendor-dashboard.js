// Vendor dashboard. Hash routes: #home #bookings #calendar #packages #profile #messages #reviews #earnings #subscription #notifications
// Links: bookings come from vendor.html (requestBooking); accepting notifies the planner (WF-17) who pays the escrow
// deposit from their event's vendor board; escrow is released after the event (WF-19).
import { db } from "../db.js";
import { CONFIG, PLANS } from "../config.js";
import { $, $$, esc, money, moneyShort, fmtDate, daysUntil, toast, modal, formData, icon, icons, statusPill, empty, renderAppShell, router, requireUser } from "../ui.js";
import { CATEGORIES, CITIES } from "../seed.js";
import * as api from "../api.js";
import { emit } from "../automations.js";

const user = await requireUser(["vendor"]);
let v = user && (await api.vendorForUser(user));
if (user && !v) location.href = "vendor-register.html";

const ITEMS = [["home", "Overview", "layout-dashboard"], ["bookings", "Bookings", "calendar-check"], ["calendar", "Availability", "calendar-days"], ["packages", "Packages", "package"], ["profile", "Listing", "store"],
  ["messages", "Messages", "messages-square"], ["reviews", "Reviews", "star"], ["earnings", "Earnings", "wallet"], ["subscription", "Subscription", "credit-card"]];
const reload = async () => (v = await db.get("vendors", v.id));
const banner = () => v.status === "pending" ? `<div class="de-card flat mb16" style="background:#fef3c7;border-color:#fde68a">${icon("hourglass", 16)} <b>Your listing is being verified.</b> <span class="small">We check documents within 24 hours. You can finish your profile meanwhile.</span></div>`
  : v.status === "rejected" ? `<div class="de-card flat mb16" style="background:#fee2e2;border-color:#fecaca">${icon("x-circle", 16)} <b>Application not approved:</b> ${esc(v.review_note || "")} <a class="de-link small" href="#profile">Update and resubmit</a></div>`
  : v.status === "suspended" ? `<div class="de-card flat mb16" style="background:#fee2e2">Your listing is suspended. Contact support.</div>` : "";
if (v) {
  await renderAppShell({ items: ITEMS, title: "Overview", role: `Vendor · ${v.business_name}`, user });
  router({ home, bookings, calendar, packages, profile, messages, reviews, earnings, subscription, notifications }, "home");
}
function title(t) { $("#de-title").textContent = t; }
function actions(h) { $("#de-top-actions").innerHTML = h; }


async function home(el) {
  title(`Hi, ${user.full_name.split(" ")[0]} 👋`);
  actions(`<a class="de-btn" href="vendor.html?id=${v.slug}" target="_blank">${icon("eye", 16)} View public listing</a>`);
  const bk = await db.list("bookings", { eq: { vendor_id: v.id } });
  const pkgs = await db.list("vendor_packages", { eq: { vendor_id: v.id } });
  const pend = bk.filter((b) => b.status === "requested"), up = bk.filter((b) => ["accepted", "deposit_paid"].includes(b.status) && daysUntil(b.event_date) >= 0).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const held = bk.filter((b) => b.escrow_status === "held").reduce((s, b) => s + b.deposit_amount, 0);
  const released = bk.filter((b) => b.escrow_status === "released").reduce((s, b) => s + b.deposit_amount - (b.platform_fee || 0), 0);
  const k = await api.kycFor(v.id);
  const checks = [["Cover photo", !!v.cover_url], ["6+ portfolio photos", (v.gallery || []).length >= 6], ["About (100+ chars)", (v.about || "").length >= 100], ["3 packages", pkgs.length >= 3], ["Verification docs", !!(k.cac_number || k.id_type)], ["Payout account", !!k.account_number]];
  const pct = Math.round((checks.filter((c) => c[1]).length / checks.length) * 100);
  el.innerHTML = banner() + `
    <div class="de-grid g4"><div class="de-card de-stat"><span>New requests</span><b>${pend.length}</b><small class="mut">reply within 24h</small></div>
      <div class="de-card de-stat"><span>Upcoming bookings</span><b>${up.length}</b><small>${up[0] ? "next " + fmtDate(up[0].event_date) : ""}</small></div>
      <div class="de-card de-stat"><span>In escrow</span><b>${moneyShort(held)}</b><small class="mut">released after events</small></div>
      <div class="de-card de-stat"><span>Paid out</span><b>${moneyShort(released)}</b><small>★ ${Number(v.rating || 0).toFixed(1)} · ${v.review_count} reviews</small></div></div>
    <div class="de-grid mt24" style="grid-template-columns:1.5fr 1fr">
      <div class="de-card"><div class="de-row between mb16"><h3 style="margin:0">Booking requests</h3><a class="de-link small" href="#bookings">All bookings</a></div>${pend.map(row).join("") || `<p class="muted small">No pending requests.</p>`}</div>
      <div class="de-card"><h3>Listing strength · ${pct}%</h3><div class="de-progress mb16"><i style="width:${pct}%"></i></div>${checks.map(([l, ok]) => `<div class="small" style="padding:5px 0">${ok ? "✅" : "⬜"} ${l}</div>`).join("")}<a class="de-btn sm mt16" href="#profile">Improve listing</a></div>
    </div>`;
  bindBookingButtons(el, () => home(el));
}
function row(b) {
  return `<div class="de-row between" style="padding:12px 0;border-bottom:1px solid var(--border)"><div><b>${esc(b.client_name)}</b><div class="small muted">${fmtDate(b.event_date)} · ${money(b.amount)}${b.guests ? ` · ${b.guests} guests` : ""}</div>${b.notes ? `<div class="xs mut mt8">“${esc(b.notes)}”</div>` : ""}</div>
    <div class="de-row">${statusPill(b.status)}${b.status === "requested" ? `<button class="de-btn xs ok" data-acc="${b.id}">Accept</button><button class="de-btn xs danger" data-dec="${b.id}">Decline</button>` : ""}
    ${b.status === "deposit_paid" && daysUntil(b.event_date) <= 0 && !b.delivered_at ? `<button class="de-btn xs primary" data-del="${b.id}">Mark delivered</button>` : ""}${b.delivered_at && b.status === "deposit_paid" ? `<span class="xs mut">Awaiting release</span>` : ""}</div></div>`;
}
function bindBookingButtons(el, again) {
  $$("[data-acc]", el).forEach((b) => (b.onclick = async () => { const m = prompt("Add a note for the planner (optional)", "Thanks! We'd love to do this. Please pay the deposit to lock the date."); await api.respondBooking(b.dataset.acc, true, m || ""); toast("Accepted. The planner has been asked to pay the deposit."); again(); }));
  $$("[data-dec]", el).forEach((b) => (b.onclick = async () => { const m = prompt("Reason (shared with the planner)", "Sorry, we're fully booked on that date."); if (m === null) return; await api.respondBooking(b.dataset.dec, false, m); toast("Declined. We'll suggest alternatives to the planner."); again(); }));
  $$("[data-del]", el).forEach((b) => (b.onclick = async () => { const bk = await db.update("bookings", b.dataset.del, { delivered_at: new Date().toISOString() }); await db.insert("notifications", { user_id: bk.requester_id, read: false, type: "booking", title: `${v.business_name} marked your booking delivered`, body: "Release the escrow or raise a dispute within 48 hours.", link: bk.event_id ? `dashboard.html#event/${bk.event_id}/vendors` : "account.html" }); toast("Marked delivered. Escrow releases within 48h unless disputed."); again(); }));
}

async function bookings(el) {
  title("Bookings");
  const all = await db.list("bookings", { eq: { vendor_id: v.id }, order: ["event_date", "asc"] });
  const tabs = [["requested", "Requests"], ["accepted", "Awaiting deposit"], ["deposit_paid", "Confirmed"], ["completed", "Completed"], ["other", "Declined / disputed"]];
  let cur = sessionStorage.de_vb || "requested";
  const paint = () => {
    const list = all.filter((b) => (cur === "other" ? ["declined", "cancelled", "disputed"].includes(b.status) : b.status === cur));
    el.innerHTML = `<div class="de-tabs">${tabs.map(([k, l]) => `<button class="${k === cur ? "on" : ""}" data-tab="${k}">${l} (${all.filter((b) => (k === "other" ? ["declined", "cancelled", "disputed"].includes(b.status) : b.status === k)).length})</button>`).join("")}</div>
      <div class="de-card">${list.map(row).join("") || `<p class="muted">Nothing here.</p>`}</div>`;
    $$("[data-tab]", el).forEach((b) => (b.onclick = () => { cur = sessionStorage.de_vb = b.dataset.tab; paint(); }));
    bindBookingButtons(el, () => bookings(el));
  };
  paint();
}

async function calendar(el) {
  title("Availability");
  const av = await db.list("vendor_availability", { eq: { vendor_id: v.id } });
  const map = Object.fromEntries(av.map((a) => [a.date, a]));
  let m = new Date(); m.setDate(1);
  const paint = () => {
    const y = m.getFullYear(), mo = m.getMonth(), first = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
    const cells = Array(first).fill("").concat([...Array(days)].map((_, i) => `${y}-${String(mo + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`));
    el.innerHTML = `<p class="muted mb16">Click a date to block or unblock it. Booked dates (deposit paid) are blocked automatically and planners can't request them.</p>
      <div class="de-card" style="max-width:720px"><div class="de-row between mb16"><button class="de-btn sm" data-p>‹</button><b>${m.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b><button class="de-btn sm" data-n>›</button></div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;text-align:center">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="xs mut b">${d}</div>`).join("")}
      ${cells.map((d) => { if (!d) return "<div></div>"; const a = map[d]; const bg = a?.status === "booked" ? "var(--orange)" : a?.status === "blocked" ? "#64748b" : "var(--bg-soft)"; return `<button data-d="${d}" ${a?.status === "booked" ? "disabled" : ""} style="aspect-ratio:1;border:0;border-radius:10px;background:${bg};color:${a ? "#fff" : "var(--text)"};font-weight:600;cursor:pointer">${+d.slice(8)}</button>`; }).join("")}</div>
      <div class="de-row mt16 small"><span><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--orange)"></i> Booked</span><span><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#64748b"></i> Blocked by you</span></div></div>`;
    $("[data-p]", el).onclick = () => { m.setMonth(m.getMonth() - 1); paint(); };
    $("[data-n]", el).onclick = () => { m.setMonth(m.getMonth() + 1); paint(); };
    $$("[data-d]", el).forEach((b) => (b.onclick = async () => { const d = b.dataset.d; if (map[d]) { await db.remove("vendor_availability", map[d].id); delete map[d]; } else map[d] = await db.insert("vendor_availability", { vendor_id: v.id, date: d, status: "blocked" }); paint(); }));
  };
  paint();
}

async function packages(el) {
  title("Packages");
  actions(`<button class="de-btn primary" data-new>${icon("plus", 16)} Add package</button>`);
  const list = await db.list("vendor_packages", { eq: { vendor_id: v.id } });
  el.innerHTML = `<div class="de-grid g3">${list.map((p) => `<div class="de-card" style="${p.popular ? "border:2px solid var(--orange)" : ""}">${p.popular ? `<span class="de-pill amber mb8">Most booked</span>` : ""}<b>${esc(p.name)}</b><div style="font:700 22px Poppins;margin:6px 0">${money(p.price)}<span class="small muted">${esc(p.unit || "")}</span></div><p class="small muted">${esc(p.description || "")}</p><ul class="small" style="padding-left:18px">${(p.features || []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul><div class="de-row mt16"><button class="de-btn xs" data-ed="${p.id}">Edit</button><button class="de-btn xs danger" data-rm="${p.id}">Delete</button></div></div>`).join("") || empty("No packages yet.")}</div>`;
  const edit = (p = {}) => {
    const m = modal(`<h2 class="de-h3">${p.id ? "Edit" : "New"} package</h2><form class="de-form mt16" id="pf"><label class="de-field"><span>Name</span><input name="name" required value="${esc(p.name || "")}"></label>
      <div class="de-grid g2"><label class="de-field"><span>Price (₦)</span><input name="price" type="number" required min="0" value="${p.price || ""}"></label><label class="de-field"><span>Unit</span><select name="unit"><option value="">Per event</option>${["/plate", "/hour", "/day", "/guest", "/outfit", "/usher"].map((u) => `<option ${p.unit === u ? "selected" : ""}>${u}</option>`).join("")}</select></label></div>
      <label class="de-field"><span>Description</span><input name="description" value="${esc(p.description || "")}"></label><label class="de-field"><span>Included (one per line)</span><textarea name="features">${esc((p.features || []).join("\n"))}</textarea></label>
      <label class="de-check"><input type="checkbox" name="popular" ${p.popular ? "checked" : ""}> Highlight as most booked</label><button class="de-btn primary">Save</button></form>`);
    m.el.querySelector("#pf").onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target);
      const row = { vendor_id: v.id, name: x.name, price: +x.price, unit: x.unit, description: x.description, features: x.features.split("\n").map((s) => s.trim()).filter(Boolean), popular: !!x.popular };
      p.id ? await db.update("vendor_packages", p.id, row) : await db.insert("vendor_packages", row);
      const all = await db.list("vendor_packages", { eq: { vendor_id: v.id } });
      await db.update("vendors", v.id, { price_from: Math.min(...all.map((a) => a.price)), price_unit: all[0]?.unit || "" });
      m.close(); packages(el);
    };
  };
  $("[data-new]").onclick = () => edit();
  $$("[data-ed]", el).forEach((b) => (b.onclick = () => edit(list.find((p) => p.id === b.dataset.ed))));
  $$("[data-rm]", el).forEach((b) => (b.onclick = async () => { if (confirm("Delete this package?")) { await db.remove("vendor_packages", b.dataset.rm); packages(el); } }));
}

async function profile(el) {
  title("Listing");
  const k = await api.kycFor(v.id);
  actions(`<a class="de-btn" href="vendor.html?id=${v.slug}" target="_blank">${icon("eye", 16)} Preview</a>`);
  el.innerHTML = banner() + `<form class="de-grid" style="grid-template-columns:1.4fr 1fr;align-items:start" id="pf">
    <div class="de-card de-form"><h3>Business</h3><label class="de-field"><span>Business name</span><input name="business_name" required value="${esc(v.business_name)}"></label>
      <div class="de-grid g2"><label class="de-field"><span>Category</span><select name="category">${CATEGORIES.map((c) => `<option value="${c.id}" ${v.category === c.id ? "selected" : ""}>${c.label}</option>`).join("")}</select></label><label class="de-field"><span>City</span><select name="city">${CITIES.map((c) => `<option ${v.city === c ? "selected" : ""}>${c}</option>`).join("")}</select></label></div>
      <label class="de-field"><span>About</span><textarea name="about" style="min-height:140px">${esc(v.about || "")}</textarea></label>
      <div class="de-grid g2"><label class="de-field"><span>Phone</span><input name="phone" value="${esc(v.phone || "")}"></label><label class="de-field"><span>Email</span><input name="email" value="${esc(v.email || "")}"></label></div>
      <div class="de-grid g2"><label class="de-field"><span>Instagram</span><input name="instagram" value="${esc(v.instagram || "")}"></label><label class="de-field"><span>Website</span><input name="website" value="${esc(v.website || "")}"></label></div>
      <div class="de-grid g2"><label class="de-field"><span>Years in business</span><input type="number" name="years_experience" value="${v.years_experience || 0}"></label><label class="de-field"><span>Typical response time</span><select name="response_time">${["Within 1 hour", "Within 2 hours", "Within 24 hours"].map((r) => `<option ${v.response_time === r ? "selected" : ""}>${r}</option>`).join("")}</select></label></div>
      <h3 class="mt16">FAQs</h3><textarea name="faqs" placeholder="Question? | Answer (one per line)">${esc((v.faqs || []).map((f) => `${f.q} | ${f.a}`).join("\n"))}</textarea>
      <button class="de-btn primary">Save listing</button></div>
    <div class="de-col" style="gap:18px"><div class="de-card"><h3>Photos</h3><div style="height:140px;border-radius:12px;background:url('${esc(v.cover_url || "")}') center/cover var(--bg-soft)"></div><label class="de-field mt8"><span>Change cover</span><input type="file" accept="image/*" data-cover></label>
      <div class="de-row mt16" id="gl">${(v.gallery || []).map((g, i) => `<div style="position:relative;width:72px;height:72px;border-radius:9px;background:url('${esc(g)}') center/cover"><button type="button" class="de-icon-btn" data-rmg="${i}" style="position:absolute;top:2px;right:2px;width:22px;height:22px">×</button></div>`).join("")}</div><label class="de-field mt8"><span>Add photos</span><input type="file" accept="image/*" multiple data-gal></label></div>
      <div class="de-card"><h3>Payouts</h3><div class="small">${esc(k.bank_name || "No bank")} · ${k.account_number ? "••••" + esc(String(k.account_number).slice(-4)) : "—"} · ${esc(k.account_name || "")}</div>
        <div class="de-grid g2 mt8"><input name="bank_name" placeholder="Bank" value="${esc(k.bank_name || "")}"><input name="account_number" placeholder="Account number" pattern="\\d{10}" value="${esc(k.account_number || "")}"></div><input class="mt8" name="account_name" placeholder="Account name" value="${esc(k.account_name || "")}"></div>
      <div class="de-card"><h3>Verification</h3><div class="small">Status: ${statusPill(v.status)}</div><div class="small mt8">CAC: ${esc(k.cac_number || "—")} · ID: ${esc(k.id_type || "—")}</div>${v.status === "rejected" ? `<button type="button" class="de-btn sm mt16" data-resubmit>Resubmit for review</button>` : ""}</div></div></form>`;
  const up = (f) => db.uploadFile(f, "vendor-media");
  $("[data-cover]", el).onchange = async (e) => { if (e.target.files[0]) { await db.update("vendors", v.id, { cover_url: await up(e.target.files[0]) }); await reload(); profile(el); } };
  $("[data-gal]", el).onchange = async (e) => { const g = [...(v.gallery || [])]; for (const f of e.target.files) g.push(await up(f)); await db.update("vendors", v.id, { gallery: g.slice(0, 12) }); await reload(); profile(el); };
  $$("[data-rmg]", el).forEach((b) => (b.onclick = async () => { const g = [...v.gallery]; g.splice(+b.dataset.rmg, 1); await db.update("vendors", v.id, { gallery: g }); await reload(); profile(el); }));
  const rs = $("[data-resubmit]", el); if (rs) rs.onclick = async () => { await db.update("vendors", v.id, { status: "pending" }); await emit("vendor.registered", { vendor_id: v.id, business_name: v.business_name, resubmitted: true }); toast("Resubmitted for review"); await reload(); profile(el); };
  $("#pf").onsubmit = async (e) => {
    e.preventDefault(); const x = formData(e.target);
    x.faqs = String(x.faqs || "").split("\n").map((l) => l.split("|").map((s) => s.trim())).filter(([q, a]) => q && a).map(([q, a]) => ({ q, a }));
    x.years_experience = +x.years_experience || 0;
    const { bank_name, account_number, account_name, ...listing } = x;
    await api.saveKyc(v.id, { bank_name, account_number, account_name });
    await db.update("vendors", v.id, listing); await reload(); toast("Listing saved"); profile(el);
  };
}

async function messages(el, [tid]) {
  title("Messages");
  const threads = await db.list("threads", { eq: { vendor_id: v.id }, order: ["last_message_at", "desc"] });
  const cur = threads.find((t) => t.id === tid) || threads[0];
  const msgs = cur ? await db.list("messages", { eq: { thread_id: cur.id }, order: ["created_at", "asc"] }) : [];
  const who = Object.fromEntries(await Promise.all(threads.map(async (t) => [t.id, (await db.get("profiles", t.planner_profile_id))?.full_name || "Planner"])));
  el.innerHTML = threads.length ? `<div class="de-grid" style="grid-template-columns:300px 1fr"><div class="de-card pad0">${threads.map((t) => `<a href="#messages/${t.id}" style="display:block;padding:14px;border-bottom:1px solid var(--border);text-decoration:none;${t === cur ? "background:var(--bg-soft)" : ""}"><b class="small">${esc(who[t.id])}</b><div class="xs mut">${esc(t.subject || "")}</div></a>`).join("")}</div>
    <div class="de-card" style="display:flex;flex-direction:column;min-height:420px"><b>${esc(who[cur.id])}</b><div class="mut xs mb16">${esc(cur.subject || "")}</div><div style="flex:1;display:flex;flex-direction:column;gap:10px">${msgs.map((m) => `<div style="align-self:${m.sender_id === user.id ? "flex-end" : "flex-start"};max-width:75%;padding:10px 14px;border-radius:14px;background:${m.sender_id === user.id ? "var(--orange)" : "var(--bg-soft)"};color:${m.sender_id === user.id ? "#fff" : "inherit"}" class="small">${esc(m.body)}</div>`).join("")}</div>
    <form class="de-row mt16" data-send><input name="body" required placeholder="Write a message…" style="flex:1"><button class="de-btn primary">Send</button></form></div></div>` : empty("No messages yet. Planners can message you from your listing.");
  const f = $("[data-send]", el); if (f) f.onsubmit = async (e) => { e.preventDefault(); await api.sendMessage(user, cur, f.body.value); messages(el, [cur.id]); };
}

async function reviews(el) {
  title("Reviews");
  const list = await db.list("vendor_reviews", { eq: { vendor_id: v.id }, order: ["created_at", "desc"] });
  const dist = [5, 4, 3, 2, 1].map((n) => [n, list.filter((r) => r.rating === n).length]);
  el.innerHTML = `<div class="de-grid" style="grid-template-columns:280px 1fr;align-items:start"><div class="de-card center"><div style="font:700 48px Poppins">${Number(v.rating || 0).toFixed(1)}</div><div style="color:#f59e0b">★★★★★</div><div class="small muted">${list.length} reviews</div>
    <div class="mt16">${dist.map(([n, c]) => `<div class="de-row small" style="flex-wrap:nowrap"><span style="width:18px">${n}★</span><div class="de-progress" style="flex:1"><i style="width:${list.length ? (c / list.length) * 100 : 0}%"></i></div><span style="width:20px">${c}</span></div>`).join("")}</div>
    <p class="xs mut mt16">Reviews can only be left by planners who completed a booking with you.</p></div>
    <div class="de-col">${list.map((r) => `<div class="de-card flat"><div class="de-row between"><b>${esc(r.author_name)}</b><span style="color:#f59e0b">${"★".repeat(r.rating)}</span></div><p class="small muted">${esc(r.body)}</p>${r.reply ? `<div class="small" style="border-left:3px solid var(--orange);padding-left:10px"><b>Your reply:</b> ${esc(r.reply)}</div>` : `<button class="de-link small" data-reply="${r.id}">Reply publicly</button>`}</div>`).join("") || empty("No reviews yet.")}</div></div>`;
  $$("[data-reply]", el).forEach((b) => (b.onclick = async () => { const t = prompt("Your public reply"); if (t) { await db.update("vendor_reviews", b.dataset.reply, { reply: t }); reviews(el); } }));
}

async function earnings(el) {
  title("Earnings");
  const k = await api.kycFor(v.id);
  const bk = await db.list("bookings", { eq: { vendor_id: v.id } });
  const held = bk.filter((b) => b.escrow_status === "held"), rel = bk.filter((b) => b.escrow_status === "released");
  const fee = rel.reduce((s, b) => s + (b.platform_fee || 0), 0);
  el.innerHTML = `<div class="de-grid g3"><div class="de-card de-stat"><span>Held in escrow</span><b>${money(held.reduce((s, b) => s + b.deposit_amount, 0))}</b><small class="mut">${held.length} bookings</small></div>
    <div class="de-card de-stat"><span>Released to you</span><b>${money(rel.reduce((s, b) => s + b.deposit_amount, 0) - fee)}</b><small class="mut">after ${CONFIG.PLATFORM_FEE_PERCENT}% fee (${money(fee)})</small></div>
    <div class="de-card de-stat"><span>Total booked value</span><b>${moneyShort(bk.filter((b) => !["declined", "cancelled"].includes(b.status)).reduce((s, b) => s + b.amount, 0))}</b><small class="mut">balances are paid to you directly</small></div></div>
    <div class="de-table-wrap mt24"><table class="de-table"><tr><th>Client</th><th>Event date</th><th>Total</th><th>Deposit</th><th>Escrow</th><th>Payout</th></tr>${bk.filter((b) => b.escrow_status !== "none").map((b) => `<tr><td>${esc(b.client_name)}</td><td>${fmtDate(b.event_date)}</td><td>${money(b.amount)}</td><td>${money(b.deposit_amount)}</td><td>${statusPill(b.escrow_status)}</td><td>${b.escrow_status === "released" ? `${money(b.deposit_amount - (b.platform_fee || 0))} · ${fmtDate(String(b.released_at).slice(0, 10))}` : b.escrow_status === "held" ? `Releases 48h after ${fmtDate(b.event_date)}` : "—"}</td></tr>`).join("") || `<tr><td colspan="6" class="mut">No escrow payments yet.</td></tr>`}</table></div>
    <p class="small muted mt16">Payouts go to ${esc(k.bank_name || "your bank")} ${k.account_number ? "••••" + esc(String(k.account_number).slice(-4)) : ""} via Flutterwave transfer (WF-19).</p>`;
}

async function subscription(el) {
  title("Subscription");
  const sub = await db.findOne("subscriptions", { eq: { owner_id: user.id, plan: "vendor" } });
  const p = PLANS.vendor;
  el.innerHTML = `<div class="de-grid g2" style="max-width:860px"><div class="de-card"><h3>Vendor listing</h3><div style="font:700 32px Poppins">${money(p.price)}<span class="small muted">/month</span></div>
    <p class="small">Status: ${statusPill(sub?.status || "none")} ${sub?.expires_at ? `· ${sub.status === "trialing" ? "trial ends" : "renews"} ${fmtDate(sub.expires_at)}` : ""}</p>
    <div class="de-row mt16"><button class="de-btn primary" data-pay="monthly">Pay monthly · ${money(p.price)}</button><button class="de-btn" data-pay="annual">Pay annually · ${money(Math.round(p.price * 12 * 0.8))}</button></div>
    <p class="xs mut mt16">Payments by Flutterwave (card, bank transfer, USSD). Paystack is used if Flutterwave is unavailable.</p></div>
    <div class="de-card flat"><h3>Included</h3><ul class="small" style="line-height:1.9;padding-left:18px"><li>Marketplace listing with Verified badge</li><li>Unlimited booking requests and messages</li><li>Escrow-protected deposits</li><li>WhatsApp booking alerts</li><li>Performance score and reviews</li></ul></div></div>`;
  $$("[data-pay]", el).forEach((b) => (b.onclick = async () => { try { await api.startSubscription(user, "vendor", b.dataset.pay); toast("Payment received. Thank you!"); subscription(el); } catch (e) { toast(e.message, "err"); } }));
}

async function notifications(el) {
  title("Notifications");
  const list = await db.list("notifications", { eq: { user_id: user.id }, order: ["created_at", "desc"] });
  el.innerHTML = `<div class="de-card">${list.map((n) => `<a href="${esc(n.link || "#")}" class="de-row between" style="padding:12px 0;border-bottom:1px solid var(--border);text-decoration:none"><div><b class="small">${esc(n.title)}</b><div class="xs mut">${esc(n.body || "")}</div></div><span class="xs mut">${new Date(n.created_at).toLocaleString()}</span></a>`).join("") || empty("You're all caught up.")}</div>`;
  for (const n of list.filter((n) => !n.read)) await db.update("notifications", n.id, { read: true });
}
