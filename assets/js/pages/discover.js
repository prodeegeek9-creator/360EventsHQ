// Discover: upcoming public events (published sites), ticketed events, planners with public profiles, vendor categories.
import { db } from "../db.js";
import { $, $$, esc, money, fmtDate, icon, icons, renderPublicNav, renderFooter, empty } from "../ui.js";
import { CATEGORIES, CITIES } from "../seed.js";

await renderPublicNav("discover.html");
const [sites, events, wss] = await Promise.all([db.list("event_sites", { eq: { published: true } }), db.list("events"), db.list("workspaces", { eq: { public: true } })]);
const evById = Object.fromEntries(events.map((e) => [e.id, e]));
const pub = sites.map((s) => ({ s, e: evById[s.event_id] })).filter((x) => x.e && !["completed", "cancelled"].includes(x.e.status) && (x.e.ticketing_enabled || ["conference", "concert", "corporate", "party"].includes(x.e.type))).sort((a, b) => a.e.date.localeCompare(b.e.date));
const main = document.createElement("main");
main.innerHTML = `<section style="background:linear-gradient(135deg,#0b1120,#1f2a44);color:#fff"><div class="de-wrap" style="padding:56px 28px 40px"><h1 class="de-h1">Discover events, planners and vendors</h1><p style="color:#cbd5e1;font-size:17px;margin-top:10px">Find something to attend this weekend, or the team to plan your next celebration.</p>
  <div class="de-chips mt24" id="cities"><button class="de-chip on" data-c="">All cities</button>${CITIES.slice(0, 7).map((c) => `<button class="de-chip" data-c="${c}">${c}</button>`).join("")}</div></div></section>
  <div class="de-wrap"><h2 class="de-h3">Upcoming events</h2><div class="de-grid g3 mb24" id="evs"></div>
  <h2 class="de-h3 mt32">Event planners</h2><div class="de-grid g3 mb24" id="pls"></div>
  <h2 class="de-h3 mt32">Browse vendors by category</h2><div class="de-grid g4">${CATEGORIES.map((c) => `<a class="de-card hover de-row" style="text-decoration:none" href="marketplace.html?cat=${c.id}">${icon(c.icon, 20)} <b class="small">${c.label}</b></a>`).join("")}</div></div>`;
document.body.appendChild(main);
renderFooter();
let city = "";
$$("[data-c]").forEach((b) => (b.onclick = () => { city = b.dataset.c; $$("[data-c]").forEach((x) => x.classList.toggle("on", x === b)); paint(); }));
paint();
function paint() {
  const evs = pub.filter((x) => !city || x.e.city === city);
  $("#evs").innerHTML = evs.map(({ s, e }) => `<a class="de-vcard" href="site.html?s=${esc(s.subdomain)}"><div class="img" style="background-image:url('${esc(e.cover_url)}')"><span class="tag">${fmtDate(e.date)}</span></div><div class="body"><b>${esc(e.title)}</b><div class="small muted">${esc(e.venue)}, ${esc(e.city)}</div>${e.ticketing_enabled ? `<div class="de-row between mt16"><span class="de-pill amber">Tickets</span><span class="de-link small">Get tickets →</span></div>` : ""}</div></a>`).join("") || `<div style="grid-column:1/-1">${empty("No public events here yet.")}</div>`;
  const pl = wss.filter((w) => !city || w.city === city);
  $("#pls").innerHTML = pl.map((w) => `<a class="de-vcard" href="profile.html?u=${esc(w.slug)}"><div class="img" style="background-image:url('${esc(w.cover_url || "")}')"></div><div class="body"><b>${esc(w.name)}</b><div class="small muted">${esc(w.city || "")} · ★ ${w.rating || "New"} · ${w.events_count || 0} events</div><p class="small muted" style="margin:8px 0 0">${esc((w.bio || "").slice(0, 90))}</p></div></a>`).join("") || `<div style="grid-column:1/-1">${empty("No planners listed here yet.")}</div>`;
  icons();
}
