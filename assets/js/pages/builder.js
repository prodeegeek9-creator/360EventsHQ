// Event website builder (brief F22). URL: builder.html?e=<event id>
// Left: Template / Content / Sections / Style / Publish panels. Right: live canvas (site-render.js, editing mode).
// Saves to event_sites {template_id, theme, content, subdomain, published}; public URL site.html?s=<subdomain>
// (production: https://<subdomain>.downtownevents.com via the Cloudflare Pages wildcard route).
import { db } from "../db.js";
import { CONFIG } from "../config.js";
import { $, $$, esc, params, icon, icons, toast, logo, requireUser, slugify, siteUrl, empty, qrSvg, modal } from "../ui.js";
import { TEMPLATES, FONTS, SECTION_TYPES, getTemplate, defaultContent, loadFonts } from "../templates.js";
import { renderSite, themeOf } from "../site-render.js";
import * as api from "../api.js";

const user = await requireUser(["planner", "admin"]);
const q = params();
const info = user && (await api.workspaceFor(user));
document.body.classList.add("de-app");

if (user && !q.e) {
  const evs = info ? await db.list("events", { eq: { workspace_id: info.ws.id }, order: ["date", "asc"] }) : [];
  document.body.innerHTML = `<div class="de-wrap" style="max-width:720px"><div class="mb24">${logo()}</div><h1 class="de-h2">Which event's website?</h1><div class="de-col mt24">${evs.map((e) => `<a class="de-card hover de-row between" style="text-decoration:none" href="builder.html?e=${e.id}"><b>${esc(e.title)}</b><span class="small muted">${esc(e.date)}</span></a>`).join("") || empty("Create an event first.", `<a class="de-btn primary" href="dashboard.html#events/new">New event</a>`)}</div></div>`;
} else if (user) start();

async function start() {
  const ev = await db.get("events", q.e);
  if (!ev || (info && ev.workspace_id !== info.ws.id && user.role !== "admin")) { document.body.innerHTML = `<div class="de-wrap">${empty("Event not found.", `<a class="de-btn" href="dashboard.html#events">Back</a>`)}</div>`; return; }
  let site = await api.siteForEvent(ev.id);
  if (!site) site = await db.insert("event_sites", { event_id: ev.id, workspace_id: ev.workspace_id, template_id: q.tpl || "classic-romance", subdomain: ev.slug, published: false, theme: {}, content: null });
  if (q.tpl && site.template_id !== q.tpl) site = await db.update("event_sites", site.id, { template_id: q.tpl, theme: {} });
  let content = site.content ? structuredClone(site.content) : defaultContent(getTemplate(site.template_id), ev);
  let theme = { ...(site.theme || {}) };
  let dirty = false, panel = "content";
  const ticketTypes = await db.list("ticket_types", { eq: { event_id: ev.id } });

  document.body.innerHTML = `
  <div style="display:grid;grid-template-columns:380px 1fr;height:100vh">
    <aside style="background:#fff;border-right:1px solid var(--border);display:flex;flex-direction:column;min-height:0">
      <div class="de-row between" style="padding:14px 16px;border-bottom:1px solid var(--border)"><a class="de-link small" href="dashboard.html#event/${ev.id}/website">${icon("arrow-left", 14)} ${esc(ev.title)}</a><span id="saved" class="xs mut">Saved</span></div>
      <div class="de-tabs" style="padding:0 10px;margin:0">${[["template", "Template"], ["content", "Content"], ["sections", "Sections"], ["style", "Style"], ["publish", "Publish"]].map(([k, l]) => `<button data-panel="${k}">${l}</button>`).join("")}</div>
      <div id="panel" style="padding:16px;overflow-y:auto;flex:1"></div>
      <div class="de-row" style="padding:12px 16px;border-top:1px solid var(--border)"><button class="de-btn primary" id="save">${icon("save", 15)} Save</button><a class="de-btn" target="_blank" id="viewlive" href="site.html?s=${esc(site.subdomain)}">${icon("external-link", 15)} View site</a></div>
    </aside>
    <main style="overflow:auto;background:#e2e8f0;padding:18px;min-width:0"><div class="de-row between mb8"><div class="de-chips"><button class="de-chip on" data-w="100%">${icon("monitor", 14)} Desktop</button><button class="de-chip" data-w="390px">${icon("smartphone", 14)} Mobile</button></div><span class="xs mut">Click a section on the canvas to edit it</span></div>
      <div id="frame" style="margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 20px 60px -30px rgba(0,0,0,.4);transition:width .25s;width:100%"><div id="canvas"></div></div></main>
  </div>
  <style>.de-site.editing [data-sec]{position:relative;cursor:pointer}.de-site.editing [data-sec]:hover{outline:2px dashed var(--orange);outline-offset:-2px}.de-site.editing [data-sec]:hover::after{content:attr(data-label);position:absolute;top:8px;left:8px;background:var(--orange);color:#fff;font:600 11px Inter;padding:4px 8px;border-radius:6px;z-index:5}
  .bld-list textarea{min-height:90px;font-size:13px}.bld-sec{display:flex;align-items:center;gap:8px;padding:9px 10px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;background:#fff}</style>`;
  icons();

  const draw = async () => {
    const t = getTemplate(site.template_id);
    await renderSite($("#canvas"), { event: ev, site: { ...site, content, theme }, editing: true, ticketTypes });
    $$("#canvas [data-sec]").forEach((s) => (s.onclick = (e) => { e.preventDefault(); panel = "content"; showPanel(s.dataset.sec); }));
    $$("#canvas a").forEach((a) => a.addEventListener("click", (e) => e.preventDefault()));
    loadFonts([theme.headingFont || t.theme.headingFont, theme.bodyFont || t.theme.bodyFont]);
  };
  const touch = () => { dirty = true; $("#saved").textContent = "Unsaved changes"; clearTimeout(touch.t); touch.t = setTimeout(draw, 250); };
  const save = async () => { site = await db.update("event_sites", site.id, { content, theme, template_id: site.template_id }); dirty = false; $("#saved").textContent = "Saved ✓"; };
  $("#save").onclick = () => save().then(() => toast("Website saved"));
  addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  setInterval(() => dirty && save(), 20000);
  $$("[data-w]").forEach((b) => (b.onclick = () => { $("#frame").style.width = b.dataset.w; $$("[data-w]").forEach((x) => x.classList.toggle("on", x === b)); }));
  $$("[data-panel]").forEach((b) => (b.onclick = () => { panel = b.dataset.panel; showPanel(); }));

  const lines = (arr, keys) => (arr || []).map((r) => keys.map((k) => r[k] || "").join(" | ")).join("\n");
  const parse = (txt, keys) => txt.split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((p) => p[0]).map((p) => Object.fromEntries(keys.map((k, i) => [k, p[i] || ""])));
  const up = async (file) => (db.mode === "demo" && file.size > 4e5 ? await shrink(file) : await db.uploadFile(file, "event-media"));

  function showPanel(focus) {
    $$("[data-panel]").forEach((b) => b.classList.toggle("on", b.dataset.panel === panel));
    const P = $("#panel");
    const t = getTemplate(site.template_id);
    if (panel === "template") {
      P.innerHTML = `<p class="small muted mb16">Switching keeps your text and photos. Colours and fonts reset to the new template.</p><div class="de-grid g2">${TEMPLATES.map((x) => `<button class="de-card flat pad0" data-tpl="${x.id}" style="cursor:pointer;text-align:left;${x.id === site.template_id ? "outline:2px solid var(--orange)" : ""}"><div style="height:70px;background:url('${x.cover.replace("w=1600", "w=400")}') center/cover,${x.theme.primary}"></div><div style="padding:8px"><b class="xs">${esc(x.name)}</b></div></button>`).join("")}</div>`;
      $$("[data-tpl]", P).forEach((b) => (b.onclick = () => { site.template_id = b.dataset.tpl; theme = {}; const nt = getTemplate(site.template_id); const have = new Set(content.sections.map((s) => s.type)); nt.sections.forEach((s) => !have.has(s.type) && content.sections.push({ ...s })); touch(); showPanel(); }));
    } else if (panel === "content") {
      const f = (k, label, type = "input", hint = "") => `<label class="de-field mb16" data-f="${k}"><span>${label}</span>${type === "textarea" ? `<textarea data-k="${k}">${esc(content[k] || "")}</textarea>` : `<input data-k="${k}" value="${esc(content[k] || "")}">`}${hint ? `<small>${hint}</small>` : ""}</label>`;
      const L = (k, label, keys) => `<label class="de-field mb16 bld-list" data-f="${k}"><span>${label}</span><textarea data-l="${k}" data-keys="${keys.join(",")}">${esc(lines(content[k], keys))}</textarea><small>One per line: ${keys.join(" | ")}</small></label>`;
      P.innerHTML = `<div data-f="hero">${f("headline", "Headline")}${f("names", "Names / title")}<div class="de-field mb16"><span>Hero photo</span><input type="file" accept="image/*" data-up="hero_image"><small>${content.hero_image ? "Custom photo set · <button class='de-link xs' data-clr='hero_image'>use event cover</button>" : "Using the event cover photo"}</small></div></div>
        ${f("story", "Story / about", "textarea")}${L("schedule", "Schedule", ["time", "title", "place"])}${L("speakers", "Speakers / hosts", ["name", "role"])}
        <div class="de-field mb16" data-f="gallery"><span>Gallery</span><input type="file" accept="image/*" multiple data-gal><div class="de-row mt8">${(content.gallery || []).map((g, i) => `<span style="position:relative;width:54px;height:54px;border-radius:8px;background:url('${esc(g)}') center/cover"><button class="de-icon-btn" data-rmg="${i}" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;font-size:12px">×</button></span>`).join("")}</div></div>
        ${f("dresscode", "Dress code", "textarea")}${L("hotels", "Hotels & travel", ["name", "note"])}${L("faq", "FAQ", ["q", "a"])}
        <div data-f="registry">${f("registry_url", "Gift registry / account link", "input", "A registry URL or bank details for cash gifts")}</div>
        <div data-f="contact">${f("contact_email", "Contact email")}${f("contact_phone", "Contact phone / WhatsApp")}</div>
        <div data-f="venue" class="de-card flat small">Venue, date and time come from the event: <b>${esc(ev.venue)}, ${esc(ev.city)}</b>. <a class="de-link" href="dashboard.html#event/${ev.id}/overview">Edit event details</a></div>
        <div data-f="rsvp" class="de-card flat small mt8">RSVPs go straight into the guest list (WF-01 sends each guest a QR pass). ${ev.guest_count ? `Capacity ${ev.guest_count}; extra RSVPs join the waitlist.` : ""}</div>
        <div data-f="tickets" class="de-card flat small mt8">Tickets: ${ticketTypes.length ? ticketTypes.map((t) => esc(t.name)).join(", ") : "none yet"}. <a class="de-link" href="dashboard.html#event/${ev.id}/tickets">Manage tickets</a></div>`;
      $$("[data-k]", P).forEach((i) => (i.oninput = () => { content[i.dataset.k] = i.value; touch(); }));
      $$("[data-l]", P).forEach((i) => (i.oninput = () => { content[i.dataset.l] = parse(i.value, i.dataset.keys.split(",")); touch(); }));
      $("[data-up]", P).onchange = async (e) => { if (e.target.files[0]) { content.hero_image = await up(e.target.files[0]); touch(); showPanel(); } };
      const clr = $("[data-clr]", P); if (clr) clr.onclick = (e) => { e.preventDefault(); delete content.hero_image; touch(); showPanel(); };
      $("[data-gal]", P).onchange = async (e) => { content.gallery = content.gallery || []; for (const fl of e.target.files) content.gallery.push(await up(fl)); touch(); showPanel("gallery"); };
      $$("[data-rmg]", P).forEach((b) => (b.onclick = () => { content.gallery.splice(+b.dataset.rmg, 1); touch(); showPanel("gallery"); }));
      if (focus) { const el = $(`[data-f="${focus}"]`, P); if (el) { el.scrollIntoView({ block: "start" }); el.style.outline = "2px solid var(--orange)"; el.style.borderRadius = "10px"; setTimeout(() => (el.style.outline = ""), 1500); } }
    } else if (panel === "sections") {
      const have = new Set(content.sections.map((s) => s.type));
      P.innerHTML = `<p class="small muted mb16">Show, hide and reorder sections.</p><div id="secs">${content.sections.map((s, i) => `<div class="bld-sec"><input type="checkbox" data-on="${i}" ${s.enabled ? "checked" : ""} ${s.type === "hero" ? "disabled" : ""}><span style="flex:1" class="small b">${esc(SECTION_TYPES[s.type] || s.type)}</span><button class="de-icon-btn" data-up="${i}" ${i < 2 ? "disabled" : ""}>↑</button><button class="de-icon-btn" data-dn="${i}" ${i === 0 || i === content.sections.length - 1 ? "disabled" : ""}>↓</button></div>`).join("")}</div>
        ${Object.keys(SECTION_TYPES).some((k) => !have.has(k)) ? `<h4 class="small mt16 mb8">Add a section</h4><div class="de-chips">${Object.entries(SECTION_TYPES).filter(([k]) => !have.has(k)).map(([k, l]) => `<button class="de-chip" data-add="${k}">+ ${l}</button>`).join("")}</div>` : ""}`;
      $$("[data-on]", P).forEach((c) => (c.onchange = () => { content.sections[+c.dataset.on].enabled = c.checked; touch(); }));
      const mv = (i, d) => { const s = content.sections; [s[i], s[i + d]] = [s[i + d], s[i]]; touch(); showPanel(); };
      $$("[data-up]", P).forEach((b) => (b.onclick = () => mv(+b.dataset.up, -1)));
      $$("[data-dn]", P).forEach((b) => (b.onclick = () => mv(+b.dataset.dn, 1)));
      $$("[data-add]", P).forEach((b) => (b.onclick = () => { content.sections.push({ type: b.dataset.add, enabled: true }); touch(); showPanel(); }));
    } else if (panel === "style") {
      const cur = { ...t.theme, ...theme };
      const col = (k, l) => `<label class="de-row between mb8 small"><span>${l}</span><input type="color" data-c="${k}" value="${cur[k]}" style="width:54px;height:34px;padding:2px"></label>`;
      P.innerHTML = `<h4 class="small mb8">Colours</h4>${col("primary", "Primary")}${col("accent", "Accent")}${col("bg", "Background")}${col("surface", "Cards")}${col("text", "Text")}${col("muted", "Muted text")}
        <label class="de-check small mb16"><input type="checkbox" data-dark ${cur.dark ? "checked" : ""}> Dark theme (light buttons)</label>
        <label class="de-field mb16"><span>Heading font</span><select data-font="headingFont">${FONTS.map((x) => `<option ${cur.headingFont === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label class="de-field mb16"><span>Body font</span><select data-font="bodyFont">${FONTS.map((x) => `<option ${cur.bodyFont === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label class="de-field mb16"><span>Corner roundness · ${cur.radius}px</span><input type="range" min="0" max="30" value="${cur.radius}" data-radius></label>
        <button class="de-btn sm" data-reset>Reset to template style</button>`;
      $$("[data-c]", P).forEach((i) => (i.oninput = () => { theme[i.dataset.c] = i.value; touch(); }));
      $$("[data-font]", P).forEach((s) => (s.onchange = () => { theme[s.dataset.font] = s.value; touch(); }));
      $("[data-radius]", P).oninput = (e) => { theme.radius = +e.target.value; e.target.previousElementSibling.textContent = `Corner roundness · ${e.target.value}px`; touch(); };
      $("[data-dark]", P).onchange = (e) => { theme.dark = e.target.checked; touch(); };
      $("[data-reset]", P).onclick = () => { theme = {}; touch(); showPanel(); };
    } else if (panel === "publish") {
      const url = `site.html?s=${site.subdomain}`;
      P.innerHTML = `<div class="de-field mb16"><span>Web address</span><div class="de-row" style="flex-wrap:nowrap"><input id="sub" value="${esc(site.subdomain)}" style="text-align:right"><span class="small muted nowrap">.${esc(CONFIG.ROOT_DOMAIN)}</span></div><small>Letters, numbers and dashes.</small></div><button class="de-btn sm mb16" id="subsave">Update address</button>
        <div class="de-card flat mb16"><div class="de-row between"><b>${site.published ? "Live" : "Draft"}</b><span class="de-pill ${site.published ? "green" : "gray"}">${site.published ? "Published" : "Not published"}</span></div><p class="small muted">${site.published ? `Live at <b>${esc(siteUrl(site.subdomain))}</b>` : "Only your team can see the site until you publish."}</p>
          <button class="de-btn ${site.published ? "" : "primary"} block" id="pub">${site.published ? "Unpublish" : "Publish website"}</button></div>
        <div class="de-card flat center"><div style="width:150px;margin:0 auto">${qrSvg(new URL(url, location.href).href)}</div><p class="small muted">Put this QR on printed invitations.</p>
          <div class="de-row" style="justify-content:center"><button class="de-btn xs" id="copy">Copy link</button><a class="de-btn xs" target="_blank" href="https://wa.me/?text=${encodeURIComponent(`You're invited to ${ev.title}! RSVP here: ${new URL(url, location.href).href}`)}">Share on WhatsApp</a><a class="de-btn xs" href="dashboard.html#event/${ev.id}/invitations">Invitations</a></div></div>`;
      $("#subsave").onclick = async () => {
        const s = slugify($("#sub").value); if (!s) return toast("Enter an address", "err");
        const taken = await db.findOne("event_sites", { eq: { subdomain: s } });
        if (taken && taken.id !== site.id) return toast("That address is taken", "err");
        site = await db.update("event_sites", site.id, { subdomain: s }); $("#viewlive").href = `site.html?s=${s}`; toast("Address updated"); showPanel();
      };
      $("#pub").onclick = async () => { await save(); site = await api.publishSite(site, !site.published); toast(site.published ? "Your website is live 🎉" : "Website unpublished"); showPanel(); };
      $("#copy").onclick = () => { navigator.clipboard.writeText(new URL(url, location.href).href); toast("Link copied"); };
    }
    icons();
  }
  showPanel();
  draw();
}

function shrink(file) {
  return new Promise((res) => { const img = new Image(); img.onload = () => { const s = Math.min(1, 1400 / img.width); const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.72)); }; img.src = URL.createObjectURL(file); });
}
