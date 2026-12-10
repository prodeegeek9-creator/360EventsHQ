// Public event website (brief F22). URL: site.html?s=<subdomain>  or  https://<subdomain>.downtownevents.com
// (the Cloudflare Pages _redirects rule rewrites any subdomain to /site.html). RSVP → api.submitRSVP → guests (WF-01).
import { db } from "../db.js";
import { CONFIG } from "../config.js";
import { $, esc, params, empty, logo } from "../ui.js";
import { renderSite } from "../site-render.js";
import * as api from "../api.js";

const host = location.hostname;
const sub = params().s || (host.endsWith("." + CONFIG.ROOT_DOMAIN) ? host.slice(0, -(CONFIG.ROOT_DOMAIN.length + 1)).replace(/^www\./, "") : "");
const found = sub ? await api.loadSiteBySubdomain(sub) : null;
const user = await db.currentUser();
const isTeam = found && user && (await db.findOne("workspace_members", { eq: { workspace_id: found.site.workspace_id, user_id: user.id } }));

if (!found || (!found.site.published && !isTeam)) {
  document.body.innerHTML = `<div class="de-wrap" style="max-width:640px;text-align:center;padding-top:80px">${logo()}${empty(found ? "This event website isn't published yet." : "We couldn't find that event website.", `<a class="de-btn primary" href="index.html">Go to ${CONFIG.BRAND}</a>`)}</div>`;
} else {
  const { site, event } = found;
  document.title = `${site.content?.names || event.title} – ${fmtTitle(event)}`;
  const meta = (n, c) => { const m = document.createElement("meta"); m.setAttribute(n.startsWith("og:") ? "property" : "name", n); m.content = c; document.head.appendChild(m); };
  meta("description", `${event.title} · ${event.date} · ${event.venue}, ${event.city}`); meta("og:title", event.title); meta("og:image", site.content?.hero_image || event.cover_url || "");
  const root = document.createElement("div");
  document.body.style.margin = "0";
  document.body.appendChild(root);
  if (!site.published) document.body.insertAdjacentHTML("afterbegin", `<div style="position:sticky;top:0;z-index:50;background:#fef3c7;color:#92400e;padding:9px;text-align:center;font:500 13px Inter">Preview — only your team can see this until you publish. <a href="builder.html?e=${esc(event.id)}" style="color:#92400e;font-weight:700">Open builder</a></div>`);
  await renderSite(root, { event, site });
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}
function fmtTitle(e) { return e.city ? `${e.city}` : CONFIG.BRAND; }
