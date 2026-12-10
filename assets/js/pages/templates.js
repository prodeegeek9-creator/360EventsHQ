// Event website template gallery (brief F22). 14 templates, live previews rendered by site-render.js.
// "Use template" → builder.html?e=<event>&tpl=<id> (an event is picked or created first).
import { db } from "../db.js";
import { $, $$, esc, params, icon, icons, modal, renderPublicNav, renderFooter, toast } from "../ui.js";
import { TEMPLATES, loadFonts } from "../templates.js";
import { renderSite } from "../site-render.js";
import { EVENT_TYPES } from "../seed.js";
import * as api from "../api.js";

const user = await renderPublicNav("templates.html");
const q = params();
const add = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const SAMPLE = {
  wedding: { title: "Wedding of Ada & Tobi", hosts: "Ada & Tobi", venue: "Eko Hotel", city: "Lagos" }, traditional: { title: "Traditional Wedding", hosts: "Amaka & Emeka", venue: "Ikoyi Club", city: "Lagos" },
  birthday: { title: "Bisi's 30th", hosts: "Bisi turns 30", venue: "Rooftop Lounge", city: "Lekki" }, corporate: { title: "Annual Partners Gala", hosts: "Zenith Partners Gala", venue: "Transcorp Hilton", city: "Abuja" },
  conference: { title: "Lagos Tech Summit", hosts: "Lagos Tech Summit", venue: "Landmark Centre", city: "Lagos" }, concert: { title: "Afrobeats Live", hosts: "Afrobeats Live", venue: "Eko Convention Centre", city: "Lagos" },
  memorial: { title: "Celebrating Mama Grace", hosts: "Mama Grace Okafor", venue: "St. Paul's Church", city: "Enugu" }, religious: { title: "Thanksgiving Service", hosts: "Family Thanksgiving", venue: "Grace Chapel", city: "Ibadan" },
  baby: { title: "Baby Zara's Naming", hosts: "Welcome, Baby Zara", venue: "Family home", city: "Abuja" }, party: { title: "Owambe Saturday", hosts: "Owambe Saturday", venue: "Harbour Point", city: "Lagos" },
};
const sampleEvent = (tpl) => { const type = tpl.types[0]; const s = SAMPLE[type] || SAMPLE.party; return { id: "preview-" + tpl.id, workspace_id: null, type, date: add(60), start_time: "14:00", guest_count: 200, ticketing_enabled: false, slug: "preview", cover_url: tpl.cover, ...s }; };

const main = document.createElement("main");
main.innerHTML = `<section style="background:linear-gradient(135deg,#fff7f0,#fff);border-bottom:1px solid var(--border)"><div class="de-wrap" style="padding:56px 28px 30px">
  <span class="de-pill amber">${TEMPLATES.length} templates</span><h1 class="de-h1 mt16">Beautiful event websites in minutes</h1>
  <p class="muted" style="font-size:17px;max-width:640px;margin-top:12px">Pick a design, edit the words and photos, publish to <b>yourevent.downtownevents.com</b>. RSVPs, tickets and QR passes flow straight into your guest list.</p></div></section>
  <div class="de-wrap"><div class="de-chips mb24" id="types"></div><div class="de-grid g3" id="grid"></div></div>`;
document.body.appendChild(main);
renderFooter();
let filter = q.type || "";
$("#types").innerHTML = [`<button class="de-chip ${!filter ? "on" : ""}" data-t="">All</button>`, ...EVENT_TYPES.filter((t) => TEMPLATES.some((x) => x.types.includes(t.id))).map((t) => `<button class="de-chip ${filter === t.id ? "on" : ""}" data-t="${t.id}">${esc(t.label)}</button>`)].join("");
$$("[data-t]").forEach((b) => (b.onclick = () => { filter = b.dataset.t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x === b)); paint(); }));
paint();
if (q.preview) preview(q.preview);

function paint() {
  loadFonts(TEMPLATES.flatMap((t) => [t.theme.headingFont]));
  $("#grid").innerHTML = TEMPLATES.filter((t) => !filter || t.types.includes(filter)).map((t) => `
    <div class="de-card pad0 hover" data-p="${t.id}">
      <div style="height:200px;position:relative;background:url('${esc(t.cover)}') center/cover,${t.theme.bg};display:flex;align-items:center;justify-content:center">
        <div style="position:absolute;inset:0;background:${t.theme.dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.18)"}"></div>
        <div style="position:relative;text-align:center;padding:16px 22px;border-radius:${t.theme.radius}px;background:${t.theme.surface}e6;color:${t.theme.text};max-width:80%">
          <div style="font:600 10px ${t.theme.bodyFont},sans-serif;letter-spacing:.24em;text-transform:uppercase;color:${t.theme.primary}">You're invited</div>
          <div style="font:700 24px '${t.theme.headingFont}',serif;margin-top:4px">${esc((SAMPLE[t.types[0]] || SAMPLE.party).hosts)}</div></div></div>
      <div class="body" style="padding:16px"><div class="de-row between"><b>${esc(t.name)}</b><span class="de-row" style="gap:4px">${[t.theme.primary, t.theme.accent, t.theme.bg].map((c) => `<i style="width:14px;height:14px;border-radius:50%;background:${c};border:1px solid var(--border)"></i>`).join("")}</span></div>
        <p class="small muted" style="margin:6px 0 12px">${esc(t.tagline)}</p>
        <div class="de-row"><button class="de-btn sm" data-p="${t.id}">${icon("eye", 15)} Preview</button><button class="de-btn sm primary" data-use="${t.id}">Use template</button></div></div></div>`).join("");
  $$("[data-p]").forEach((el) => (el.onclick = (e) => { if (e.target.closest("[data-use]")) return; e.stopPropagation(); preview(el.dataset.p); }));
  $$("[data-use]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); use(b.dataset.use); }));
  icons();
}

async function preview(id) {
  const tpl = TEMPLATES.find((t) => t.id === id); if (!tpl) return;
  const m = modal(`<div class="de-row between mb16"><div><b>${esc(tpl.name)}</b> <span class="small muted">· ${esc(tpl.tagline)}</span></div><button class="de-btn sm primary" data-use2>Use this template</button></div><div id="pv" style="border-radius:14px;overflow:hidden;max-height:72vh;overflow-y:auto;border:1px solid var(--border)"></div>`, { width: 1120 });
  await renderSite($("#pv", m.el), { event: sampleEvent(tpl), site: { id: "pv-" + tpl.id, template_id: tpl.id, theme: {}, content: null }, editing: true, ticketTypes: [] });
  $("[data-use2]", m.el).onclick = () => use(id);
}

async function use(id) {
  if (!user) return (location.href = `signup.html?next=${encodeURIComponent("templates.html?preview=" + id)}`);
  if (user.role !== "planner") return toast("Event websites are made from a planner workspace. Sign up as a planner to use templates.", "info");
  if (q.e) return go(q.e, id);
  const info = await api.workspaceFor(user);
  const evs = info ? (await db.list("events", { eq: { workspace_id: info.ws.id } })).filter((e) => e.status !== "completed") : [];
  const m = modal(`<h2 class="de-h3">Which event is this website for?</h2><div class="de-col mt16">${evs.map((e) => `<button class="de-btn" style="justify-content:space-between" data-ev="${e.id}">${esc(e.title)} <span class="small muted">${esc(e.date)}</span></button>`).join("")}
    <a class="de-btn primary" href="dashboard.html#events/new?tpl=${id}">${icon("plus", 16)} Create a new event</a></div>`);
  $$("[data-ev]", m.el).forEach((b) => (b.onclick = () => go(b.dataset.ev, id)));
}
async function go(eventId, tplId) {
  const site = await api.siteForEvent(eventId);
  if (site && site.template_id !== tplId) await db.update("event_sites", site.id, { template_id: tplId, theme: {} });
  location.href = `builder.html?e=${eventId}`;
}
