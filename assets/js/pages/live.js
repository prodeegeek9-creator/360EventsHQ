// Event Day Mode (brief F12): QR check-in (camera or manual), offline cache + queued check-ins,
// live headcount, vendor arrivals, event-day tasks, run-of-show, incident log (WF-12), emergency contacts.
// URL: live.html?e=<event id>
import { db } from "../db.js";
import { $, $$, esc, params, fmtDate, toast, icon, icons, qrSvg, logo, requireUser, empty } from "../ui.js";
import * as api from "../api.js";
import { runAction } from "../ai.js";

document.body.classList.add("de-live");
const user = await requireUser(["planner", "admin"]);
const eventId = params().e;
const CACHE = `de_live_${eventId}`, QUEUE = `de_live_q_${eventId}`;

let ev = null;
try { ev = eventId && (await db.get("events", eventId)); } catch {}
if (!ev) {
  const c = JSON.parse(localStorage.getItem(CACHE) || "null");
  ev = c?.event || null;
}
if (!user) {} else if (!ev) {
  document.body.innerHTML = `<div class="de-wrap">${empty("Pick an event first.", `<a class="de-btn primary" href="dashboard.html#events">Go to events</a>`)}</div>`;
} else start();

async function start() {
  let state = await load();
  document.body.innerHTML = `
  <div style="max-width:1280px;margin:0 auto;padding:18px 20px 60px">
    <div class="de-row between mb16">
      <div class="de-row">${logo(true)}<span class="de-pill ${ev.status === "live" ? "red" : "gray"}" id="st">${ev.status === "live" ? "● LIVE" : esc(ev.status)}</span><span class="de-pill gray" id="net"></span></div>
      <div class="de-row"><a class="de-btn sm ghost" style="color:#e2e8f0" href="dashboard.html#event/${ev.id}">${icon("arrow-left", 15)} Back to event</a>
        ${ev.status !== "live" && ev.status !== "completed" ? `<button class="de-btn sm primary" id="golive">${icon("radio", 15)} Start Event Day</button>` : ""}
        ${ev.status === "live" ? `<button class="de-btn sm ok" id="wrap">${icon("flag", 15)} Wrap up event</button>` : ""}</div>
    </div>
    <h1 style="color:#fff;font-size:28px">${esc(ev.title)}</h1>
    <p style="color:#94a3b8;margin:4px 0 20px">${fmtDate(ev.date)} · ${esc(ev.start_time || "")} · ${esc(ev.venue)}, ${esc(ev.city)}</p>
    <div class="de-grid g4" id="stats"></div>
    <div class="de-grid mt24" style="grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)">
      <div class="de-col" style="gap:18px">
        <div class="de-card"><h3 style="color:#fff">${icon("scan-line", 17)} Check-in</h3>
          <div class="de-scan" id="scan" hidden><video id="vid" playsinline muted></video><div class="frame"></div></div>
          <div class="de-row mt16"><button class="de-btn primary" id="cam">${icon("camera", 16)} Scan QR with camera</button><button class="de-btn" id="camstop" hidden>Stop camera</button></div>
          <form id="manual" class="de-row mt16" style="flex-wrap:nowrap"><input name="code" placeholder="Type a pass or ticket code, e.g. G-g_1 or ATS-27-0481" autocomplete="off" style="background:#0b1120;color:#fff;border-color:#1e293b"><button class="de-btn">Check in</button></form>
          <div id="result" class="mt16"></div>
          <div class="de-search mt16" style="background:#0b1120;border-color:#1e293b">${icon("search", 16)}<input id="q" placeholder="Find a guest by name, phone or table" style="color:#fff"></div>
          <div id="found" class="mt8"></div>
        </div>
        <div class="de-card"><h3 style="color:#fff">${icon("activity", 17)} Live arrivals</h3><div id="feed" class="small"></div></div>
        <div class="de-card"><h3 style="color:#fff">${icon("phone", 17)} Emergency & team contacts</h3><div id="contacts" class="small"></div></div>
      </div>
      <div class="de-col" style="gap:18px">
        <div class="de-card"><div class="de-row between"><h3 style="color:#fff;margin:0">${icon("truck", 17)} Vendor arrivals</h3><span class="xs" style="color:#94a3b8">Tap when a vendor arrives</span></div><div id="vendors" class="mt16"></div></div>
        <div class="de-card"><h3 style="color:#fff">${icon("list-checks", 17)} Event-day checklist</h3><div id="tasks"></div></div>
        <div class="de-card"><h3 style="color:#fff">${icon("alert-triangle", 17)} Incident log</h3>
          <form id="inc" class="de-form"><textarea name="description" required placeholder="What happened? e.g. Generator 2 tripped, backup running" style="background:#0b1120;color:#fff;border-color:#1e293b;min-height:60px"></textarea>
            <div class="de-row"><select name="severity" style="width:auto;background:#0b1120;color:#fff;border-color:#1e293b"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option><option value="critical">Critical — alert the owner now</option></select><button class="de-btn primary">Log incident</button></div></form>
          <div id="incidents" class="mt16"></div></div>
        <div class="de-card"><div class="de-row between"><h3 style="color:#fff;margin:0">${icon("clock", 17)} Run of show</h3><button class="de-btn xs" id="ros-load">Generate</button></div><pre id="ros" class="small" style="white-space:pre-wrap;color:#cbd5e1;font-family:ui-monospace,Menlo,monospace;margin:12px 0 0"></pre></div>
      </div>
    </div>
  </div>`;
  icons();

  const net = () => { const on = navigator.onLine; $("#net").textContent = on ? "Online" : `Offline · ${queue().length} queued`; $("#net").className = `de-pill ${on ? "green" : "amber"}`; };
  addEventListener("online", async () => { net(); await flush(); refresh(); });
  addEventListener("offline", net);
  net();

  const golive = $("#golive");
  if (golive) golive.onclick = async () => { ev = await api.setEventStatus(ev, "live", user); toast("Event Day Mode is on. The team has been briefed (WF-08)."); location.reload(); };
  const wrap = $("#wrap");
  if (wrap) wrap.onclick = async () => { ev = await api.setEventStatus(ev, "completed", user); toast("Event completed. Feedback requests go out in 24h (WF-09)."); location.href = `dashboard.html#event/${ev.id}/close`; };

  // ---- check-in
  const doCheck = async (code) => {
    code = String(code || "").trim(); if (!code) return;
    let r;
    if (!navigator.onLine && db.mode !== "demo") {
      const g = state.guests.find((x) => ("G-" + x.id).toUpperCase() === code.toUpperCase());
      const t = state.tickets.find((x) => x.code === code.toUpperCase());
      if (g?.checked_in || t?.status === "checked_in") r = { ok: false, reason: "Already checked in (offline cache)", guest: g, ticket: t };
      else if (g || t) {
        if (g) Object.assign(g, { checked_in: true, checked_in_at: new Date().toISOString() });
        if (t) Object.assign(t, { status: "checked_in", checked_in_at: new Date().toISOString() });
        localStorage.setItem(QUEUE, JSON.stringify([...queue(), code])); saveCache(state); net();
        r = { ok: true, guest: g, ticket: t, offline: true };
      } else r = { ok: false, reason: "Not in the offline guest list" };
    } else r = await api.checkIn(ev.id, code, user.full_name);
    const who = r.guest ? `${r.guest.full_name}${r.guest.plus_ones ? ` +${r.guest.plus_ones}` : ""}` : r.ticket ? `${r.ticket.holder_name} · ${r.ticket.seat}` : "";
    const extra = r.guest ? [r.guest.tier, r.guest.table_number && `Table ${r.guest.table_number}`, r.guest.meal_pref].filter(Boolean).join(" · ") : "";
    $("#result").innerHTML = `<div class="de-result ${r.ok ? "ok" : "bad"}"><div style="font-size:22px">${r.ok ? "✓ Welcome" : "✗ " + esc(r.reason)}</div>${who ? `<div style="font-size:18px;margin-top:6px">${esc(who)}</div>` : ""}${extra ? `<div class="small" style="opacity:.85;margin-top:4px">${esc(extra)}</div>` : ""}${r.offline ? `<div class="xs mt8">Saved offline, will sync when back online</div>` : ""}</div>`;
    if (navigator.vibrate) navigator.vibrate(r.ok ? 60 : [80, 60, 80]);
    if (r.ok && navigator.onLine) state = await load();
    paint();
  };
  $("#manual").onsubmit = (e) => { e.preventDefault(); doCheck(e.target.code.value); e.target.code.value = ""; };

  let stream = null, scanning = false;
  $("#cam").onclick = async () => {
    if (!("BarcodeDetector" in window)) return toast("This browser can't scan QR codes. Type the code instead, or use Chrome on Android.", "info");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const v = $("#vid"); v.srcObject = stream; await v.play();
      $("#scan").hidden = false; $("#camstop").hidden = false; scanning = true;
      const det = new BarcodeDetector({ formats: ["qr_code"] });
      let last = "", lastAt = 0;
      const loop = async () => {
        if (!scanning) return;
        try { const [c] = await det.detect(v); if (c && (c.rawValue !== last || Date.now() - lastAt > 4000)) { last = c.rawValue; lastAt = Date.now(); await doCheck(extractCode(c.rawValue)); } } catch {}
        setTimeout(loop, 350);
      };
      loop();
    } catch (e) { toast("Camera unavailable: " + e.message, "err"); }
  };
  $("#camstop").onclick = () => { scanning = false; stream?.getTracks().forEach((t) => t.stop()); $("#scan").hidden = true; $("#camstop").hidden = true; };

  $("#q").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (q.length < 2) return ($("#found").innerHTML = "");
    const hits = state.guests.filter((g) => [g.full_name, g.phone, g.table_number, g.email].some((x) => String(x || "").toLowerCase().includes(q))).slice(0, 8);
    $("#found").innerHTML = hits.map((g) => `<div class="de-row between" style="padding:9px 0;border-bottom:1px solid #1e293b"><div><b>${esc(g.full_name)}</b><div class="xs" style="color:#94a3b8">${esc([g.tier, g.table_number && "Table " + g.table_number, g.rsvp_status].filter(Boolean).join(" · "))}</div></div>
      ${g.checked_in ? `<span class="de-pill green">In ${new Date(g.checked_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>` : `<button class="de-btn xs primary" data-ci="${g.id}">Check in</button>`}</div>`).join("") || `<p class="small" style="color:#94a3b8">No match. Walk-in? Add them from the guest list.</p>`;
    $$("[data-ci]").forEach((b) => (b.onclick = () => doCheck("G-" + b.dataset.ci).then(() => $("#q").dispatchEvent(new Event("input")))));
  };

  // ---- vendors, tasks, incidents, ros
  $("#inc").onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    await api.logIncident(ev, user, f);
    toast(f.severity === "critical" || f.severity === "high" ? "Logged. Owner alerted on WhatsApp (WF-12)." : "Incident logged");
    e.target.reset(); state = await load(); paint();
  };
  $("#ros-load").onclick = async () => { $("#ros").textContent = "Generating…"; $("#ros").textContent = await runAction("run_sheet", ev.id); };

  function paint() {
    const conf = state.guests.filter((g) => g.rsvp_status === "attending");
    const inG = conf.filter((g) => g.checked_in).length + state.guests.filter((g) => g.rsvp_status !== "attending" && g.checked_in).length;
    const pax = conf.reduce((s, g) => s + 1 + (g.plus_ones || 0), 0);
    const tIn = state.tickets.filter((t) => t.status === "checked_in").length;
    const total = conf.length + state.tickets.length, arrived = inG + tIn;
    $("#stats").innerHTML = [
      ["Checked in", arrived, `${total ? Math.round((arrived / total) * 100) : 0}% of expected`],
      ["Confirmed guests", conf.length, `${pax} incl. plus-ones`],
      ["Tickets", state.tickets.length, `${tIn} scanned`],
      ["Still to arrive", Math.max(0, total - arrived), `${state.incidents.filter((i) => !i.resolved).length} open incidents`],
    ].map(([l, n, s]) => `<div class="de-card de-stat"><span>${l}</span><b style="color:#fff">${n}</b><small>${s}</small></div>`).join("");
    const feed = [...state.guests.filter((g) => g.checked_in).map((g) => ({ n: g.full_name, at: g.checked_in_at, d: g.table_number ? "Table " + g.table_number : g.tier })),
      ...state.tickets.filter((t) => t.status === "checked_in").map((t) => ({ n: t.holder_name, at: t.checked_in_at, d: t.seat }))].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);
    $("#feed").innerHTML = feed.map((f) => `<div class="de-row between" style="padding:7px 0;border-bottom:1px solid #1e293b"><span><b>${esc(f.n)}</b> <span style="color:#94a3b8">${esc(f.d || "")}</span></span><span style="color:#94a3b8">${f.at ? new Date(f.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span></div>`).join("") || `<p style="color:#94a3b8">No one checked in yet.</p>`;
    $("#vendors").innerHTML = state.evv.map((x) => `<div class="de-row between" style="padding:9px 0;border-bottom:1px solid #1e293b"><div><b>${esc(x.v?.business_name || "Vendor")}</b><div class="xs" style="color:#94a3b8">${esc(x.v?.category || "")} · ${esc(x.v?.phone || "")}</div></div>
      <div class="de-row">${x.v?.phone ? `<a class="de-btn xs" href="tel:${esc(x.v.phone)}">${icon("phone", 13)}</a>` : ""}${x.arrived_at ? `<span class="de-pill green">Arrived ${new Date(x.arrived_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>` : `<button class="de-btn xs primary" data-arr="${x.id}">Mark arrived</button>`}</div></div>`).join("") || `<p class="small" style="color:#94a3b8">No vendors on this event.</p>`;
    $$("[data-arr]").forEach((b) => (b.onclick = async () => { await db.update("event_vendors", b.dataset.arr, { arrived_at: new Date().toISOString() }); state = await load(); paint(); }));
    $("#tasks").innerHTML = state.tasks.map((t) => `<label class="de-check" style="padding:7px 0;border-bottom:1px solid #1e293b"><input type="checkbox" data-t="${t.id}" ${t.status === "done" ? "checked" : ""}> <span style="${t.status === "done" ? "text-decoration:line-through;color:#64748b" : ""}">${esc(t.title)}</span></label>`).join("") || `<p class="small" style="color:#94a3b8">No event-day tasks.</p>`;
    $$("[data-t]").forEach((c) => (c.onchange = async () => { try { await api.setTaskStatus(state.tasks.find((t) => t.id === c.dataset.t), c.checked ? "done" : "todo"); } catch (e) { toast(e.message, "err"); } state = await load(); paint(); }));
    $("#incidents").innerHTML = state.incidents.map((i) => `<div style="padding:9px 0;border-bottom:1px solid #1e293b"><div class="de-row between"><span class="de-pill ${i.severity === "critical" || i.severity === "high" ? "red" : i.severity === "medium" ? "amber" : "gray"}">${esc(i.severity)}</span><span class="xs" style="color:#94a3b8">${new Date(i.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${esc(i.reported_by)}</span></div><p class="small" style="margin:6px 0">${esc(i.description)}</p>${i.resolved ? `<span class="xs" style="color:#4ade80">Resolved</span>` : `<button class="de-btn xs" data-res="${i.id}">Mark resolved</button>`}</div>`).join("") || `<p class="small" style="color:#94a3b8">Nothing logged. 🙌</p>`;
    $$("[data-res]").forEach((b) => (b.onclick = async () => { await db.update("incidents", b.dataset.res, { resolved: true, resolved_at: new Date().toISOString() }); state = await load(); paint(); }));
    $("#contacts").innerHTML = [...(ev.emergency_contacts || []).map((c) => ({ ...c, role: "Emergency" })), ...state.team.map((m) => ({ name: m.full_name, phone: m.phone, role: m.role }))]
      .map((c) => `<div class="de-row between" style="padding:7px 0;border-bottom:1px solid #1e293b"><span><b>${esc(c.name)}</b> <span style="color:#94a3b8;text-transform:capitalize">${esc(c.role)}</span></span>${c.phone ? `<span class="de-row"><a class="de-btn xs" href="tel:${esc(c.phone)}">${icon("phone", 13)} Call</a><a class="de-btn xs" target="_blank" href="https://wa.me/${esc(String(c.phone).replace(/\D/g, ""))}">WhatsApp</a></span>` : ""}</div>`).join("") || `<p style="color:#94a3b8">Add emergency contacts on the event overview.</p>`;
    icons();
  }
  paint();
  await flush();
  setInterval(async () => { if (navigator.onLine && !document.hidden) { try { state = await load(); paint(); } catch {} } }, 15000);

  async function flush() {
    const q = queue(); if (!q.length || !navigator.onLine) return;
    for (const code of q) { try { await api.checkIn(ev.id, code, user.full_name + " (offline)"); } catch {} }
    localStorage.removeItem(QUEUE); toast(`Synced ${q.length} offline check-in(s)`); state = await load(); paint(); net();
  }
}

function queue() { return JSON.parse(localStorage.getItem(QUEUE) || "[]"); }
function saveCache(s) { try { localStorage.setItem(CACHE, JSON.stringify({ event: ev, guests: s.guests, tickets: s.tickets, at: Date.now() })); } catch {} }
function extractCode(raw) {
  // QR may hold a bare code, or a URL like ticket.html?code=XXX / ticket.html?g=<guest id>
  try { const u = new URL(raw); return u.searchParams.get("code") || (u.searchParams.get("g") ? "G-" + u.searchParams.get("g") : raw); } catch { return raw; }
}

async function load() {
  try {
    const [guests, tickets, incidents, evvRaw, tasks, team] = await Promise.all([
      db.list("guests", { eq: { event_id: ev.id } }), db.list("tickets", { eq: { event_id: ev.id } }), db.list("incidents", { eq: { event_id: ev.id }, order: ["created_at", "desc"] }),
      db.list("event_vendors", { eq: { event_id: ev.id } }), db.list("tasks", { eq: { event_id: ev.id } }), db.list("workspace_members", { eq: { workspace_id: ev.workspace_id, status: "active" } })]);
    const vendors = evvRaw.length ? await db.list("vendors", { in: { id: evvRaw.map((x) => x.vendor_id) } }) : [];
    const s = { guests, tickets, incidents, evv: evvRaw.map((x) => ({ ...x, v: vendors.find((v) => v.id === x.vendor_id) })), tasks: tasks.filter((t) => ["Event day", "Final prep"].includes(t.phase)), team };
    saveCache(s);
    return s;
  } catch (e) {
    const c = JSON.parse(localStorage.getItem(CACHE) || "null");
    toast("Offline — using the cached guest list", "info");
    return { guests: c?.guests || [], tickets: c?.tickets || [], incidents: [], evv: [], tasks: [], team: [] };
  }
}
