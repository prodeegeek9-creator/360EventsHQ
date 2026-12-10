// Renders a public event website from (event + event_site + template).
// Used by site.html (live site), builder.html (live canvas) and templates.html (previews).
import { esc, money, fmtDate, toast, $, qrSvg } from "./ui.js";
import { getTemplate, loadFonts, SECTION_TYPES, defaultContent } from "./templates.js";
import { IMG, PHOTOS } from "./seed.js";
import { db } from "./db.js";
import { CONFIG } from "./config.js";

export function themeOf(site) {
  const tpl = getTemplate(site.template_id);
  return { tpl, t: { ...tpl.theme, ...(site.theme || {}) } };
}

function css(t, scope) {
  const pat = t.pattern ? `background-image: radial-gradient(${t.primary}22 1.5px, transparent 1.5px), radial-gradient(${t.accent}22 1.5px, transparent 1.5px); background-size: 26px 26px; background-position: 0 0, 13px 13px;` : "";
  return `
  ${scope}{--bg:${t.bg};--sf:${t.surface};--tx:${t.text};--mu:${t.muted};--pr:${t.primary};--ac:${t.accent};--r:${t.radius}px;--hf:'${t.headingFont}',serif;--bf:'${t.bodyFont}',sans-serif;
    background:var(--bg);color:var(--tx);font-family:var(--bf);line-height:1.6;${pat}}
  ${scope} *{box-sizing:border-box}
  ${scope} h1,${scope} h2,${scope} h3{font-family:var(--hf);font-weight:700;margin:0;line-height:1.1}
  ${scope} .s-wrap{max-width:1040px;margin:0 auto;padding:84px 28px}
  ${scope} .s-eyebrow{letter-spacing:.28em;text-transform:uppercase;font-size:12px;font-weight:600;color:var(--pr);margin-bottom:12px}
  ${scope} .s-h2{font-size:clamp(30px,4.4vw,46px);margin-bottom:26px}
  ${scope} .s-center{text-align:center}
  ${scope} .s-card{background:var(--sf);border-radius:var(--r);padding:26px;border:1px solid ${t.dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.06)"};box-shadow:0 12px 34px -18px rgba(0,0,0,.25)}
  ${scope} .s-btn{display:inline-flex;align-items:center;gap:8px;padding:15px 30px;border-radius:calc(var(--r) + 999px * ${t.radius > 16 ? 1 : 0});border:0;background:var(--pr);color:${t.dark ? "#0b0b0b" : "#fff"};font-weight:700;letter-spacing:.06em;cursor:pointer;text-decoration:none;font-family:var(--bf);font-size:14px;text-transform:uppercase}
  ${scope} .s-btn.alt{background:transparent;color:var(--tx);border:1.5px solid currentColor}
  ${scope} .s-hero{position:relative;min-height:88vh;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden}
  ${scope} .s-hero .bgimg{position:absolute;inset:0;background-size:cover;background-position:center}
  ${scope} .s-hero .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.6))}
  ${scope} .s-hero .in{position:relative;padding:40px 24px;max-width:900px}
  ${scope} .s-names{font-size:clamp(46px,9vw,104px);letter-spacing:-.01em}
  ${scope} .s-meta{letter-spacing:.22em;text-transform:uppercase;font-size:13px;margin:18px 0 30px;opacity:.9}
  ${scope} .s-count{display:flex;gap:14px;justify-content:center;margin:0 0 34px;flex-wrap:wrap}
  ${scope} .s-count div{min-width:86px;padding:14px 10px;border-radius:var(--r);background:rgba(255,255,255,.12);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.2)}
  ${scope} .s-count b{display:block;font-family:var(--hf);font-size:32px}
  ${scope} .s-count small{font-size:11px;letter-spacing:.18em;text-transform:uppercase;opacity:.85}
  ${scope} .s-split{display:grid;grid-template-columns:1.05fr 1fr;min-height:86vh;text-align:left}
  ${scope} .s-split .txt{display:flex;flex-direction:column;justify-content:center;padding:60px 7vw}
  ${scope} .s-split .img{background-size:cover;background-position:center;min-height:360px}
  ${scope} .s-split .s-count div,${scope} .s-minimal .s-count div,${scope} .s-cardhero .s-count div{background:var(--sf);border-color:transparent;box-shadow:0 8px 24px -14px rgba(0,0,0,.3)}
  ${scope} .s-split .s-count{justify-content:flex-start}
  ${scope} .s-minimal{min-height:80vh;display:flex;flex-direction:column;justify-content:center;padding:60px 7vw}
  ${scope} .s-minimal .s-names{font-size:clamp(56px,12vw,150px)}
  ${scope} .s-minimal .s-count{justify-content:flex-start}
  ${scope} .s-framed{padding:40px}
  ${scope} .s-framed .frame{border:2px solid var(--pr);outline:1px solid var(--pr);outline-offset:8px;border-radius:var(--r);min-height:80vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:60px 24px;background:color-mix(in srgb,var(--bg) 82%,transparent)}
  ${scope} .s-framed .s-count div{background:var(--sf);border-color:var(--pr)}
  ${scope} .s-gradient{min-height:90vh;display:flex;align-items:center;justify-content:center;text-align:center;background:radial-gradient(1200px 500px at 20% 0%,color-mix(in srgb,var(--pr) 45%,transparent),transparent),radial-gradient(900px 500px at 90% 100%,color-mix(in srgb,var(--ac) 35%,transparent),transparent)}
  ${scope} .s-gradient .s-names{background:linear-gradient(90deg,var(--pr),var(--ac));-webkit-background-clip:text;background-clip:text;color:transparent}
  ${scope} .s-cardhero{padding:60px 24px;display:flex;justify-content:center}
  ${scope} .s-cardhero .card{max-width:760px;width:100%;text-align:center;background:var(--sf);border-radius:var(--r);overflow:hidden;box-shadow:0 30px 60px -30px rgba(0,0,0,.35)}
  ${scope} .s-cardhero .card .img{height:300px;background-size:cover;background-position:center}
  ${scope} .s-cardhero .card .in{padding:40px 28px}
  ${scope} .s-poster{min-height:92vh;display:grid;align-items:end;position:relative;overflow:hidden}
  ${scope} .s-poster .bgimg{position:absolute;inset:0;background-size:cover;background-position:center;filter:grayscale(.3) contrast(1.1)}
  ${scope} .s-poster .shade{position:absolute;inset:0;background:linear-gradient(180deg,transparent 30%,var(--bg) 92%)}
  ${scope} .s-poster .in{position:relative;padding:60px 6vw}
  ${scope} .s-poster .s-names{font-size:clamp(70px,15vw,200px);line-height:.85;color:var(--tx)}
  ${scope} .s-poster .s-count{justify-content:flex-start}
  ${scope} .s-sched{display:grid;gap:14px;max-width:720px;margin:0 auto}
  ${scope} .s-sched .row{display:grid;grid-template-columns:120px 1fr;gap:18px;align-items:center;text-align:left}
  ${scope} .s-sched .time{font-family:var(--hf);font-size:20px;color:var(--pr)}
  ${scope} .s-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}
  ${scope} .s-gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
  ${scope} .s-gal div{aspect-ratio:4/5;border-radius:var(--r);background-size:cover;background-position:center;background-color:var(--sf)}
  ${scope} .s-form{display:grid;gap:12px;max-width:520px;margin:0 auto;text-align:left}
  ${scope} .s-form input,${scope} .s-form select,${scope} .s-form textarea{width:100%;padding:14px 16px;border-radius:calc(var(--r) / 1.5);border:1px solid ${t.dark ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.14)"};background:var(--sf);color:var(--tx);font:inherit}
  ${scope} .s-form .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  ${scope} .s-radio{display:flex;gap:10px}
  ${scope} .s-radio label{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:13px;border-radius:calc(var(--r) / 1.5);border:1.5px solid ${t.dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.15)"};cursor:pointer;font-weight:600}
  ${scope} .s-radio input{width:auto}
  ${scope} .s-radio label:has(input:checked){border-color:var(--pr);color:var(--pr)}
  ${scope} .s-ticket{display:flex;justify-content:space-between;align-items:center;gap:14px}
  ${scope} .s-qty{display:flex;align-items:center;gap:8px}
  ${scope} .s-qty button{width:34px;height:34px;border-radius:50%;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;font-size:18px}
  ${scope} .s-foot{text-align:center;padding:50px 20px;color:var(--mu);font-size:13px}
  ${scope} .s-foot a{color:var(--pr)}
  ${scope} .s-map{width:100%;height:320px;border:0;border-radius:var(--r);margin-top:20px}
  ${scope} .s-muted{color:var(--mu)}
  ${scope} [data-sec]{position:relative}
  ${scope}.editing [data-sec]:hover{outline:2px dashed var(--pr);outline-offset:-2px}
  ${scope}.editing [data-sec].sel{outline:2px solid #ff6b00;outline-offset:-2px}
  ${scope}.editing [data-sec]::before{content:attr(data-label);position:absolute;top:8px;left:8px;z-index:5;background:#ff6b00;color:#fff;font:600 11px Inter;padding:3px 8px;border-radius:6px;opacity:0}
  ${scope}.editing [data-sec]:hover::before,${scope}.editing [data-sec].sel::before{opacity:1}
  ${scope} .confetti{position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(var(--pr) 3px,transparent 3.5px),radial-gradient(var(--ac) 3px,transparent 3.5px),radial-gradient(#4dd4ac 2.5px,transparent 3px);background-size:90px 90px,130px 130px,70px 70px;background-position:10px 20px,50px 60px,30px 5px;opacity:.5}
  @media (max-width:760px){
    ${scope} .s-split{grid-template-columns:1fr} ${scope} .s-split .img{order:-1;min-height:300px}
    ${scope} .s-sched .row{grid-template-columns:1fr;gap:2px;text-align:center}
    ${scope} .s-form .two{grid-template-columns:1fr} ${scope} .s-wrap{padding:60px 20px}
    ${scope} .s-count div{min-width:70px} ${scope} .s-framed{padding:14px}
  }`;
}

const countdown = (date, time) => `<div class="s-count" data-countdown="${esc(date)}T${esc(time || "12:00")}:00">${["Days", "Hours", "Min", "Sec"].map((l) => `<div><b>--</b><small>${l}</small></div>`).join("")}</div>`;

function hero(tpl, ev, c, t) {
  const img = c.hero_image || ev.cover_url || tpl.cover;
  const meta = `${fmtDate(ev.date, { day: "numeric", month: "long", year: "numeric" })} · ${esc(ev.venue || "")}${ev.city ? ", " + esc(ev.city) : ""}`;
  const cta = c._ticketed ? `<a class="s-btn" href="#tickets">Get tickets</a>` : `<a class="s-btn" href="#rsvp">RSVP now</a>`;
  const core = `<div class="s-eyebrow">${esc(c.headline)}</div><h1 class="s-names">${esc(c.names)}</h1><div class="s-meta">${meta}</div>${countdown(ev.date, ev.start_time)}${cta}`;
  switch (tpl.hero) {
    case "split": return `<section class="s-split"><div class="txt">${core}</div><div class="img" style="background-image:url('${esc(img)}')"></div></section>`;
    case "minimal": return `<section class="s-minimal">${core}</section>`;
    case "framed": return `<section class="s-framed"><div class="frame"><div>${core}</div></div></section>`;
    case "gradient": return `<section class="s-gradient"><div class="in" style="padding:40px 24px;max-width:960px">${core}</div></section>`;
    case "card": return `<section class="s-cardhero" style="position:relative">${t.confetti ? '<div class="confetti"></div>' : ""}<div class="card" style="position:relative"><div class="img" style="background-image:url('${esc(img)}')"></div><div class="in">${core}</div></div></section>`;
    case "poster": return `<section class="s-poster"><div class="bgimg" style="background-image:url('${esc(img)}')"></div><div class="shade"></div><div class="in">${core}</div></section>`;
    default: return `<section class="s-hero" style="color:#fff"><div class="bgimg" style="background-image:url('${esc(img)}')"></div><div class="shade"></div><div class="in">${core}</div></section>`;
  }
}

function section(type, ev, c, ctx) {
  const W = (inner, extra = "") => `<div class="s-wrap ${extra}">${inner}</div>`;
  switch (type) {
    case "story": return W(`<div class="s-eyebrow">${["wedding", "traditional"].includes(ev.type) ? "Our story" : "About"}</div><h2 class="s-h2">${["wedding", "traditional"].includes(ev.type) ? "How it all began" : esc(ev.title)}</h2><p style="font-size:18px;max-width:720px;margin:0 auto" class="s-muted">${esc(c.story)}</p>`, "s-center");
    case "schedule": return W(`<div class="s-eyebrow">The big day</div><h2 class="s-h2">${["conference", "corporate"].includes(ev.type) ? "Agenda" : "Schedule"}</h2><div class="s-sched">${(c.schedule || []).map((r) => `<div class="row s-card"><div class="time">${esc(r.time)}</div><div><b>${esc(r.title)}</b><div class="s-muted">${esc(r.place || "")}</div></div></div>`).join("")}</div>`, "s-center");
    case "speakers": return W(`<div class="s-eyebrow">${["conference", "corporate", "concert"].includes(ev.type) ? "Line-up" : "Hosts"}</div><h2 class="s-h2">${["conference", "corporate"].includes(ev.type) ? "Speakers" : ev.type === "concert" ? "Performing" : "Your hosts"}</h2><div class="s-grid">${(c.speakers || []).map((p) => `<div class="s-card"><div style="width:72px;height:72px;border-radius:50%;margin:0 auto 14px;background:linear-gradient(135deg,var(--pr),var(--ac))"></div><b>${esc(p.name)}</b><div class="s-muted">${esc(p.role || "")}</div></div>`).join("")}</div>`, "s-center");
    case "gallery": {
      const imgs = (c.gallery && c.gallery.length ? c.gallery : ["wedding", "couple", "flowers", "decor", "wedding2", "outdoor"].map((p) => IMG(PHOTOS[p], 600)));
      return W(`<div class="s-eyebrow">Memories</div><h2 class="s-h2">Gallery</h2><div class="s-gal">${imgs.map((u) => `<div style="background-image:url('${esc(u)}')"></div>`).join("")}</div>`, "s-center");
    }
    case "venue": return W(`<div class="s-eyebrow">Where</div><h2 class="s-h2">${esc(ev.venue || "Venue")}</h2><p class="s-muted">${esc(ev.city || "")}</p><iframe class="s-map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=${encodeURIComponent((ev.venue || "") + " " + (ev.city || ""))}&output=embed"></iframe>`, "s-center");
    case "dresscode": return W(`<div class="s-eyebrow">Dress code</div><h2 class="s-h2">What to wear</h2><p class="s-muted" style="font-size:18px">${esc(c.dresscode)}</p>`, "s-center");
    case "hotels": return W(`<div class="s-eyebrow">Travel</div><h2 class="s-h2">Hotels & travel</h2><div class="s-grid">${(c.hotels || []).map((h) => `<div class="s-card"><b>${esc(h.name)}</b><div class="s-muted">${esc(h.note || "")}</div></div>`).join("")}</div>`, "s-center");
    case "faq": return W(`<div class="s-eyebrow">Good to know</div><h2 class="s-h2">FAQ</h2><div style="display:grid;gap:12px;max-width:720px;margin:0 auto;text-align:left">${(c.faq || []).map((f) => `<details class="s-card"><summary style="cursor:pointer;font-weight:600">${esc(f.q)}</summary><p class="s-muted" style="margin:10px 0 0">${esc(f.a)}</p></details>`).join("")}</div>`, "s-center");
    case "registry": return W(`<div class="s-eyebrow">Gift registry</div><h2 class="s-h2">Celebrate with us</h2><p class="s-muted" style="max-width:600px;margin:0 auto 26px">Your presence is the greatest gift. If you'd like to give something more, we've curated a registry.</p>${c.registry_url ? `<a class="s-btn alt" href="${esc(c.registry_url)}" target="_blank" rel="noopener">View registry</a>` : `<span class="s-muted">Registry link coming soon.</span>`}`, "s-center");
    case "contact": return W(`<div class="s-eyebrow">Questions?</div><h2 class="s-h2">Contact</h2><p class="s-muted">${c.contact_email ? `<a href="mailto:${esc(c.contact_email)}" style="color:var(--pr)">${esc(c.contact_email)}</a>` : ""} ${c.contact_phone ? " · " + esc(c.contact_phone) : ""}</p>`, "s-center");
    case "rsvp": return W(`<div class="s-eyebrow">Join us</div><h2 class="s-h2">Will you be there?</h2>
      <form class="s-form" data-rsvp>
        <div class="two"><input name="name" required placeholder="Your full name"><input name="email" type="email" placeholder="Email (for confirmation)"></div>
        <div class="s-radio"><label><input type="radio" name="attending" value="yes" checked> Accept with joy</label><label><input type="radio" name="attending" value="no"> Decline</label></div>
        <div class="two"><select name="party_size">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} guest${n > 1 ? "s" : ""}</option>`).join("")}</select><input name="dietary" placeholder="Dietary needs (optional)"></div>
        <textarea name="message" rows="3" placeholder="A note for the hosts (optional)"></textarea>
        <button class="s-btn" type="submit" style="justify-content:center">Send RSVP</button>
        <div data-rsvp-done></div>
      </form>`, "s-center");
    case "tickets": return W(`<div class="s-eyebrow">Tickets</div><h2 class="s-h2">Get your tickets</h2><div data-tickets style="display:grid;gap:12px;max-width:640px;margin:0 auto;text-align:left">${(ctx.ticketTypes || []).map((tt) => {
      const left = tt.quantity - tt.sold;
      return `<div class="s-card s-ticket"><div><b>${esc(tt.name)}</b><div class="s-muted">${tt.price ? money(tt.price) : "Free"} · ${left > 0 ? `${left} left` : "Sold out"}</div></div>${left > 0 ? `<a class="s-btn" href="tickets.html?e=${esc(ev.slug)}&t=${esc(tt.id)}">Select</a>` : ""}</div>`;
    }).join("") || `<p class="s-muted s-center">Tickets go on sale soon.</p>`}</div>`, "s-center");
    default: return "";
  }
}

export async function renderSite(root, { event, site, editing = false, ticketTypes }) {
  const { tpl, t } = themeOf(site);
  loadFonts([t.headingFont, t.bodyFont]);
  const c = { ...(site.content || defaultContent(tpl, event)) };
  if (ticketTypes === undefined) ticketTypes = await db.list("ticket_types", { eq: { event_id: event.id } });
  c._ticketed = event.ticketing_enabled && ticketTypes.length > 0;
  const scope = `.site-${site.id.replace(/[^\w-]/g, "")}`;
  const sections = (c.sections || tpl.sections).filter((s) => s.enabled);
  root.className = `de-site ${scope.slice(1)} ${editing ? "editing" : ""}`;
  root.innerHTML = `<style>${css(t, scope)}</style>` +
    sections.map((s) => `<div data-sec="${s.type}" data-label="${esc(SECTION_TYPES[s.type] || s.type)}" ${s.type === "rsvp" || s.type === "tickets" ? `id="${s.type}"` : ""}>${s.type === "hero" ? hero(tpl, event, c, t) : section(s.type, event, c, { ticketTypes })}</div>`).join("") +
    `<div class="s-foot">${esc(c.names)} · Made with <a href="index.html">${CONFIG.BRAND}</a></div>`;
  startCountdowns(root);
  const f = root.querySelector("[data-rsvp]");
  if (f) f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (editing) return toast("RSVP form works on the published site", "info");
    const { submitRSVP } = await import("./api.js");
    const data = Object.fromEntries(new FormData(f));
    try {
      const r = await submitRSVP(event, data);
      const done = f.querySelector("[data-rsvp-done]");
      if (r.waitlisted) done.innerHTML = `<div class="s-card s-center"><b>This event is at capacity.</b><p class="s-muted">You're #${r.position} on the waitlist. We'll message you if a spot opens up.</p></div>`;
      else done.innerHTML = `<div class="s-card s-center"><b>${data.attending === "yes" ? "Thank you! We can't wait to see you." : "Thank you for letting us know."}</b>${data.attending === "yes" ? `<p class="s-muted">Show this pass at the door. We've also sent it to you on WhatsApp/email.</p><div style="width:160px;margin:0 auto;background:#fff;padding:8px;border-radius:8px">${qrSvg("G-" + r.guest.id)}</div><p><a class="s-btn" href="ticket.html?g=${encodeURIComponent(r.guest.id)}">Open my pass</a></p>` : ""}</div>`;
      [...f.elements].forEach((el) => el.tagName !== "DIV" && (el.disabled = true));
    } catch (err) { toast(err.message, "err"); }
  });
  return { tpl, theme: t };
}

let timer;
function startCountdowns(root) {
  clearInterval(timer);
  const tick = () => root.querySelectorAll("[data-countdown]").forEach((el) => {
    let ms = Math.max(0, new Date(el.dataset.countdown) - new Date());
    const v = [Math.floor(ms / 864e5), Math.floor(ms / 36e5) % 24, Math.floor(ms / 6e4) % 60, Math.floor(ms / 1e3) % 60];
    el.querySelectorAll("b").forEach((b, i) => (b.textContent = String(v[i]).padStart(2, "0")));
  });
  tick(); timer = setInterval(tick, 1000);
}
