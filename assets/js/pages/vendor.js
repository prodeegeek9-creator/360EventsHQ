// Public vendor profile (brief F23): gallery, about, packages, availability, reviews, FAQs, booking request.
// URL: vendor.html?id=<slug or id>[&event=<planner event id>]
// Booking → api.requestBooking → bookings + threads + event_vendors (if an event is chosen) → WF-17.
import { db } from "../db.js";
import { $, $$, esc, params, money, fmtDate, icon, icons, renderPublicNav, renderFooter, toast, modal, formData, empty } from "../ui.js";
import { CATEGORIES } from "../seed.js";
import { CONFIG } from "../config.js";
import * as api from "../api.js";

const user = await renderPublicNav("marketplace.html");
const q = params();
let v = (await db.findOne("vendors", { eq: { slug: q.id || "" } })) || (q.id ? await db.get("vendors", q.id) : null);
const main = document.createElement("main");
document.body.appendChild(main);

if (!v || (!v.listed && v.owner_id !== user?.id)) {
  main.innerHTML = `<div class="de-wrap">${empty("This vendor isn't available.", `<a class="de-btn primary" href="marketplace.html">Browse the marketplace</a>`)}</div>`;
} else {
  const isOwner = user && v.owner_id === user.id;
  const [pkgs, reviews, avail] = await Promise.all([db.list("vendor_packages", { eq: { vendor_id: v.id } }), db.list("vendor_reviews", { eq: { vendor_id: v.id }, order: ["created_at", "desc"] }), db.list("vendor_availability", { eq: { vendor_id: v.id } })]);
  const cat = CATEGORIES.find((c) => c.id === v.category);
  const myCompleted = user ? (await db.list("bookings", { eq: { vendor_id: v.id, requester_id: user.id, status: "completed" } })).filter((b) => !reviews.some((r) => r.booking_id === b.id)) : [];
  const similar = (await db.list("vendors", { eq: { listed: true, status: "approved", category: v.category } })).filter((x) => x.id !== v.id).slice(0, 3);
  document.title = `${v.business_name} – ${CONFIG.BRAND}`;
  const gal = (v.gallery || []).length ? v.gallery : [v.cover_url];
  main.innerHTML = `
  ${v.status !== "approved" ? `<div style="background:#fef3c7;color:#92400e;padding:10px 28px;font-size:14px;text-align:center">${isOwner ? "Preview: your listing is " + esc(v.status) + ". Planners will see it once it's approved." : "This listing is not live yet."}</div>` : ""}
  <div class="de-wrap" style="padding-top:24px">
    <a class="de-link small" href="marketplace.html${q.event ? `?event=${q.event}` : ""}">${icon("arrow-left", 14)} Back to marketplace</a>
    <div class="de-grid mt16" style="grid-template-columns:2fr 1fr 1fr;grid-template-rows:180px 180px;gap:10px;border-radius:18px;overflow:hidden">
      ${gal.slice(0, 5).map((g, i) => `<div data-img="${i}" style="cursor:zoom-in;background:url('${esc(g)}') center/cover var(--bg-soft);${i === 0 ? "grid-row:1/3" : ""}"></div>`).join("")}
    </div>
    <div class="de-grid mt24" style="grid-template-columns:minmax(0,1.7fr) minmax(300px,1fr);align-items:start;gap:28px">
      <div>
        <div class="de-row"><span class="de-pill gray">${icon(cat?.icon || "store", 12)} ${esc(cat?.label || v.category)}</span>${v.verified ? `<span class="de-pill blue">${icon("badge-check", 12)} Verified</span>` : ""}</div>
        <h1 class="de-h1 mt8">${esc(v.business_name)}</h1>
        <div class="de-row muted mt8">${icon("map-pin", 15)} ${esc(v.city)}${(v.service_areas || []).length ? ` · also ${esc(v.service_areas.join(", "))}` : ""} · <b style="color:var(--text)">★ ${Number(v.rating || 0).toFixed(1)}</b> (${v.review_count} reviews)</div>
        <div class="de-grid g4 mt24">${[["Experience", `${v.years_experience || 0} yrs`], ["Events done", v.events_completed || 0], ["Responds", v.response_time || "—"], ["Score", v.performance_score ? `${v.performance_score}/100` : "New"]].map(([l, n]) => `<div class="de-card flat de-stat"><span>${l}</span><b style="font-size:18px">${esc(n)}</b></div>`).join("")}</div>
        <h2 class="de-h3 mt32">About</h2><p class="muted" style="line-height:1.7;white-space:pre-line">${esc(v.about || "")}</p>
        ${v.capacity ? `<p class="small"><b>Capacity:</b> ${v.capacity} guests${(v.facilities || []).length ? ` · <b>Facilities:</b> ${esc(v.facilities.join(", "))}` : ""}</p>` : ""}
        <h2 class="de-h3 mt32">Packages</h2>
        <div class="de-grid g3">${pkgs.map((p) => `<div class="de-card ${p.popular ? "" : "flat"}" style="${p.popular ? "border:2px solid var(--orange)" : ""}">${p.popular ? `<span class="de-pill amber mb8">Most booked</span>` : ""}<b>${esc(p.name)}</b><div style="font:700 22px Poppins;margin:8px 0">${money(p.price)}<span class="small muted">${esc(p.unit || "")}</span></div><p class="small muted">${esc(p.description || "")}</p>
          <ul class="small" style="padding-left:18px;line-height:1.8">${(p.features || []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul><button class="de-btn ${p.popular ? "primary" : ""} block sm" data-book="${p.id}">Request to book</button></div>`).join("") || `<p class="muted">No packages yet.</p>`}</div>
        <h2 class="de-h3 mt32">Reviews</h2>
        ${myCompleted.length ? `<form class="de-card flat de-form mb16" id="rev"><b>How was ${esc(v.business_name)}?</b><div class="de-row" id="stars">${[1, 2, 3, 4, 5].map((n) => `<label style="cursor:pointer;font-size:24px"><input type="radio" name="rating" value="${n}" hidden ${n === 5 ? "checked" : ""}>★</label>`).join("")}</div><textarea name="body" required placeholder="Tell other planners about your experience"></textarea><input type="hidden" name="booking_id" value="${myCompleted[0].id}"><button class="de-btn primary">Post review</button></form>` : ""}
        <div class="de-col">${reviews.map((r) => `<div class="de-card flat"><div class="de-row between"><b>${esc(r.author_name)}</b><span style="color:#f59e0b">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span></div><p class="small muted" style="margin:8px 0 0">${esc(r.body)}</p><div class="xs mut mt8">${fmtDate(String(r.created_at).slice(0, 10))}</div></div>`).join("") || `<p class="muted">No reviews yet. Be the first to book!</p>`}</div>
        ${(v.faqs || []).length ? `<h2 class="de-h3 mt32">FAQs</h2>${v.faqs.map((f) => `<details class="de-card flat mb8"><summary class="b" style="cursor:pointer">${esc(f.q)}</summary><p class="small muted">${esc(f.a)}</p></details>`).join("")}` : ""}
      </div>
      <aside class="de-card" style="position:sticky;top:90px">
        <div class="small muted">Starting from</div><div style="font:700 30px Poppins">${money(v.price_from)}<span class="small muted">${esc(v.price_unit || "")}</span></div>
        <label class="de-field mt16"><span>Check a date</span><input type="date" id="date" min="${api.today()}"></label><div id="avail" class="small mt8"></div>
        <button class="de-btn primary lg block mt16" data-book="${pkgs.find((p) => p.popular)?.id || pkgs[0]?.id || ""}">Request to book</button>
        <button class="de-btn block mt8" id="ask">${icon("message-circle", 16)} Ask a question</button>
        <div class="de-card flat mt16 small" style="background:var(--bg-soft)">${icon("shield-check", 15)} <b>Escrow protection.</b> Your ${CONFIG.BOOKING_DEPOSIT_PERCENT}% deposit is held by ${CONFIG.BRAND} and released to the vendor only after your event.</div>
        ${isOwner ? `<a class="de-btn block mt16" href="vendor-dashboard.html#profile">${icon("pencil", 15)} Edit my listing</a>` : ""}
      </aside>
    </div>
    ${similar.length ? `<h2 class="de-h3 mt32">Similar vendors</h2><div class="de-grid g3">${similar.map((s) => `<a class="de-vcard" href="vendor.html?id=${s.slug}${q.event ? `&event=${q.event}` : ""}"><div class="img" style="background-image:url('${esc(s.cover_url)}')"></div><div class="body"><b>${esc(s.business_name)}</b><div class="small muted">${esc(s.city)} · ★ ${s.rating} · from ${money(s.price_from)}</div></div></a>`).join("")}</div>` : ""}
  </div>`;
  renderFooter();
  icons();

  const booked = new Set(avail.filter((a) => a.status !== "available").map((a) => a.date));
  $("#date").onchange = (e) => { const d = e.target.value; $("#avail").innerHTML = !d ? "" : booked.has(d) ? `<span style="color:var(--bad)">✗ Already booked on ${fmtDate(d)}. Try another date.</span>` : `<span style="color:var(--ok)">✓ Available on ${fmtDate(d)}</span>`; };
  $$("[data-img]").forEach((el) => (el.onclick = () => modal(`<img src="${esc(gal[+el.dataset.img])}" style="width:100%;border-radius:12px">`, { width: 900 })));
  $$("[data-book]").forEach((b) => (b.onclick = () => book(b.dataset.book)));
  $("#ask").onclick = ask;
  const rev = $("#rev");
  if (rev) {
    const paintStars = () => { const n = +rev.rating.value; $$("#stars label").forEach((l, i) => (l.style.color = i < n ? "#f59e0b" : "#cbd5e1")); };
    $$("#stars input").forEach((i) => (i.onchange = paintStars)); paintStars();
    rev.onsubmit = async (e) => { e.preventDefault(); await api.addReview(user, v.id, formData(rev)); toast("Thanks for your review!"); location.reload(); };
  }

  async function book(pkgId) {
    if (!user) return (location.href = `login.html?next=${encodeURIComponent(`vendor.html?id=${v.slug}${q.event ? `&event=${q.event}` : ""}`)}`);
    if (isOwner) return toast("You can't book your own listing", "info");
    if (v.status !== "approved") return toast("This vendor isn't live yet", "info");
    const info = user.role === "planner" ? await api.workspaceFor(user) : null;
    const events = info ? (await db.list("events", { eq: { workspace_id: info.ws.id } })).filter((e) => !["completed", "cancelled"].includes(e.status)) : [];
    const m = modal(`<h2 class="de-h3">Request to book ${esc(v.business_name)}</h2><p class="small muted mb16">No payment now. If ${esc(v.business_name)} accepts, you'll pay a ${CONFIG.BOOKING_DEPOSIT_PERCENT}% deposit into escrow to secure the date.</p>
      <form class="de-form" id="bk"><label class="de-field"><span>Package</span><select name="pkg">${pkgs.map((p) => `<option value="${p.id}" ${p.id === pkgId ? "selected" : ""}>${esc(p.name)} — ${money(p.price)}${esc(p.unit || "")}</option>`).join("")}</select></label>
      ${events.length ? `<label class="de-field"><span>For which event?</span><select name="event_id"><option value="">Not linked to an event</option>${events.map((e) => `<option value="${e.id}" data-date="${e.date}" data-g="${e.guest_count}" ${e.id === q.event ? "selected" : ""}>${esc(e.title)} · ${fmtDate(e.date)}</option>`).join("")}</select><small>Linked bookings appear on the event's vendor board and budget.</small></label>` : ""}
      <div class="de-grid g2"><label class="de-field"><span>Event date</span><input type="date" name="event_date" required min="${api.today()}" value="${$("#date").value || ""}"></label><label class="de-field"><span>Guests</span><input type="number" name="guests" min="1" value="100"></label></div>
      <label class="de-field"><span>Message to vendor</span><textarea name="notes" placeholder="Venue, timings, style, anything they should know"></textarea></label>
      <div class="de-paybox"><span class="small">Estimated total</span><b id="tot"></b></div><button class="de-btn primary block">Send request</button></form>`);
    const f = m.el.querySelector("#bk");
    const calc = () => { const p = pkgs.find((x) => x.id === f.pkg.value); const t = p.price * (p.unit === "/plate" || p.unit === "/guest" ? Math.max(1, +f.guests.value || 1) : 1); m.el.querySelector("#tot").textContent = `${money(t)} · deposit ${money(Math.round((t * CONFIG.BOOKING_DEPOSIT_PERCENT) / 100))}`; };
    if (f.event_id) f.event_id.onchange = () => { const o = f.event_id.selectedOptions[0]; if (o.dataset.date) { f.event_date.value = o.dataset.date; f.guests.value = o.dataset.g; calc(); } };
    if (f.event_id?.value) f.event_id.onchange();
    f.pkg.onchange = f.guests.oninput = calc; calc();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const x = formData(f);
      if (booked.has(x.event_date)) return toast("That date is already booked for this vendor", "err");
      await api.requestBooking(user, { vendor: v, pkg: pkgs.find((p) => p.id === x.pkg), event_id: x.event_id || null, event_date: x.event_date, notes: x.notes, guests: x.guests });
      m.close();
      modal(`<div class="center"><div style="font-size:44px">📨</div><h2 class="de-h3">Request sent</h2><p class="muted">${esc(v.business_name)} has been notified on WhatsApp and email. Most vendors reply within ${esc(v.response_time || "24 hours").toLowerCase()}.</p>
        <a class="de-btn primary" href="${user.role === "planner" ? (x.event_id ? `dashboard.html#event/${x.event_id}/vendors` : "dashboard.html#messages") : "account.html#bookings"}">Track this booking</a></div>`);
    };
  }
  async function ask() {
    if (!user) return (location.href = `login.html?next=${encodeURIComponent(`vendor.html?id=${v.slug}`)}`);
    const m = modal(`<h2 class="de-h3">Message ${esc(v.business_name)}</h2><form class="de-form mt16" id="am"><textarea name="body" required placeholder="Hi! Are you available on…"></textarea><button class="de-btn primary">Send</button></form>`);
    m.el.querySelector("#am").onsubmit = async (e) => {
      e.preventDefault();
      let th = await db.findOne("threads", { eq: { vendor_id: v.id, planner_profile_id: user.id, booking_id: null } });
      if (!th) th = await db.insert("threads", { vendor_id: v.id, planner_profile_id: user.id, vendor_profile_id: v.owner_id, booking_id: null, subject: "Enquiry", last_message_at: new Date().toISOString() });
      await api.sendMessage(user, th, e.target.body.value);
      m.close(); toast("Message sent. You'll be notified when they reply.");
    };
  }
}
