// Client-facing proposal (brief F03). URL: proposal.html?t=<token>. Accept → api.acceptProposal → client + event + invoice + milestones (WF-04).
import { db } from "../db.js";
import { $, esc, params, money, fmtDate, toast, logo, empty } from "../ui.js";
import * as api from "../api.js";

const p = params().t ? await db.findOne("proposals", { eq: { token: params().t } }) : null;
document.body.style.background = "var(--bg-soft)";
if (!p) document.body.innerHTML = `<div class="de-wrap">${empty("Proposal not found or withdrawn.")}</div>`;
else {
  const ws = await db.get("workspaces", p.workspace_id);
  const draw = async () => {
    const inv = p.invoice_id ? await db.get("invoices", p.invoice_id) : null;
    document.body.innerHTML = `<div class="de-wrap" style="max-width:780px"><div class="de-row between mb24">${logo()}<span class="de-pill ${p.status === "accepted" ? "green" : "amber"}">${esc(p.status)}</span></div>
      <div class="de-card" style="padding:34px"><div class="xs mut b" style="letter-spacing:.14em;text-transform:uppercase">Proposal from ${esc(ws.name)}</div><h1 class="de-h2 mt8">${esc(p.title)}</h1>
      <p class="muted">${esc(p.event_type || "")} · ${p.event_date ? fmtDate(p.event_date) : "Date TBC"} · ${p.guest_count || "—"} guests</p>
      <table class="de-table mt24"><tr><th>Service</th><th style="text-align:right">Price</th></tr>${p.packages.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.desc || "")}</div></td><td style="text-align:right">${money(x.price)}</td></tr>`).join("")}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(p.total)}</b></td></tr></table>
      ${p.notes ? `<p class="mt24" style="white-space:pre-line">${esc(p.notes)}</p>` : ""}
      <p class="small muted mt24">Payment plan on acceptance: 20% booking fee now, 40% six weeks before, 40% two weeks before the event. Pay by card, bank transfer or USSD.</p>
      ${p.status === "accepted" ? `<div class="de-card flat center mt24" style="background:#dcfce7"><b>Accepted ${p.accepted_at ? fmtDate(p.accepted_at.slice(0, 10)) : ""}</b>${inv ? `<p><a class="de-btn primary" href="pay.html?kind=invoice&id=${inv.id}">Pay booking fee</a></p>` : ""}</div>`
        : `<div class="de-row end mt24"><a class="de-btn" href="https://wa.me/${esc(String(ws.phone || "").replace(/\D/g, ""))}" target="_blank">Ask a question</a><button class="de-btn primary lg" id="acc">Accept proposal</button></div>`}</div></div>`;
    const a = $("#acc"); if (a) a.onclick = async () => { a.disabled = true; try { await api.acceptProposal(p); Object.assign(p, await db.get("proposals", p.id)); toast("Accepted! Your planner has been notified."); draw(); } catch (e) { toast(e.message, "err"); a.disabled = false; } };
  };
  draw();
}
