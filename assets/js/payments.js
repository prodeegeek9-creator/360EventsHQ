// Payments. Primary gateway: Flutterwave (brief §6). Fallback: Paystack. Demo: simulated dialog.
// Production flow:
//   browser -> FlutterwaveCheckout (public key) -> callback(transaction_id)
//   -> Cloudflare Worker  POST /payments/verify  (uses the SECRET key, writes the payments row)
//   Flutterwave also calls the Worker webhook /webhooks/flutterwave -> n8n WF-05 (source of truth).
// Invoices/milestones can instead get a hosted payment LINK from the Worker (/payments/link) — WF-04/WF-14.
import { CONFIG } from "./config.js";
import { db, uid } from "./db.js";
import { modal, money, esc } from "./ui.js";
import { emit } from "./automations.js";

export const newRef = (prefix = "DE") => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

function load(src, globalName) {
  if (window[globalName]) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load payment gateway")); document.head.appendChild(s); });
}

export async function worker(path, body) {
  if (!CONFIG.WORKER_URL) throw new Error("WORKER_URL is not configured (see docs/SETUP.md)");
  const headers = { "Content-Type": "application/json" };
  if (db.mode === "supabase") { const { data } = await db.sb.auth.getSession(); if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`; }
  const r = await fetch(CONFIG.WORKER_URL.replace(/\/$/, "") + path, { method: "POST", headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`);
  return r.json();
}

/**
 * Charge a customer now (checkout popup).
 * p = { email, name?, phone?, amount, kind, description, booking_id?, order_id?, invoice_id?, milestone_id?, workspace_id? }
 * kind: booking_deposit | ticket | subscription | invoice | milestone | vendor_listing
 */
export async function pay(p) {
  const ref = newRef({ ticket: "TIX", subscription: "SUB", invoice: "INV", milestone: "MIL", vendor_listing: "VEN" }[p.kind] || "DEP");
  if (!p.amount) return record(p, ref, "free");
  const meta = { kind: p.kind, booking_id: p.booking_id, order_id: p.order_id, invoice_id: p.invoice_id, milestone_id: p.milestone_id, workspace_id: p.workspace_id, plan: p.plan, interval: p.interval, user_id: p.user_id };

  if (CONFIG.FLUTTERWAVE_PUBLIC_KEY) {
    await load("https://checkout.flutterwave.com/v3.js", "FlutterwaveCheckout");
    return new Promise((resolve, reject) => {
      let done = false;
      window.FlutterwaveCheckout({
        public_key: CONFIG.FLUTTERWAVE_PUBLIC_KEY, tx_ref: ref, amount: p.amount, currency: CONFIG.CURRENCY,
        payment_options: "card,banktransfer,ussd", meta,
        customer: { email: p.email, name: p.name || p.email, phone_number: p.phone || "" },
        customizations: { title: CONFIG.BRAND, description: p.description },
        callback: (resp) => {
          done = true;
          worker("/payments/verify", { gateway: "flutterwave", transaction_id: resp.transaction_id, tx_ref: ref, expected_amount: p.amount, ...meta })
            .then(() => resolve({ ref, status: "success" })).catch(reject);
        },
        onclose: () => { if (!done) reject(new Error("Payment cancelled")); },
      });
    });
  }
  if (CONFIG.PAYSTACK_PUBLIC_KEY) {
    await load("https://js.paystack.co/v1/inline.js", "PaystackPop");
    return new Promise((resolve, reject) => {
      window.PaystackPop.setup({
        key: CONFIG.PAYSTACK_PUBLIC_KEY, email: p.email, amount: Math.round(p.amount * 100), currency: CONFIG.CURRENCY, ref, metadata: meta,
        callback: (resp) => worker("/payments/verify", { gateway: "paystack", reference: resp.reference, expected_amount: p.amount, ...meta }).then(() => resolve({ ref, status: "success" })).catch(reject),
        onClose: () => reject(new Error("Payment cancelled")),
      }).openIframe();
    });
  }
  // demo
  return new Promise((resolve, reject) => {
    const m = modal(`
      <h3 class="de-h3">Complete payment</h3>
      <p class="muted">${esc(p.description)}</p>
      <div class="de-paybox"><span>Amount</span><b>${money(p.amount)}</b></div>
      <div class="de-paymethods"><span class="on">Card</span><span>Bank transfer</span><span>USSD</span></div>
      <p class="muted small">Demo mode — no money moves. Add a Flutterwave public key in <code>assets/js/env.js</code> to take real payments.</p>
      <div class="de-row end" style="margin-top:18px"><button class="de-btn ghost" data-x>Cancel</button><button class="de-btn primary" data-ok>Pay ${money(p.amount)}</button></div>`,
      { onClose: () => reject(new Error("Payment cancelled")) });
    m.el.querySelector("[data-x]").onclick = () => m.close();
    m.el.querySelector("[data-ok]").onclick = async (e) => { e.target.disabled = true; const r = await record(p, ref, "demo"); m.el.closest(".de-modal-wrap").remove(); resolve(r); };
  });
}

/** Hosted payment link for invoices/milestones (sent by WhatsApp/email). */
export async function paymentLink(p) {
  const ref = newRef(p.kind === "milestone" ? "MIL" : "INV");
  if (CONFIG.WORKER_URL && CONFIG.FLUTTERWAVE_PUBLIC_KEY) {
    const r = await worker("/payments/link", { tx_ref: ref, amount: p.amount, email: p.email, name: p.name, description: p.description, invoice_id: p.invoice_id, milestone_id: p.milestone_id, workspace_id: p.workspace_id });
    return { ref, url: r.link };
  }
  const q = new URLSearchParams({ ref, kind: p.kind, id: p.milestone_id || p.invoice_id });
  return { ref, url: `${location.origin}${location.pathname.replace(/[^/]*$/, "")}pay.html?${q}` };
}

async function record(p, ref, provider) {
  if (db.mode === "demo") {
    await db.insert("payments", { id: uid("pay_"), kind: p.kind, ref, amount: p.amount, currency: CONFIG.CURRENCY, status: "success",
      booking_id: p.booking_id || null, order_id: p.order_id || null, invoice_id: p.invoice_id || null, milestone_id: p.milestone_id || null,
      workspace_id: p.workspace_id || null, payer_email: p.email, provider });
  }
  await emit("payment.succeeded", { ref, kind: p.kind, amount: p.amount, email: p.email, booking_id: p.booking_id, order_id: p.order_id, invoice_id: p.invoice_id, milestone_id: p.milestone_id });
  return { ref, status: "success" };
}
