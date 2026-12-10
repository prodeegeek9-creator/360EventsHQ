// Vendor marketplace (brief F23). Filters: search, category, city, budget, rating, verified; sort.
// ?cat=<category> preselects a category; ?event=<event id> carries the planner's event through to booking.
import { db } from "../db.js";
import { $, $$, esc, params, money, icon, icons, renderPublicNav, renderFooter, toast, empty } from "../ui.js";
import { CATEGORIES, CITIES } from "../seed.js";

const user = await renderPublicNav("marketplace.html");
const q = params();
const all = (await db.list("vendors", { eq: { listed: true, status: "approved" } }));
const favs = user ? (await db.list("favorites", { eq: { user_id: user.id } })).map((f) => f.vendor_id) : [];
const ev = q.event ? await db.get("events", q.event).catch(() => null) : null;
const state = { term: q.q || "", cat: q.cat || "", city: q.city || ev?.city || "", max: "", rating: 0, verified: false, sort: "recommended" };

const main = document.createElement("main");
main.innerHTML = `
  <section style="background:linear-gradient(135deg,#0b1120,#1f2a44);color:#fff"><div class="de-wrap" style="padding:56px 28px 34px">
    ${ev ? `<div class="de-pill" style="background:rgba(255,107,0,.2);color:#ffb27a;margin-bottom:12px">Booking for: ${esc(ev.title)} · ${esc(ev.city)}</div>` : ""}
    <h1 class="de-h1">Find trusted vendors for every event</h1>
    <p style="color:#cbd5e1;font-size:17px;margin:12px 0 24px">${all.length} verified vendors across ${new Set(all.map((v) => v.city)).size} cities. Deposits held safely in escrow until your event is delivered.</p>
    <div class="de-row" style="background:#fff;border-radius:16px;padding:8px;max-width:760px;flex-wrap:nowrap">
      <div class="de-search" style="border:0;flex:1">${icon("search", 18)}<input id="term" placeholder="Photographer, caterer, venue…" value="${esc(state.term)}" style="color:var(--text)"></div>
      <select id="city" style="width:170px;border:0;background:var(--bg-soft)"><option value="">All cities</option>${CITIES.map((c) => `<option ${state.city === c ? "selected" : ""}>${c}</option>`).join("")}</select>
      <button class="de-btn primary" id="go">Search</button></div></div></section>
  <div class="de-wrap" style="padding-top:26px">
    <div class="de-chips mb24" id="cats"></div>
    <div class="de-grid" style="grid-template-columns:240px minmax(0,1fr);align-items:start">
      <aside class="de-card" style="position:sticky;top:90px"><h3>Filters</h3>
        <label class="de-field"><span>Max starting price</span><select id="max"><option value="">Any budget</option>${[50000, 100000, 250000, 500000, 1000000].map((n) => `<option value="${n}">Up to ${money(n)}</option>`).join("")}</select></label>
        <label class="de-field mt16"><span>Rating</span><select id="rating"><option value="0">Any</option><option value="4.5">4.5★ and up</option><option value="4.8">4.8★ and up</option></select></label>
        <label class="de-check mt16"><input type="checkbox" id="verified"> Verified only</label>
        ${user ? `<label class="de-check mt8"><input type="checkbox" id="favonly"> My favourites</label>` : ""}
        <hr style="border:0;border-top:1px solid var(--border);margin:18px 0"><p class="small muted">Are you a vendor?</p><a class="de-btn sm block" href="vendor-register.html">List your business</a></aside>
      <div><div class="de-row between mb16"><span class="muted small" id="count"></span><select id="sort" style="width:auto"><option value="recommended">Recommended</option><option value="rating">Top rated</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="reviews">Most reviewed</option></select></div>
        <div class="de-grid g3" id="grid"></div></div>
    </div></div>`;
document.body.appendChild(main);
renderFooter();

$("#cats").innerHTML = [`<button class="de-chip ${!state.cat ? "on" : ""}" data-c="">All</button>`, ...CATEGORIES.map((c) => `<button class="de-chip ${state.cat === c.id ? "on" : ""}" data-c="${c.id}">${icon(c.icon, 14)} ${c.label}</button>`)].join("");
$$("[data-c]").forEach((b) => (b.onclick = () => { state.cat = b.dataset.c; $$("[data-c]").forEach((x) => x.classList.toggle("on", x === b)); paint(); }));
$("#go").onclick = () => { state.term = $("#term").value; state.city = $("#city").value; paint(); };
$("#term").onkeydown = (e) => e.key === "Enter" && $("#go").click();
$("#city").onchange = () => { state.city = $("#city").value; paint(); };
$("#max").onchange = (e) => { state.max = e.target.value; paint(); };
$("#rating").onchange = (e) => { state.rating = +e.target.value; paint(); };
$("#verified").onchange = (e) => { state.verified = e.target.checked; paint(); };
$("#sort").onchange = (e) => { state.sort = e.target.value; paint(); };
const fo = $("#favonly"); if (fo) fo.onchange = paint;
paint();

function paint() {
  const t = state.term.trim().toLowerCase();
  let list = all.filter((v) =>
    (!state.cat || v.category === state.cat || (v.categories || []).includes(state.cat)) &&
    (!state.city || v.city === state.city || (v.service_areas || []).includes(state.city)) &&
    (!state.max || v.price_from <= +state.max) && (v.rating || 0) >= state.rating && (!state.verified || v.verified) &&
    (!fo?.checked || favs.includes(v.id)) &&
    (!t || [v.business_name, v.category, v.city, v.about, CATEGORIES.find((c) => c.id === v.category)?.label].some((s) => String(s || "").toLowerCase().includes(t))));
  const sorters = { recommended: (a, b) => (b.performance_score || 0) + b.rating * 10 - ((a.performance_score || 0) + a.rating * 10), rating: (a, b) => b.rating - a.rating, price_asc: (a, b) => a.price_from - b.price_from, price_desc: (a, b) => b.price_from - a.price_from, reviews: (a, b) => b.review_count - a.review_count };
  list.sort(sorters[state.sort]);
  $("#count").textContent = `${list.length} vendor${list.length === 1 ? "" : "s"}${state.city ? ` in ${state.city}` : ""}`;
  $("#grid").innerHTML = list.map((v) => {
    const cat = CATEGORIES.find((c) => c.id === v.category);
    return `<a class="de-vcard" href="vendor.html?id=${encodeURIComponent(v.slug || v.id)}${ev ? `&event=${ev.id}` : ""}">
      <div class="img" style="background-image:url('${esc(v.cover_url)}')"><span class="tag">${esc(cat?.label || v.category)}</span><button class="fav" data-fav="${v.id}" aria-label="Save">${icon("heart", 15)}</button></div>
      <div class="body"><div class="de-row between"><b>${esc(v.business_name)}</b>${v.verified ? `<span title="Verified" style="color:#2563eb">${icon("badge-check", 16)}</span>` : ""}</div>
        <div class="small muted mt8">${icon("map-pin", 13)} ${esc(v.city)} · <b style="color:var(--text)">★ ${Number(v.rating).toFixed(1)}</b> (${v.review_count})</div>
        <div class="de-row between mt16"><span class="small">From <b>${money(v.price_from)}</b>${esc(v.price_unit || "")}</span><span class="de-link small">View →</span></div></div></a>`;
  }).join("") || `<div style="grid-column:1/-1">${empty("No vendors match those filters.", `<button class="de-btn" onclick="location.search=''">Clear filters</button>`)}</div>`;
  $$("[data-fav]").forEach((b) => {
    if (favs.includes(b.dataset.fav)) b.innerHTML = icon("heart", 15).replace("<i ", '<i fill="currentColor" ');
    b.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!user) return (location.href = "login.html?next=marketplace.html");
      const id = b.dataset.fav;
      if (favs.includes(id)) { const f = await db.findOne("favorites", { eq: { user_id: user.id, vendor_id: id } }); if (f) await db.remove("favorites", f.id); favs.splice(favs.indexOf(id), 1); toast("Removed from favourites"); }
      else { await db.insert("favorites", { user_id: user.id, vendor_id: id }); favs.push(id); toast("Saved to favourites"); }
      paint();
    };
  });
  icons();
}
