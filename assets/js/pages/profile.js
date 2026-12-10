// Planner public profile (brief F04). URL: profile.html?u=<workspace slug>. Inquiry form → api.profileInquiry → lead (F02).
import { db } from "../db.js";
import { $, esc, params, money, fmtDate, icon, icons, toast, renderPublicNav, renderFooter, empty, formData } from "../ui.js";
import { EVENT_TYPES } from "../seed.js";
import * as api from "../api.js";

await renderPublicNav("discover.html");
const q = params();
const ws = q.u ? await db.findOne("workspaces", { eq: { slug: q.u } }) : null;
const main = document.createElement("main"); document.body.appendChild(main);
if (!ws || ws.public === false) main.innerHTML = `<div class="de-wrap">${empty("Planner not found.", `<a class="de-btn" href="discover.html">Find planners</a>`)}</div>`;
else {
  document.title = `${ws.name} – Event planner in ${ws.city}`;
  const evs = (await db.list("events", { eq: { workspace_id: ws.id, status: "completed" } }));
  const fb = (await db.list("feedback", { eq: { workspace_id: ws.id, testimonial: true } }));
  main.innerHTML = `<div style="height:280px;background:linear-gradient(180deg,rgba(11,17,32,.15),rgba(11,17,32,.8)),url('${esc(ws.cover_url || "")}') center/cover,#0b1120"></div>
  <div class="de-wrap" style="margin-top:-90px;position:relative"><div class="de-card" style="padding:28px"><div class="de-row between top"><div class="de-row"><div class="de-avatar" style="width:84px;height:84px;font-size:30px">${esc(ws.name.split(" ").map((s) => s[0]).slice(0, 2).join(""))}</div><div><h1 class="de-h2">${esc(ws.name)}</h1><div class="muted small mt8">${icon("map-pin", 14)} ${esc(ws.city || "")} · ★ ${ws.rating || "New"} · ${ws.events_count || evs.length} events · ${ws.years_experience || "—"} yrs</div><div class="de-chips mt8">${(ws.specialties || []).map((s) => `<span class="de-pill gray">${esc(s)}</span>`).join("")}</div></div></div>
    <div class="de-row"><a class="de-btn primary" href="#inquire">Request a quote</a>${ws.phone ? `<a class="de-btn" target="_blank" href="https://wa.me/${esc(String(ws.phone).replace(/\D/g, ""))}">${icon("message-circle", 16)} WhatsApp</a>` : ""}</div></div>
    <p class="muted mt24" style="font-size:16px;line-height:1.7;max-width:780px">${esc(ws.bio || "")}</p></div>
    ${(ws.packages || []).length ? `<h2 class="de-h3 mt32">Packages</h2><div class="de-grid g3">${ws.packages.map((p) => `<div class="de-card"><b>${esc(p.name)}</b><div style="font:700 22px Poppins;margin:8px 0">from ${money(p.price)}</div><p class="small muted">${esc(p.desc || "")}</p></div>`).join("")}</div>` : ""}
    ${fb.length ? `<h2 class="de-h3 mt32">What clients say</h2><div class="de-grid g2">${fb.map((f) => `<div class="de-card"><div style="color:#f59e0b">${"★".repeat(f.rating)}</div><p style="font-size:16px">“${esc(f.comment)}”</p><b class="small">${esc(f.respondent_name)}</b></div>`).join("")}</div>` : ""}
    <div class="de-grid mt32" style="grid-template-columns:1fr 1.2fr;align-items:start" id="inquire"><div><h2 class="de-h3">Plan your event with ${esc(ws.name)}</h2><p class="muted">Tell us about your event. You'll get a reply on WhatsApp, usually the same day.</p></div>
    <form class="de-card de-form" id="f"><div class="de-grid g2"><label class="de-field"><span>Your name</span><input name="full_name" required></label><label class="de-field"><span>WhatsApp</span><input name="phone" type="tel" required></label></div>
      <label class="de-field"><span>Email</span><input name="email" type="email"></label>
      <div class="de-grid g3"><label class="de-field"><span>Event type</span><select name="event_type">${EVENT_TYPES.map((t) => `<option>${esc(t.label)}</option>`).join("")}</select></label><label class="de-field"><span>Date</span><input name="event_date" type="date"></label><label class="de-field"><span>Guests</span><input name="guest_count" type="number"></label></div>
      <label class="de-field"><span>Budget</span><select name="budget_range"><option>Under ₦2M</option><option>₦2M–₦5M</option><option>₦5M–₦10M</option><option>₦10M+</option></select></label>
      <label class="de-field"><span>Tell us more</span><textarea name="notes"></textarea></label><button class="de-btn primary lg">Send inquiry</button></form></div></div>`;
  renderFooter(); icons();
  $("#f").onsubmit = async (e) => { e.preventDefault(); try { await api.profileInquiry(ws.id, formData(e.target)); e.target.outerHTML = `<div class="de-card center"><div style="font-size:40px">✅</div><h3>Inquiry sent</h3><p class="muted">${esc(ws.name)} will contact you shortly.</p></div>`; } catch (err) { toast(err.message, "err"); } };
}
