// Ticket checkout (brief ticketing). URL: tickets.html?e=<event slug>[&t=<ticket type id>]
// Pays with Flutterwave (Paystack fallback) via payments.js → api.buyTickets → orders + tickets → WF-18 delivery.
import { db } from "../db.js";
import { $, $$, esc, params, money, fmtDate, icon, icons, qrSvg, toast, renderPublicNav, renderFooter, empty, formData } from "../ui.js";
import * as api from "../api.js";

const user = await renderPublicNav("tickets.html");
const q = params();
const main = document.createElement("main");
document.body.appendChild(main);
const ev = q.e ? await db.findOne("events", { eq: { slug: q.e } }) : null;

if (!ev) {
  const evs = (await db.list("events", { eq: { ticketing_enabled: true } })).filter((e) => e.status !== "completed" && e.status !== "cancelled");
  main.innerHTML = `<div class="de-wrap"><h1 class="de-h1">Events with tickets</h1><p class="muted mt8 mb24">Buy securely with card, bank transfer or USSD. Your QR ticket arrives on WhatsApp and email.</p>
    <div class="de-grid g3">${evs.map((e) => `<a class="de-vcard" href="tickets.html?e=${esc(e.slug)}"><div class="img" style="background-image:url('${esc(e.cover_url)}')"></div><div class="body"><b>${esc(e.title)}</b><div class="small muted">${fmtDate(e.date)} · ${esc(e.city)}</div></div></a>`).join("") || empty("No ticketed events right now.")}</div></div>`;
} else if (!ev.ticketing_enabled) {
  main.innerHTML = `<div class="de-wrap">${empty("Tickets aren't on sale for this event.", `<a class="de-btn" href="site.html?s=${esc(ev.slug)}">Event website</a>`)}</div>`;
} else {
  const types = await db.list("ticket_types", { eq: { event_id: ev.id } });
  const site = await api.siteForEvent(ev.id);
  const cart = Object.fromEntries(types.map((t) => [t.id, t.id === q.t ? 1 : 0]));
  main.innerHTML = `<div style="height:240px;background:linear-gradient(180deg,rgba(11,17,32,.2),rgba(11,17,32,.85)),url('${esc(ev.cover_url)}') center/cover,#0b1120;display:flex;align-items:flex-end"><div class="de-wrap" style="padding:28px;color:#fff;width:100%"><h1 class="de-h1">${esc(ev.title)}</h1><p style="color:#cbd5e1">${fmtDate(ev.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${esc(ev.start_time || "")} · ${esc(ev.venue)}, ${esc(ev.city)}</p></div></div>
    <div class="de-wrap"><div class="de-grid" style="grid-template-columns:minmax(0,1.4fr) minmax(300px,1fr);align-items:start" id="wrap">
      <div><h2 class="de-h3">Choose tickets</h2><div class="de-col" id="types"></div>${site?.published ? `<p class="small mt16"><a class="de-link" href="site.html?s=${esc(site.subdomain)}">${icon("globe", 14)} Event website, agenda and venue</a></p>` : ""}</div>
      <form class="de-card de-form" id="buy" style="position:sticky;top:90px"><h3>Your details</h3>
        <label class="de-field"><span>Full name</span><input name="name" required value="${esc(user?.full_name || "")}"></label>
        <label class="de-field"><span>Email</span><input name="email" type="email" required value="${esc(user?.email || "")}"></label>
        <label class="de-field"><span>WhatsApp</span><input name="phone" type="tel" placeholder="+234…" value="${esc(user?.phone || "")}"><small>We'll send your QR tickets here.</small></label>
        <div class="de-paybox"><span class="small" id="cnt">0 tickets</span><b id="tot">₦0</b></div>
        <button class="de-btn primary lg block" id="paybtn" disabled>Pay securely</button><p class="xs mut center">Card · Bank transfer · USSD · Powered by Flutterwave</p></form></div></div>`;
  const paint = () => {
    $("#types").innerHTML = types.map((t) => { const left = t.quantity - t.sold; return `<div class="de-card de-row between"><div><b>${esc(t.name)}</b><div class="small muted">${t.price ? money(t.price) : "Free"} · ${left > 0 ? `${left} left` : "Sold out"}</div></div>
      ${left > 0 ? `<div class="de-row"><button type="button" class="de-icon-btn" data-m="${t.id}">−</button><b style="min-width:22px;text-align:center">${cart[t.id]}</b><button type="button" class="de-icon-btn" data-p="${t.id}">+</button></div>` : `<span class="de-pill red">Sold out</span>`}</div>`; }).join("");
    const n = Object.values(cart).reduce((s, x) => s + x, 0), tot = types.reduce((s, t) => s + t.price * cart[t.id], 0);
    $("#cnt").textContent = `${n} ticket${n === 1 ? "" : "s"}`; $("#tot").textContent = money(tot); $("#paybtn").disabled = !n; $("#paybtn").textContent = tot ? `Pay ${money(tot)}` : "Get free tickets";
    $$("[data-m]").forEach((b) => (b.onclick = () => { cart[b.dataset.m] = Math.max(0, cart[b.dataset.m] - 1); paint(); }));
    $$("[data-p]").forEach((b) => (b.onclick = () => { const t = types.find((x) => x.id === b.dataset.p); cart[t.id] = Math.min(t.quantity - t.sold, 10, cart[t.id] + 1); paint(); }));
  };
  paint();
  $("#buy").onsubmit = async (e) => {
    e.preventDefault(); $("#paybtn").disabled = true;
    try {
      const { tickets } = await api.buyTickets(ev, cart, formData(e.target));
      $("#wrap").innerHTML = `<div style="grid-column:1/-1" class="center"><div style="font-size:44px">🎟️</div><h2 class="de-h2">You're going!</h2><p class="muted">We've sent ${tickets.length} ticket${tickets.length > 1 ? "s" : ""} to your WhatsApp and email.</p>
        <div class="de-grid g3 mt24">${tickets.map((t) => `<a class="de-card center" href="ticket.html?code=${esc(t.code)}" style="text-decoration:none"><div style="width:150px;margin:0 auto">${qrSvg(t.code)}</div><b>${esc(t.seat)}</b><div class="small muted"><code>${esc(t.code)}</code></div></a>`).join("")}</div></div>`;
    } catch (err) { toast(err.message, "err"); $("#paybtn").disabled = false; }
  };
}
renderFooter();
