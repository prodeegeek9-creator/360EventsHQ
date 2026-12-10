// Hosted payment page for invoice / milestone links (WF-04, WF-14). URL: pay.html?kind=invoice|milestone&id=<id>
// In production the Worker returns a Flutterwave hosted link instead; this page is the fallback and the demo.
import { db } from "../db.js";
import { $, esc, params, money, fmtDate, toast, logo, empty } from "../ui.js";
import * as api from "../api.js";

const q = params();
document.body.style.background = "var(--bg-soft)";
let ms = q.kind === "milestone" ? await db.get("payment_schedule", q.id) : null;
let inv = q.kind === "invoice" ? await db.get("invoices", q.id) : ms ? await db.get("invoices", ms.invoice_id) : null;
if (!inv) document.body.innerHTML = `<div class="de-wrap">${empty("Payment link not found.")}</div>`;
else {
  const ws = await db.get("workspaces", inv.workspace_id);
  const client = inv.client_id ? await db.get("clients", inv.client_id) : null;
  const ev = inv.event_id ? await db.get("events", inv.event_id) : null;
  const draw = async () => {
    const all = await db.list("payment_schedule", { eq: { invoice_id: inv.id }, order: ["due_date", "asc"] });
    const bal = await api.invoiceBalance(inv);
    const amount = ms ? (ms.status === "paid" ? 0 : ms.amount) : bal;
    document.body.innerHTML = `<div class="de-wrap" style="max-width:560px"><div class="center mb24">${logo()}</div><div class="de-card" style="padding:28px">
      <div class="small muted">${esc(ws.name)} · ${esc(inv.number)}</div><h1 class="de-h3 mt8">${ms ? esc(ms.label) : "Invoice balance"}${ev ? ` — ${esc(ev.title)}` : ""}</h1>
      <div class="de-paybox"><span>Amount due</span><b>${money(amount)}</b></div>
      <table class="de-table small">${all.map((m) => `<tr><td>${esc(m.label)}</td><td>${fmtDate(m.due_date)}</td><td>${money(m.amount)}</td><td>${m.status === "paid" ? `<span class="de-pill green">Paid</span>` : `<span class="de-pill amber">Due</span>`}</td></tr>`).join("")}</table>
      ${amount > 0 ? `<label class="de-field mt16"><span>Your email for the receipt</span><input id="em" type="email" value="${esc(client?.email || "")}"></label><button class="de-btn primary lg block mt16" id="pay">Pay ${money(amount)}</button><p class="xs mut center mt8">Card · Bank transfer · USSD · Secured by Flutterwave</p>`
        : `<div class="de-card flat center mt16" style="background:#dcfce7"><b>Paid — thank you!</b><p class="small">Balance remaining on this invoice: ${money(bal)}</p></div>`}
      ${client?.portal_token ? `<p class="center small mt16"><a class="de-link" href="portal.html?t=${esc(client.portal_token)}">Open your client portal</a></p>` : ""}</div></div>`;
    const b = $("#pay");
    if (b) b.onclick = async () => { b.disabled = true; try { const em = $("#em").value || client?.email; ms ? await api.payMilestone(ms, em) : await api.payInvoice(inv, em); toast("Payment received. Receipt sent."); inv = await db.get("invoices", inv.id); if (ms) ms = await db.get("payment_schedule", ms.id); draw(); } catch (e) { toast(e.message, "err"); b.disabled = false; } };
  };
  draw();
}
