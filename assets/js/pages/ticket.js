// Ticket / guest pass. URL: ticket.html?code=<ticket code>  or  ticket.html?g=<guest id>
// The QR holds the code that live.html scans (ticket code, or "G-<guest id>" for RSVP passes).
import { db } from "../db.js";
import { $, esc, params, fmtDate, icon, icons, qrSvg, logo, empty, toast } from "../ui.js";
import { CONFIG } from "../config.js";

const q = params();
let pass = null;
if (q.code) {
  const t = await db.findOne("tickets", { eq: { code: q.code.toUpperCase() } });
  if (t) pass = { code: t.code, name: t.holder_name, label: t.seat, status: t.status === "checked_in" ? "Checked in" : t.status === "void" ? "Void" : "Valid", ev: await db.get("events", t.event_id) };
} else if (q.g) {
  const g = await db.get("guests", q.g);
  if (g) pass = { code: "G-" + g.id, name: g.full_name + (g.plus_ones ? ` +${g.plus_ones}` : ""), label: [g.tier, g.table_number && `Table ${g.table_number}`].filter(Boolean).join(" · ") || "Guest", status: g.checked_in ? "Checked in" : g.rsvp_status === "attending" ? "Confirmed" : g.rsvp_status, ev: await db.get("events", g.event_id) };
}
document.body.style.background = "#0b1120";
if (!pass || !pass.ev) {
  document.body.innerHTML = `<div class="de-wrap center" style="color:#fff">${logo(true)}${empty("Pass not found. Check the link in your WhatsApp or email.")}</div>`;
} else {
  const e = pass.ev;
  const site = await db.findOne("event_sites", { eq: { event_id: e.id } });
  document.title = `${pass.name} – ${e.title}`;
  document.body.innerHTML = `<div style="max-width:420px;margin:0 auto;padding:26px 18px">
    <div class="center mb16">${logo(true)}</div>
    <div style="background:#fff;border-radius:24px;overflow:hidden;box-shadow:0 30px 60px -20px rgba(0,0,0,.6)">
      <div style="height:140px;background:url('${esc(e.cover_url || "")}') center/cover,linear-gradient(135deg,var(--orange),#ffb27a)"></div>
      <div style="padding:22px"><div class="xs mut b" style="letter-spacing:.14em;text-transform:uppercase">${esc(e.type || "Event")} pass</div><h1 style="font-size:22px;margin:4px 0 6px">${esc(e.title)}</h1>
        <div class="small muted">${icon("calendar", 14)} ${fmtDate(e.date, { weekday: "short", day: "numeric", month: "long", year: "numeric" })} · ${esc(e.start_time || "")}</div><div class="small muted mt8">${icon("map-pin", 14)} ${esc(e.venue)}, ${esc(e.city)}</div>
        <div style="border-top:2px dashed var(--border);margin:18px -22px;position:relative"></div>
        <div class="de-row between"><div><div class="xs mut">Name</div><b>${esc(pass.name)}</b></div><div class="right"><div class="xs mut">Pass</div><b>${esc(pass.label)}</b></div></div>
        <div style="width:220px;margin:20px auto 8px">${qrSvg(pass.code, 6)}</div><div class="center"><code style="font-size:15px">${esc(pass.code)}</code></div>
        <div class="center mt16"><span class="de-pill ${pass.status === "Checked in" ? "blue" : pass.status === "Void" ? "red" : "green"}">${esc(pass.status)}</span></div></div></div>
    <div class="de-row mt24" style="justify-content:center"><button class="de-btn sm" id="ics">${icon("calendar-plus", 15)} Add to calendar</button><button class="de-btn sm" onclick="print()">${icon("printer", 15)} Print</button>${site?.published ? `<a class="de-btn sm" href="site.html?s=${esc(site.subdomain)}">Event website</a>` : ""}</div>
    <p class="center xs" style="color:#64748b;margin-top:18px">Show this QR at the entrance. Screenshots work offline.</p></div>`;
  icons();
  $("#ics").onclick = () => {
    const d = e.date.replace(/-/g, ""), t = (e.start_time || "12:00").replace(":", "") + "00";
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//" + CONFIG.BRAND + "//EN", "BEGIN:VEVENT", `UID:${pass.code}@${CONFIG.ROOT_DOMAIN}`, `DTSTART:${d}T${t}`, `DURATION:PT5H`, `SUMMARY:${e.title}`, `LOCATION:${e.venue}, ${e.city}`, `DESCRIPTION:Your pass: ${location.href}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })); a.download = "event.ics"; a.click(); toast("Calendar file downloaded");
  };
}
