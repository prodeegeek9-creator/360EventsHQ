// Downtown Events API Worker (Cloudflare Workers, module syntax).
//
// Everything that needs a SECRET key lives here, never in the browser (brief §6, §9):
//   POST /payments/verify      browser callback after Flutterwave/Paystack checkout -> verify with gateway -> fulfil
//   POST /payments/link        hosted Flutterwave payment link for an invoice or milestone (WF-04 / WF-14)
//   POST /webhooks/flutterwave Flutterwave webhook (verif-hash header)  -> verify -> fulfil (source of truth)
//   POST /webhooks/paystack    Paystack webhook (HMAC-SHA512 signature) -> verify -> fulfil
//   POST /escrow/release       release a vendor booking's escrow after the event (requester, planner team or admin)
//   POST /ai                   Gemini proxy for the five AI action cards (Pro/Agency plans)
//   GET  /health               liveness check
//
// Fulfilment is idempotent on the payment reference: the browser callback and the webhook can both arrive,
// in either order, and the second one is a no-op. Amounts are always recomputed from the database, never
// taken from the client. Every fulfilment is forwarded to n8n (payment.succeeded -> WF-05/WF-06/WF-18).
//
// Secrets (wrangler secret put ...): SUPABASE_SERVICE_ROLE_KEY, FLW_SECRET_KEY, FLW_WEBHOOK_HASH,
// PAYSTACK_SECRET_KEY, GEMINI_API_KEY, N8N_WEBHOOK_SECRET (optional). Plain vars live in wrangler.toml.

const PLAN_PRICES = { free: 0, pro: 15000, agency: 35000, vendor: 8000 };   // keep in sync with assets/js/config.js PLANS
const AI_PLANS = new Set(["pro", "agency"]);

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const route = `${req.method} ${url.pathname.replace(/\/+$/, "") || "/"}`;
    try {
      let out;
      switch (route) {
        case "GET /health": out = { ok: true, service: "downtown-events-api" }; break;
        case "POST /payments/verify": out = await paymentsVerify(req, env, ctx); break;
        case "POST /payments/link": out = await paymentsLink(req, env); break;
        case "POST /webhooks/flutterwave": out = await flutterwaveWebhook(req, env, ctx); break;
        case "POST /webhooks/paystack": out = await paystackWebhook(req, env, ctx); break;
        case "POST /escrow/release": out = await escrowRelease(req, env, ctx); break;
        case "POST /ai": out = await ai(req, env); break;
        default: throw new HttpError(404, "Not found");
      }
      return json(out, 200, cors);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e.stack || e);
      return json({ error: status === 500 ? "Internal error" : e.message }, status, cors);
    }
  },
};

// ------------------------------------------------------------------ helpers
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function corsHeaders(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = !allowed.length || allowed.includes(origin) || allowed.some((a) => a.startsWith("*.") && origin.endsWith(a.slice(1)));
  return { "Access-Control-Allow-Origin": ok ? origin || "*" : allowed[0], "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", Vary: "Origin" };
}

/** Minimal PostgREST client with the service-role key (bypasses RLS: every write here is checked in code). */
function sb(env) {
  const base = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };
  const call = async (path, init = {}) => {
    const r = await fetch(`${base}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    const text = await r.text();
    if (!r.ok) throw new Error(`Supabase ${r.status} on ${path}: ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const q = (filters) => Object.entries(filters).map(([k, v]) => `${encodeURIComponent(k)}=eq.${encodeURIComponent(v)}`).join("&");
  return {
    one: async (table, filters) => (await call(`${table}?${q(filters)}&limit=1`))[0] || null,
    list: (table, filters) => call(`${table}?${q(filters)}`),
    insert: async (table, row) => (await call(table, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) }))[0],
    update: async (table, filters, patch) => call(`${table}?${q(filters)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch) }),
    rpc: (fn, args) => call(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) }),
  };
}

/** The signed-in Supabase user behind the request's bearer token, plus their profile. */
async function requireUser(req, env) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Sign in first");
  const r = await fetch(`${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new HttpError(401, "Session expired — sign in again");
  const user = await r.json();
  const profile = await sb(env).one("profiles", { id: user.id });
  return { user, profile };
}
async function isMember(env, userId, workspaceId) {
  if (!workspaceId) return false;
  const ws = await sb(env).one("workspaces", { id: workspaceId });
  if (ws?.owner_id === userId) return true;
  const m = await sb(env).one("workspace_members", { workspace_id: workspaceId, user_id: userId });
  return m?.status === "active";
}

/** Forward an event to n8n (same contract as the browser bus in assets/js/automations.js). */
async function n8n(env, event, payload, workflow) {
  const db = sb(env);
  let delivered = false, error = null;
  if (env.N8N_WEBHOOK_BASE) {
    try {
      const r = await fetch(`${env.N8N_WEBHOOK_BASE.replace(/\/$/, "")}/${event}`, {
        method: "POST", headers: { "Content-Type": "application/json", ...(env.N8N_WEBHOOK_SECRET ? { "X-DE-Secret": env.N8N_WEBHOOK_SECRET } : {}) },
        body: JSON.stringify({ event, payload, workflow, sent_at: new Date().toISOString(), source: "worker" }),   // same shape as the browser bus
      });
      delivered = r.ok; if (!r.ok) error = `n8n ${r.status}`;
    } catch (e) { error = String(e.message || e); }
  }
  await db.insert("automation_log", { workspace_id: payload.workspace_id || null, event, workflow, payload, delivered, target: env.N8N_WEBHOOK_BASE || null, error }).catch(() => {});
}
async function notify(env, userId, title, body, link) {
  if (userId) await sb(env).insert("notifications", { user_id: userId, type: "payment", title, body: body || "", link: link || "" }).catch(() => {});
}

// ------------------------------------------------------------------ gateways
async function verifyFlutterwave(env, transactionId) {
  const r = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, { headers: { Authorization: `Bearer ${env.FLW_SECRET_KEY}` } });
  const body = await r.json().catch(() => ({}));
  const d = body.data || {};
  if (!r.ok || body.status !== "success" || d.status !== "successful") throw new HttpError(402, "Payment was not successful");
  let meta = d.meta || {};
  if (Array.isArray(meta)) meta = Object.fromEntries(meta.map((m) => [m.metaname, m.metavalue]));
  return { provider: "flutterwave", ref: d.tx_ref, txId: String(d.id), amount: Number(d.amount), currency: d.currency, email: d.customer?.email || "", meta, raw: d };
}
async function verifyPaystack(env, reference) {
  const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` } });
  const body = await r.json().catch(() => ({}));
  const d = body.data || {};
  if (!r.ok || !body.status || d.status !== "success") throw new HttpError(402, "Payment was not successful");
  return { provider: "paystack", ref: d.reference, txId: String(d.id), amount: Number(d.amount) / 100, currency: d.currency, email: d.customer?.email || "", meta: d.metadata || {}, raw: d };
}

// ------------------------------------------------------------------ amounts (always from the database)
async function expectedAmount(env, kind, m) {
  const db = sb(env);
  switch (kind) {
    case "booking_deposit": {
      const b = await db.one("bookings", { id: m.booking_id }); if (!b) throw new HttpError(400, "Unknown booking");
      if (!["accepted", "deposit_paid"].includes(b.status)) throw new HttpError(409, "Booking is not awaiting a deposit");
      return { amount: Number(b.deposit_amount), workspace_id: b.workspace_id };
    }
    case "milestone": {
      const ms = await db.one("payment_schedule", { id: m.milestone_id }); if (!ms) throw new HttpError(400, "Unknown milestone");
      return { amount: Number(ms.amount), workspace_id: ms.workspace_id, invoice_id: ms.invoice_id };
    }
    case "invoice": {
      const inv = await db.one("invoices", { id: m.invoice_id }); if (!inv) throw new HttpError(400, "Unknown invoice");
      return { amount: Number(await db.rpc("invoice_balance", { p_invoice: inv.id })), workspace_id: inv.workspace_id };
    }
    case "ticket": {
      const o = await db.one("orders", { id: m.order_id }); if (!o) throw new HttpError(400, "Unknown order");
      return { amount: Number(o.total), workspace_id: o.workspace_id };
    }
    case "subscription":
    case "vendor_listing": {
      const plan = kind === "vendor_listing" ? "vendor" : m.plan;
      if (!(plan in PLAN_PRICES)) throw new HttpError(400, "Unknown plan");
      const p = PLAN_PRICES[plan];
      return { amount: m.interval === "annual" ? Math.round(p * 12 * 0.8) : p, workspace_id: m.workspace_id || null };
    }
    default: throw new HttpError(400, "Unknown payment kind");
  }
}

// ------------------------------------------------------------------ fulfilment
async function processPayment(env, ctx, v, hint = {}) {
  const db = sb(env);
  const existing = await db.one("payments", { ref: v.ref });
  if (existing) return { ok: true, ref: v.ref, duplicate: true };

  const m = { ...hint, ...v.meta };   // gateway-stored meta wins over the browser's copy
  const kind = m.kind;
  const exp = await expectedAmount(env, kind, m);
  if ((v.currency || "NGN") !== (env.CURRENCY || "NGN")) throw new HttpError(402, "Wrong currency");
  if (v.amount + 0.5 < exp.amount) throw new HttpError(402, `Amount paid (${v.amount}) is less than amount due (${exp.amount})`);

  try {
    await db.insert("payments", {
      ref: v.ref, kind, amount: v.amount, currency: v.currency || "NGN", status: "success", provider: v.provider, provider_tx_id: v.txId,
      workspace_id: exp.workspace_id || null, booking_id: m.booking_id || null, order_id: m.order_id || null,
      invoice_id: m.invoice_id || exp.invoice_id || null, milestone_id: m.milestone_id || null, payer_email: v.email, raw: v.raw,
    });
  } catch (e) {
    if (String(e.message).includes("23505")) return { ok: true, ref: v.ref, duplicate: true };   // lost a race with the webhook
    throw e;
  }

  const out = await FULFIL[kind](env, m, v, exp);
  ctx.waitUntil(n8n(env, "payment.succeeded", { ref: v.ref, kind, amount: v.amount, email: v.email, workspace_id: exp.workspace_id, ...pick(m, ["booking_id", "order_id", "invoice_id", "milestone_id", "plan"]) }, "WF-05"));
  return { ok: true, ref: v.ref, ...out };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] != null).map((k) => [k, o[k]]));

const FULFIL = {
  async booking_deposit(env, m, v) {
    const db = sb(env);
    const [b] = await db.update("bookings", { id: m.booking_id }, { status: "deposit_paid", escrow_status: "held" });
    const evv = await db.one("event_vendors", { booking_id: b.id });
    if (evv) {
      await db.update("event_vendors", { id: evv.id }, { status: "confirmed", amount_paid: Number(evv.amount_paid || 0) + Number(b.deposit_amount) });
      const bi = b.event_id && (await db.one("budget_items", { event_id: b.event_id, vendor_id: b.vendor_id }));
      if (bi) await db.update("budget_items", { id: bi.id }, { committed: b.amount, actual: Number(bi.actual || 0) + Number(b.deposit_amount) });
    }
    if (b.event_date) await db.insert("vendor_availability", { vendor_id: b.vendor_id, date: b.event_date, status: "booked", booking_id: b.id }).catch(() => {});
    const vendor = await db.one("vendors", { id: b.vendor_id });
    await notify(env, vendor?.owner_id, "Deposit secured in escrow", b.event_date, "vendor-dashboard.html#bookings");
    await n8n(env, "booking.deposit_paid", { booking_id: b.id, amount: b.deposit_amount, vendor_email: vendor?.email, vendor_phone: vendor?.phone, workspace_id: b.workspace_id }, "WF-18");
    return { booking_id: b.id };
  },
  async milestone(env, m, v) {
    const db = sb(env);
    const [ms] = await db.update("payment_schedule", { id: m.milestone_id }, { status: "paid", paid_at: today(), flutterwave_tx_ref: v.ref });
    await refreshInvoice(env, ms.invoice_id);
    return { milestone_id: ms.id };
  },
  async invoice(env, m, v) {
    const db = sb(env);
    for (const status of ["pending", "overdue"]) await db.update("payment_schedule", { invoice_id: m.invoice_id, status }, { status: "paid", paid_at: today(), flutterwave_tx_ref: v.ref });
    const [inv] = await db.update("invoices", { id: m.invoice_id }, { status: "paid", paid_at: today(), flutterwave_tx_ref: v.ref, paid_extra: v.amount });
    await ownerNotice(env, inv.workspace_id, `Invoice ${inv.number} paid`, `₦${v.amount.toLocaleString("en-NG")}`, "dashboard.html#finance");
    return { invoice_id: inv.id };
  },
  async ticket(env, m, v) {
    const tickets = await sb(env).rpc("issue_tickets", { p_order: m.order_id, p_ref: v.ref });
    await n8n(env, "ticket.purchased", { order_id: m.order_id, email: v.email, tickets }, "WF-18");
    return { order_id: m.order_id, tickets };
  },
  async subscription(env, m, v) { return activatePlan(env, m.plan, m, v); },
  async vendor_listing(env, m, v) { return activatePlan(env, "vendor", m, v); },
};

async function refreshInvoice(env, invoiceId) {
  const db = sb(env);
  const bal = Number(await db.rpc("invoice_balance", { p_invoice: invoiceId }));
  const [inv] = await db.update("invoices", { id: invoiceId }, { status: bal <= 0 ? "paid" : "partial", paid_at: bal <= 0 ? today() : null });
  await ownerNotice(env, inv.workspace_id, bal <= 0 ? `Invoice ${inv.number} fully paid` : `Payment received on ${inv.number}`, bal > 0 ? `Balance ₦${bal.toLocaleString("en-NG")}` : "", "dashboard.html#finance");
}
async function ownerNotice(env, workspaceId, title, body, link) {
  const ws = await sb(env).one("workspaces", { id: workspaceId });
  await notify(env, ws?.owner_id, title, body, link);
}
async function activatePlan(env, plan, m, v) {
  const db = sb(env);
  const expires_at = addDays(today(), m.interval === "annual" ? 365 : 30);
  const row = { plan, interval: m.interval === "annual" ? "annual" : "monthly", status: "active", started_at: today(), expires_at, last_payment_at: today(), flutterwave_tx_ref: v.ref };
  const filter = m.workspace_id ? { workspace_id: m.workspace_id } : { owner_id: m.user_id };
  if (!m.workspace_id && !m.user_id) throw new HttpError(400, "Missing workspace or user for subscription");
  const cur = await db.one("subscriptions", filter);
  if (cur) await db.update("subscriptions", { id: cur.id }, row);
  else await db.insert("subscriptions", { ...row, workspace_id: m.workspace_id || null, owner_id: m.user_id || null });
  if (m.workspace_id && plan !== "vendor") await db.update("workspaces", { id: m.workspace_id }, { plan, plan_expires_at: expires_at });
  await n8n(env, "subscription.paid", { user_id: m.user_id, workspace_id: m.workspace_id, plan, interval: row.interval, amount: v.amount, email: v.email }, "WF-06");
  return { plan, expires_at };
}

// ------------------------------------------------------------------ routes
async function paymentsVerify(req, env, ctx) {
  const body = await req.json();
  let v;
  if (body.gateway === "paystack") v = await verifyPaystack(env, body.reference);
  else v = await verifyFlutterwave(env, body.transaction_id);
  if (body.tx_ref && v.provider === "flutterwave" && body.tx_ref !== v.ref) throw new HttpError(400, "Reference mismatch");
  return processPayment(env, ctx, v, pick(body, ["kind", "booking_id", "order_id", "invoice_id", "milestone_id", "workspace_id", "plan", "interval", "user_id"]));
}

async function flutterwaveWebhook(req, env, ctx) {
  if (!env.FLW_WEBHOOK_HASH || req.headers.get("verif-hash") !== env.FLW_WEBHOOK_HASH) throw new HttpError(401, "Bad signature");
  const body = await req.json();
  const d = body.data || {};
  if (body.event !== "charge.completed" || d.status !== "successful") return { ignored: true };
  const v = await verifyFlutterwave(env, d.id);   // never trust the webhook body itself
  return processPayment(env, ctx, v);
}

async function paystackWebhook(req, env, ctx) {
  const raw = await req.text();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.PAYSTACK_SECRET_KEY || ""), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!env.PAYSTACK_SECRET_KEY || sig !== req.headers.get("x-paystack-signature")) throw new HttpError(401, "Bad signature");
  const body = JSON.parse(raw);
  if (body.event !== "charge.success") return { ignored: true };
  const v = await verifyPaystack(env, body.data.reference);
  return processPayment(env, ctx, v);
}

async function paymentsLink(req, env) {
  const { user } = await requireUser(req, env);
  const body = await req.json();
  const kind = body.milestone_id ? "milestone" : "invoice";
  const exp = await expectedAmount(env, kind, body);
  if (!(await isMember(env, user.id, exp.workspace_id))) throw new HttpError(403, "Not your workspace");
  if (exp.amount <= 0) throw new HttpError(409, "Nothing left to pay");
  const site = (env.SITE_URL || "").replace(/\/$/, "");
  const r = await fetch("https://api.flutterwave.com/v3/payments", {
    method: "POST", headers: { Authorization: `Bearer ${env.FLW_SECRET_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      tx_ref: body.tx_ref, amount: exp.amount, currency: env.CURRENCY || "NGN",
      redirect_url: `${site}/pay.html?kind=${kind}&id=${encodeURIComponent(body.milestone_id || body.invoice_id)}&done=1`,
      customer: { email: body.email, name: body.name || body.email },
      meta: { kind, invoice_id: body.invoice_id || exp.invoice_id, milestone_id: body.milestone_id || null, workspace_id: exp.workspace_id },
      customizations: { title: env.BRAND || "Downtown Events", description: body.description || "Event payment" },
      payment_options: "card,banktransfer,ussd",
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status !== "success") throw new HttpError(502, d.message || "Could not create payment link");
  return { link: d.data.link, amount: exp.amount };
}

async function escrowRelease(req, env, ctx) {
  const { user, profile } = await requireUser(req, env);
  const { booking_id } = await req.json();
  const db = sb(env);
  const b = await db.one("bookings", { id: booking_id });
  if (!b) throw new HttpError(404, "Booking not found");
  const allowed = profile?.role === "admin" || b.requester_id === user.id || (await isMember(env, user.id, b.workspace_id));
  if (!allowed) throw new HttpError(403, "Only the client or an admin can release this escrow");
  if (b.status !== "deposit_paid" || b.escrow_status !== "held") throw new HttpError(409, "Nothing held in escrow for this booking");
  if (b.event_date && b.event_date > today() && profile?.role !== "admin") throw new HttpError(409, "Escrow can be released after the event date");
  const pct = Number(env.PLATFORM_FEE_PERCENT || 5);
  const fee = Math.round(Number(b.deposit_amount) * pct / 100);
  const [nb] = await db.update("bookings", { id: b.id }, { status: "completed", escrow_status: "released", released_at: new Date().toISOString(), delivered_at: b.delivered_at || new Date().toISOString(), platform_fee: fee, payout_status: "pending" });
  const vendor = await db.one("vendors", { id: b.vendor_id });
  await notify(env, b.requester_id, "How was your vendor?", "Leave a review", `vendor.html?id=${b.vendor_id}#reviews`);
  await notify(env, vendor?.owner_id, "Escrow released", `₦${(Number(b.deposit_amount) - fee).toLocaleString("en-NG")} is on its way to your bank`, "vendor-dashboard.html#earnings");
  // WF-19 performs the actual bank transfer (Flutterwave Transfers) to the vendor's payout account.
  ctx.waitUntil(n8n(env, "booking.completed", { booking_id: b.id, vendor_id: b.vendor_id, payout_amount: Number(b.deposit_amount) - fee, platform_fee: fee, vendor_email: vendor?.email, workspace_id: b.workspace_id }, "WF-19"));
  return { booking: nb };
}

// ------------------------------------------------------------------ AI (Gemini)
const AI_PROMPTS = {
  timeline: "Write a phase-by-phase planning timeline from today until the event date, with concrete dated steps and post-event follow-ups.",
  budget: "Estimate a realistic budget in Nigerian Naira broken down by category, using the event type, city and guest count. Show amounts and percentages, and flag where the stated budget is tight.",
  vendor_email: "Write a short, professional email to a vendor. Include a subject line.",
  run_sheet: "Build a minute-by-minute run-of-show for the event day, with times, owner and notes columns in plain text.",
  client_email: "Draft a warm, professional email to the client. Include a subject line.",
};
async function ai(req, env) {
  const { user } = await requireUser(req, env);
  const { action, input = "", context = {} } = await req.json();
  if (!AI_PROMPTS[action]) throw new HttpError(400, "Unknown AI action");
  const wsId = context.event?.workspace_id;
  if (!(await isMember(env, user.id, wsId))) throw new HttpError(403, "Not your workspace");
  const ws = await sb(env).one("workspaces", { id: wsId });
  if (!AI_PLANS.has(ws?.plan)) throw new HttpError(402, "AI actions are on the Pro and Agency plans");
  const model = env.GEMINI_MODEL || "gemini-flash-latest";
  const prompt = [
    "You are the planning assistant inside Downtown Events, an event management platform for planners in Nigeria and Africa.",
    "Write in clear British English, plain text (no Markdown tables), ready to paste into WhatsApp or email. Use ₦ for money.",
    `Task: ${AI_PROMPTS[action]}`,
    input ? `Planner's note: ${String(input).slice(0, 2000)}` : "",
    `Event data (JSON): ${JSON.stringify(context).slice(0, 12000)}`,
  ].filter(Boolean).join("\n\n");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, d.error?.message || "AI service unavailable");
  const text = (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
  if (!text) throw new HttpError(502, "AI returned no text — try again");
  return { text, model };
}
