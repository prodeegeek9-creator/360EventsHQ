#!/usr/bin/env python3
"""Generates the n8n workflow exports in n8n/workflows/*.json (import them in n8n: Workflows > Import from file).

Every workflow has the same shape so it is easy to read and change in the n8n editor:

  Trigger (Webhook per domain event, or Schedule)  ->  "Build messages" (Code)  ->  IF channel = whatsapp
        -> "WhatsApp (GreenAPI)" (HTTP Request)   -> "Log"   (Code: writes notifications_log)
        -> "Email (SMTP)"        (Send Email)     -> "Log"

"Build messages" re-reads everything it needs from Supabase by id (webhook bodies from the browser are never
trusted for anything but ids), does any database work (e.g. marking reminders sent), and returns one item per
message: { channel: whatsapp|email, chatId|to, message|subject+html, workspace_id, event_id, message_type }.

Run:  python3 n8n/build.py
"""
import json, os, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "workflows")

# Shared prelude for every "Build messages" Code node. Needs these n8n environment variables
# (Settings > Variables, or the container env with N8N_BLOCK_ENV_ACCESS_IN_NODE=false):
#   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_URL, N8N_WEBHOOK_SECRET (same value as the Worker's), FLW_SECRET_KEY (WF-19 only)
PRELUDE = r"""
const SB = $env.SUPABASE_URL.replace(/\/$/, ''), KEY = $env.SUPABASE_SERVICE_ROLE_KEY;
const APP = ($env.APP_URL || 'https://downtownevents.com').replace(/\/$/, '');
const sb = (path, method = 'GET', body) => this.helpers.httpRequest({ method, url: `${SB}/rest/v1/${path}`, json: true, body,
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' } });
const one = async (path) => (await sb(path + (path.includes('?') ? '&' : '?') + 'limit=1'))[0] || null;
const enc = encodeURIComponent;
const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
const day = (d) => d ? new Date(d + (String(d).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const isoDay = (offset = 0) => { const d = new Date(Date.now() + 3600e3); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); }; // Lagos = UTC+1
const msisdn = (p) => { let s = String(p || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '234' + s.slice(1); return s.length >= 11 ? s : ''; };
const layout = (title, html) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1b18;line-height:1.5"><div style="padding:20px 0 8px;font-weight:700;font-size:18px">Downtown <span style="color:#b5552f">Events</span></div><h2 style="font-size:20px;margin:8px 0 12px">${title}</h2>${html}<p style="color:#8a847c;font-size:12px;margin-top:32px;border-top:1px solid #eee;padding-top:12px">Sent with Downtown Events · <a href="${APP}" style="color:#8a847c">${APP.replace(/^https?:\/\//, '')}</a></p></div>`;
const btn = (href, label) => `<p style="margin:20px 0"><a href="${href}" style="background:#b5552f;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:600">${label}</a></p>`;
const out = [];
const wa = (phone, message, meta = {}) => { const n = msisdn(phone); if (n) out.push({ json: { channel: 'whatsapp', chatId: `${n}@c.us`, to: n, message, ...meta } }); };
const mail = (to, subject, html, meta = {}) => { if (to) out.push({ json: { channel: 'email', to, subject, html: layout(subject, html), ...meta } }); };
const inbound = $input.first().json || {};
const body = inbound.body || {};
const p = body.payload || {};
const event = body.event || '';
const requireSecret = () => { const h = inbound.headers || {}; if ($env.N8N_WEBHOOK_SECRET && h['x-de-secret'] !== $env.N8N_WEBHOOK_SECRET) throw new Error('Rejected: missing or wrong X-DE-Secret'); };
const owner = async (wsId) => { const ws = await one(`workspaces?id=eq.${enc(wsId)}`); const pr = ws && ws.owner_id ? await one(`profiles?id=eq.${enc(ws.owner_id)}`) : null; return { ws, email: (pr && pr.email) || (ws && ws.email), phone: (pr && pr.phone) || (ws && ws.phone), name: (pr && pr.full_name) || (ws && ws.name) }; };
"""

TAIL = "\nreturn out;\n"

LOG_JS = r"""
const SB = $env.SUPABASE_URL.replace(/\/$/, ''), KEY = $env.SUPABASE_SERVICE_ROLE_KEY;
// Send nodes replace each item with the provider response; itemMatching() walks back to the message that produced it.
const rows = $input.all().map((i, k) => { const b = $('Build messages').itemMatching(k).json;
  return { workspace_id: b.workspace_id || null, event_id: b.event_id || null, channel: b.channel, recipient: b.to || '', message_type: b.message_type || '',
    status: i.json.error ? 'failed' : 'sent', error: i.json.error ? String(i.json.error.message || i.json.error).slice(0, 500) : null, sent_at: new Date().toISOString() }; });
if (rows.length) await this.helpers.httpRequest({ method: 'POST', url: `${SB}/rest/v1/notifications_log`, json: true, body: rows,
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' } });
return [{ json: { logged: rows.length } }];
"""

WF = []
def wf(id, name, description, code, events=None, cron=None, secret=False):
    WF.append(dict(id=id, name=name, description=description, code=code, events=events or [], cron=cron, secret=secret))

# ---------------------------------------------------------------------------------------------------- WF-01
wf("WF-01", "RSVP confirmation + QR pass", "Guest RSVPs on the event site (or is invited): send confirmation with a link to their QR pass.",
   events=["rsvp.submitted", "invites.sent"], code=r"""
if (event === 'invites.sent') {
  const e = await one(`events?id=eq.${enc(p.event_id)}`); if (!e) return [];
  const site = await one(`event_sites?event_id=eq.${enc(e.id)}&published=eq.true`);
  const link = site ? `https://${site.subdomain}.${APP.replace(/^https?:\/\//, '')}` : `${APP}/site.html?s=${enc(e.slug)}`;
  const ids = (p.guest_ids || []).map(enc).join(',');
  const guests = ids ? await sb(`guests?id=in.(${ids})`) : [];
  for (const g of guests) {
    const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'invitation' };
    wa(g.phone, `Hello ${g.full_name.split(' ')[0]} ✨\n\nYou're invited to *${e.title}*\n${day(e.date)}${e.start_time ? ' · ' + e.start_time : ''}\n${e.venue || ''}\n\nPlease RSVP here: ${link}`, meta);
    mail(g.email, `You're invited: ${e.title}`, `<p>Hello ${g.full_name},</p><p>You're invited to <b>${e.title}</b> on <b>${day(e.date)}</b>${e.venue ? ' at ' + e.venue : ''}.</p>${btn(link, 'View invitation & RSVP')}`, meta);
  }
  return out;
}
const g = await one(`guests?id=eq.${enc(p.guest_id)}`); if (!g) return [];
const e = await one(`events?id=eq.${enc(g.event_id)}`);
const pass = `${APP}/ticket.html?g=${enc(g.id)}`;
const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'rsvp_confirmation' };
if (g.rsvp_status === 'attending') {
  wa(g.phone, `Thank you ${g.full_name.split(' ')[0]}! 🎉 Your RSVP for *${e.title}* is confirmed.\n\n📅 ${day(e.date)}${e.start_time ? ' · ' + e.start_time : ''}\n📍 ${e.venue || 'Venue to be shared'}\n\nYour QR entry pass: ${pass}\nShow it at the door for fast check-in.`, meta);
  mail(g.email, `You're confirmed for ${e.title}`, `<p>Hello ${g.full_name},</p><p>Your RSVP is confirmed. Here are the details:</p><p><b>${e.title}</b><br>${day(e.date)} ${e.start_time || ''}<br>${e.venue || ''}</p>${btn(pass, 'Open my QR pass')}<p>Show the QR code at the entrance.</p>`, meta);
} else if (g.rsvp_status === 'declined') {
  mail(g.email, `Thanks for letting us know`, `<p>Hello ${g.full_name}, thanks for replying. We'll miss you at <b>${e.title}</b>.</p>`, { ...meta, message_type: 'rsvp_declined' });
}
""")

# ---------------------------------------------------------------------------------------------------- WF-02
wf("WF-02", "RSVP reminder 72h before", "Daily 09:00: guests of events in 3 days who haven't replied get a nudge; attending guests get a reminder with their pass.",
   cron="0 9 * * *", code=r"""
const events = await sb(`events?date=eq.${isoDay(3)}&status=in.(planning,confirmed)`);
for (const e of events) {
  const site = await one(`event_sites?event_id=eq.${enc(e.id)}`);
  const link = site ? `${APP}/site.html?s=${enc(site.subdomain)}` : APP;
  const guests = await sb(`guests?event_id=eq.${enc(e.id)}&reminder_sent=eq.false&rsvp_status=in.(pending,invited,attending)`);
  for (const g of guests) {
    const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'rsvp_reminder' };
    if (g.rsvp_status === 'attending') wa(g.phone, `Reminder: *${e.title}* is in 3 days (${day(e.date)}). 📍 ${e.venue || ''}\nYour QR pass: ${APP}/ticket.html?g=${enc(g.id)}`, meta);
    else { wa(g.phone, `Hi ${g.full_name.split(' ')[0]}, we haven't received your RSVP for *${e.title}* on ${day(e.date)}. Please reply here: ${link}`, meta);
           mail(g.email, `Please RSVP: ${e.title}`, `<p>Hi ${g.full_name}, the event is in 3 days and we haven't heard from you.</p>${btn(link, 'RSVP now')}`, meta); }
    await sb(`guests?id=eq.${enc(g.id)}`, 'PATCH', { reminder_sent: true });
  }
}
""")

# ---------------------------------------------------------------------------------------------------- WF-03
wf("WF-03", "Task reminders (daily 08:00)", "Daily 08:00 digest to each assignee (or the workspace owner) of tasks due today or overdue.",
   cron="0 8 * * *", code=r"""
const tasks = await sb(`tasks?status=neq.done&due_date=lte.${isoDay(0)}&select=*,events(title,workspace_id,status)`);
const byPerson = {};
for (const t of tasks) {
  if (!t.events || ['completed', 'cancelled', 'archived'].includes(t.events.status)) continue;
  const key = t.assignee_id || 'owner:' + t.workspace_id; (byPerson[key] = byPerson[key] || []).push(t);
}
for (const [key, list] of Object.entries(byPerson)) {
  let to;
  if (key.startsWith('owner:')) to = await owner(key.slice(6)); else { const pr = await one(`profiles?id=eq.${enc(key)}`); to = { email: pr && pr.email, phone: pr && pr.phone, name: pr && pr.full_name }; }
  const lines = list.slice(0, 15).map((t) => `• ${t.title} — ${t.events.title}${t.due_date < isoDay(0) ? ' (overdue)' : ''}`);
  const meta = { workspace_id: list[0].workspace_id, message_type: 'task_digest' };
  wa(to.phone, `Good morning ${String(to.name || '').split(' ')[0]} ☀️\nYou have ${list.length} task(s) due:\n\n${lines.join('\n')}\n\nOpen: ${APP}/dashboard.html#tasks`, meta);
  mail(to.email, `${list.length} task(s) due today`, `<ul>${list.map((t) => `<li><b>${t.title}</b> — ${t.events.title} (${day(t.due_date)})</li>`).join('')}</ul>${btn(APP + '/dashboard.html#tasks', 'Open my tasks')}`, meta);
}
""")

# ---------------------------------------------------------------------------------------------------- WF-04
wf("WF-04", "Invoice & proposal delivery", "Proposal sent/accepted and invoice created: deliver the link to the client by WhatsApp and email.",
   events=["invoice.created", "proposal.sent", "proposal.accepted"], code=r"""
if (event === 'invoice.created') {
  const inv = await one(`invoices?id=eq.${enc(p.invoice_id)}`); if (!inv) return [];
  const c = inv.client_id ? await one(`clients?id=eq.${enc(inv.client_id)}`) : null; if (!c) return [];
  const o = await owner(inv.workspace_id);
  const link = `${APP}/pay.html?kind=invoice&id=${enc(inv.id)}`;
  const meta = { workspace_id: inv.workspace_id, event_id: inv.event_id, message_type: 'invoice' };
  wa(c.phone, `Hello ${c.full_name.split(' ')[0]}, ${o.ws.name} has sent you invoice ${inv.number} for ${naira(inv.amount)}.\n\nView and pay securely (card, transfer or USSD): ${link}\nYour client portal: ${APP}/portal.html?t=${c.portal_token}`, meta);
  mail(c.email, `Invoice ${inv.number} from ${o.ws.name}`, `<p>Hello ${c.full_name},</p><p>Please find invoice <b>${inv.number}</b> for <b>${naira(inv.amount)}</b>${inv.due_date ? `, due ${day(inv.due_date)}` : ''}.</p>${btn(link, 'View & pay invoice')}<p>You can follow every payment milestone in <a href="${APP}/portal.html?t=${c.portal_token}">your client portal</a>.</p>`, meta);
  return out;
}
const pr = await one(`proposals?id=eq.${enc(p.proposal_id)}`); if (!pr) return [];
const o = await owner(pr.workspace_id);
const c = pr.client_id ? await one(`clients?id=eq.${enc(pr.client_id)}`) : pr.lead_id ? await one(`leads?id=eq.${enc(pr.lead_id)}`) : null;
const meta = { workspace_id: pr.workspace_id, message_type: event };
if (event === 'proposal.sent' && c) {
  const link = `${APP}/proposal.html?t=${pr.token}`;
  wa(c.phone, `Hello ${c.full_name.split(' ')[0]}, ${o.ws.name} has prepared a proposal for your event: *${pr.title}*.\n\nReview and accept online: ${link}`, meta);
  mail(c.email, `Your event proposal from ${o.ws.name}`, `<p>Hello ${c.full_name},</p><p>Your proposal <b>${pr.title}</b> is ready (total ${naira(pr.total)}).</p>${btn(link, 'Review proposal')}`, meta);
}
if (event === 'proposal.accepted') {
  wa(o.phone, `✅ ${c ? c.full_name : 'Your client'} accepted the proposal "${pr.title}" (${naira(pr.total)}). The event, invoice and milestones are ready: ${APP}/dashboard.html#events`, meta);
  mail(o.email, `Proposal accepted: ${pr.title}`, `<p>${c ? c.full_name : 'Your client'} accepted <b>${pr.title}</b> for ${naira(pr.total)}.</p>${btn(APP + '/dashboard.html#events', 'Open the event')}`, meta);
}
""")

# ---------------------------------------------------------------------------------------------------- WF-05
wf("WF-05", "Payment received (receipt + planner alert)", "Fired by the Worker after it verified and recorded a payment. Sends the payer a receipt and alerts the planner.",
   events=["payment.succeeded"], secret=True, code=r"""
requireSecret();
const pay = await one(`payments?ref=eq.${enc(p.ref)}`); if (!pay) return [];
const meta = { workspace_id: pay.workspace_id, message_type: 'receipt_' + pay.kind };
const label = { booking_deposit: 'Vendor booking deposit (held in escrow)', ticket: 'Event tickets', subscription: 'Subscription', invoice: 'Invoice payment', milestone: 'Payment milestone', vendor_listing: 'Vendor listing' }[pay.kind] || 'Payment';
mail(pay.payer_email, `Receipt ${pay.ref}`, `<p>Thank you — we received your payment.</p><table style="width:100%;border-collapse:collapse"><tr><td>Reference</td><td align="right"><b>${pay.ref}</b></td></tr><tr><td>For</td><td align="right">${label}</td></tr><tr><td>Amount</td><td align="right"><b>${naira(pay.amount)}</b></td></tr><tr><td>Date</td><td align="right">${day(pay.created_at.slice(0, 10))}</td></tr><tr><td>Method</td><td align="right">${pay.provider}</td></tr></table>`, meta);
if (pay.workspace_id && ['invoice', 'milestone'].includes(pay.kind)) {
  const o = await owner(pay.workspace_id);
  wa(o.phone, `💰 Payment received: ${naira(pay.amount)} (${label}) from ${pay.payer_email}. Ref ${pay.ref}.\n${APP}/dashboard.html#finance`, { ...meta, message_type: 'payment_alert' });
}
""")

# ---------------------------------------------------------------------------------------------------- WF-06
wf("WF-06", "Subscription billing", "Plan paid: confirmation. Daily 07:00: renewal reminders 5 days before expiry, and expired plans dropped to Free.",
   events=["subscription.paid"], cron="0 7 * * *", secret=True, code=r"""
if (event === 'subscription.paid') {
  requireSecret();
  const pr = p.user_id ? await one(`profiles?id=eq.${enc(p.user_id)}`) : null;
  const to = pr ? pr.email : p.email;
  mail(to, `Your ${p.plan} plan is active`, `<p>Thanks! Your <b>${p.plan}</b> plan (${p.interval}) is active. Amount: ${naira(p.amount)}.</p>${btn(APP + (p.plan === 'vendor' ? '/vendor-dashboard.html#subscription' : '/dashboard.html#settings/billing'), 'Manage subscription')}`, { workspace_id: p.workspace_id, message_type: 'subscription_active' });
  return out;
}
// scheduled run
for (const s of await sb(`subscriptions?status=in.(active,trialing)&expires_at=eq.${isoDay(5)}`)) {
  const pr = s.owner_id ? await one(`profiles?id=eq.${enc(s.owner_id)}`) : (await owner(s.workspace_id));
  const link = APP + (s.plan === 'vendor' ? '/vendor-dashboard.html#subscription' : '/dashboard.html#settings/billing');
  const meta = { workspace_id: s.workspace_id, message_type: 'renewal_reminder' };
  mail(pr && pr.email, `Your ${s.plan} plan ${s.status === 'trialing' ? 'trial ends' : 'renews'} in 5 days`, `<p>Your <b>${s.plan}</b> ${s.status === 'trialing' ? 'trial' : 'plan'} ends on <b>${day(s.expires_at)}</b>. Renew to keep AI actions, WhatsApp automations and unlimited events.</p>${btn(link, 'Renew now')}`, meta);
  wa(pr && pr.phone, `Downtown Events: your ${s.plan} ${s.status === 'trialing' ? 'trial' : 'plan'} ends on ${day(s.expires_at)}. Renew here: ${link}`, meta);
}
for (const s of await sb(`subscriptions?status=in.(active,trialing)&expires_at=lt.${isoDay(0)}`)) {
  await sb(`subscriptions?id=eq.${enc(s.id)}`, 'PATCH', { status: 'past_due' });
  if (s.workspace_id) await sb(`workspaces?id=eq.${enc(s.workspace_id)}`, 'PATCH', { plan: 'free' });
  if (s.plan === 'vendor') { const v = await one(`vendors?owner_id=eq.${enc(s.owner_id)}`); if (v) await sb(`vendors?id=eq.${enc(v.id)}`, 'PATCH', { listed: false }); }
}
""")

# ---------------------------------------------------------------------------------------------------- WF-07
wf("WF-07", "Vendor day-before reminder", "Daily 10:00: every confirmed vendor of tomorrow's events gets the venue, time and planner contact.",
   cron="0 10 * * *", code=r"""
for (const e of await sb(`events?date=eq.${isoDay(1)}&status=in.(planning,confirmed)`)) {
  const o = await owner(e.workspace_id);
  for (const ev of await sb(`event_vendors?event_id=eq.${enc(e.id)}&status=in.(confirmed,paid)`)) {
    const v = await one(`vendors?id=eq.${enc(ev.vendor_id)}`); if (!v) continue;
    const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'vendor_day_before' };
    wa(v.whatsapp || v.phone, `Hello ${v.business_name} 👋\nReminder: *${e.title}* is tomorrow, ${day(e.date)}${e.start_time ? ' at ' + e.start_time : ''}.\n📍 ${e.venue || ''} ${e.city || ''}\nPlanner: ${o.name} ${o.phone || ''}\nPlease confirm your arrival time by replying here.`, meta);
    mail(v.email, `Tomorrow: ${e.title}`, `<p>Hello ${v.business_name},</p><p><b>${e.title}</b> is tomorrow (${day(e.date)} ${e.start_time || ''}) at ${e.venue || 'the venue'}.</p><p>Planner contact: ${o.name}, ${o.phone || o.email}</p>`, meta);
  }
}
""")

# ---------------------------------------------------------------------------------------------------- WF-08
wf("WF-08", "Event-day 07:00 team briefing", "07:00 on event day (and when Event Day Mode goes live): brief the team with the run sheet, open issues and the check-in link.",
   events=["event.live"], cron="0 7 * * *", code=r"""
const events = event === 'event.live' ? [await one(`events?id=eq.${enc(p.event_id)}`)].filter(Boolean) : await sb(`events?date=eq.${isoDay(0)}&status=in.(planning,confirmed,live)`);
for (const e of events) {
  const team = await sb(`workspace_members?workspace_id=eq.${enc(e.workspace_id)}&status=eq.active`);
  const open = await sb(`logistics?event_id=eq.${enc(e.id)}&status=in.(not_started,in_progress,issue)&is_critical=eq.true`);
  const guests = await sb(`guests?event_id=eq.${enc(e.id)}&rsvp_status=eq.attending&select=id`);
  const live = `${APP}/live.html?e=${enc(e.id)}`;
  const text = `📋 *${e.title}* — ${event === 'event.live' ? 'we are LIVE' : 'today'}\n📍 ${e.venue || ''}\n👥 ${guests.length} confirmed guests\n${open.length ? `⚠️ ${open.length} critical item(s) not confirmed: ${open.map((l) => l.item).join(', ')}\n` : '✅ All critical logistics confirmed\n'}\nEvent Day Mode (check-in, incidents, run sheet): ${live}`;
  for (const m of team) {
    const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'team_briefing' };
    wa(m.phone, text, meta);
    if (!m.phone) mail(m.email, `Team briefing: ${e.title}`, `<pre style="font-family:inherit;white-space:pre-wrap">${text.replace(/\*/g, '')}</pre>${btn(live, 'Open Event Day Mode')}`, meta);
  }
}
""")

# ---------------------------------------------------------------------------------------------------- WF-09
wf("WF-09", "Post-event feedback", "Daily 11:00: guests and the client of events that ended yesterday get the feedback form. Low ratings alert the planner immediately.",
   events=["feedback.submitted"], cron="0 11 * * *", code=r"""
if (event === 'feedback.submitted') {
  const f = await one(`feedback?id=eq.${enc(p.feedback_id)}`) || (p.event_id ? await one(`feedback?event_id=eq.${enc(p.event_id)}&order=created_at.desc`) : null);
  if (!f || f.rating > 2) return [];
  const e = await one(`events?id=eq.${enc(f.event_id)}`); const o = await owner(f.workspace_id);
  wa(o.phone, `⚠️ Low rating (${f.rating}/5) for ${e.title} from ${f.respondent_name}: "${(f.comment || '').slice(0, 200)}"\n${APP}/dashboard.html#event/${e.id}/feedback`, { workspace_id: f.workspace_id, event_id: e.id, message_type: 'low_rating_alert' });
  return out;
}
for (const e of await sb(`events?date=eq.${isoDay(-1)}&status=in.(live,completed,confirmed)`)) {
  const link = `${APP}/feedback.html?e=${enc(e.id)}`;
  const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'feedback_request' };
  for (const g of await sb(`guests?event_id=eq.${enc(e.id)}&or=(checked_in.eq.true,rsvp_status.eq.attending)`)) {
    wa(g.phone, `Thank you for celebrating *${e.title}* with us yesterday 🙏\nHow was it? 1-minute feedback: ${link}`, meta);
    if (!g.phone) mail(g.email, `How was ${e.title}?`, `<p>Thanks for coming! Tell us how it went in under a minute.</p>${btn(link, 'Leave feedback')}`, meta);
  }
  const c = e.client_id ? await one(`clients?id=eq.${enc(e.client_id)}`) : null;
  if (c) mail(c.email, `Thank you — how did we do?`, `<p>Dear ${c.full_name}, thank you for trusting us with <b>${e.title}</b>. Your feedback helps us improve and (with your permission) appears on our profile.</p>${btn(link + '&r=client', 'Rate your planner')}`, { ...meta, message_type: 'client_feedback_request' });
}
""")

# ---------------------------------------------------------------------------------------------------- WF-10
wf("WF-10", "AI document log", "Each Gemini action card run is logged; documents saved from AI output are kept against the event.",
   events=["ai.action"], code=r"""
// The Worker already returned the text to the planner; this workflow only keeps an audit trail and usage counter.
const e = p.event_id ? await one(`events?id=eq.${enc(p.event_id)}`) : null;
if (e) {
  const ws = await one(`workspaces?id=eq.${enc(e.workspace_id)}`);
  const settings = ws.settings || {}; const k = 'ai_runs_' + isoDay(0).slice(0, 7);
  settings[k] = (settings[k] || 0) + 1;
  await sb(`workspaces?id=eq.${enc(ws.id)}`, 'PATCH', { settings });
}
return [];
""")

# ---------------------------------------------------------------------------------------------------- WF-11
wf("WF-11", "Onboarding (workspace, signup, team invites)", "Welcome new planners (30-day Pro trial), guests and vendors; deliver team invites. Day-3/7/25 nudges run daily at 12:00.",
   events=["workspace.created", "user.signed_up", "team.invited"], cron="0 12 * * *", code=r"""
if (event === 'workspace.created') {
  const o = await owner(p.workspace_id); const meta = { workspace_id: p.workspace_id, message_type: 'welcome_planner' };
  mail(o.email, `Welcome to Downtown Events, ${String(o.name || '').split(' ')[0]}`, `<p>Your workspace <b>${o.ws.name}</b> is ready, with a <b>30-day Pro trial</b>.</p><p>Three things to do first:</p><ol><li>Create your first event (or use a template)</li><li>Import your guest list and send invitations by WhatsApp</li><li>Publish your planner profile at ${APP}/p/${o.ws.slug}</li></ol>${btn(APP + '/dashboard.html', 'Open my dashboard')}`, meta);
  wa(o.phone, `Welcome to Downtown Events 🎉 Your 30-day Pro trial has started. Start here: ${APP}/dashboard.html\nReply to this number any time for help.`, meta);
  return out;
}
if (event === 'user.signed_up') {
  const pr = await one(`profiles?id=eq.${enc(p.user_id)}`); if (!pr || pr.role === 'planner') return [];
  if (pr.role === 'vendor') mail(pr.email, 'Welcome, vendor!', `<p>Finish your listing to appear in the marketplace. Approved vendors receive booking requests with deposits held safely in escrow.</p>${btn(APP + '/vendor-register.html', 'Complete my listing')}`, { message_type: 'welcome_vendor' });
  else mail(pr.email, 'Welcome to Downtown Events', `<p>Your account keeps all your passes, tickets and RSVPs in one place.</p>${btn(APP + '/account.html', 'My account')}`, { message_type: 'welcome_guest' });
  return out;
}
if (event === 'team.invited') {
  const m = await one(`workspace_members?id=eq.${enc(p.member_id)}`) || (p.email ? await one(`workspace_members?email=eq.${enc(p.email)}&status=eq.invited&order=created_at.desc`) : null);
  if (!m) return [];
  const ws = await one(`workspaces?id=eq.${enc(m.workspace_id)}`);
  const link = `${APP}/signup.html?invite=${m.invite_token}`;
  const meta = { workspace_id: m.workspace_id, message_type: 'team_invite' };
  mail(m.email, `${ws.name} invited you to their team`, `<p>You've been invited to join <b>${ws.name}</b> on Downtown Events as <b>${m.role}</b>.</p>${btn(link, 'Accept invitation')}`, meta);
  wa(m.phone, `You've been invited to join ${ws.name} on Downtown Events as ${m.role}. Accept here: ${link}`, meta);
  return out;
}
// scheduled nudges for trials: day 3, 7, 25
for (const [n, subject, html] of [[3, 'Send your first WhatsApp invitations', 'Import guests from Excel and send invitations with RSVP links in one click.'], [7, 'Get paid on time with milestones', 'Split invoices into booking fee, instalments and balance. Clients pay by card, transfer or USSD.'], [25, 'Your Pro trial ends in 5 days', 'Keep AI planning, WhatsApp automations and unlimited events for ₦15,000/month.']]) {
  for (const ws of await sb(`workspaces?created_at=gte.${isoDay(-n)}T00:00:00&created_at=lt.${isoDay(-n + 1)}T00:00:00`)) {
    const o = await owner(ws.id);
    mail(o.email, subject, `<p>${html}</p>${btn(APP + '/dashboard.html', 'Open Downtown Events')}`, { workspace_id: ws.id, message_type: 'nudge_day_' + n });
  }
}
""")

# ---------------------------------------------------------------------------------------------------- WF-12
wf("WF-12", "Critical issue escalation", "Critical incident or unconfirmed critical logistics: WhatsApp + email the owner and coordinators immediately. Hourly sweep escalates critical items still unconfirmed 3 days before the event.",
   events=["incident.critical", "logistics.escalated"], cron="0 * * * *", code=r"""
const alert = async (wsId, eventId, text, type) => {
  const o = await owner(wsId);
  const team = await sb(`workspace_members?workspace_id=eq.${enc(wsId)}&status=eq.active&role=in.(owner,admin,coordinator)`);
  const phones = new Set([o.phone, ...team.map((m) => m.phone)].filter(Boolean));
  for (const ph of phones) wa(ph, text, { workspace_id: wsId, event_id: eventId, message_type: type });
  mail(o.email, '⚠️ ' + text.split('\n')[0].replace(/\*/g, ''), `<pre style="font-family:inherit;white-space:pre-wrap">${text.replace(/\*/g, '')}</pre>`, { workspace_id: wsId, event_id: eventId, message_type: type });
};
if (event === 'incident.critical') {
  const i = await one(`incidents?id=eq.${enc(p.incident_id)}`); if (!i) return [];
  const e = await one(`events?id=eq.${enc(i.event_id)}`);
  await alert(e.workspace_id, e.id, `🚨 *CRITICAL incident at ${e.title}*\n${i.description}\nReported by ${i.reported_by || 'team'}\n${APP}/live.html?e=${e.id}`, 'incident_critical');
  return out;
}
if (event === 'logistics.escalated') {
  const l = await one(`logistics?id=eq.${enc(p.logistics_id)}`); if (!l) return [];
  const e = await one(`events?id=eq.${enc(l.event_id)}`);
  await alert(e.workspace_id, e.id, `⚠️ *Critical item not confirmed* — ${e.title} (${day(e.date)})\n${l.item} (${l.category})\n${APP}/dashboard.html#event/${e.id}/logistics`, 'logistics_escalated');
  return out;
}
// hourly sweep: critical logistics not confirmed within 3 days of the event, escalated once
for (const l of await sb(`logistics?is_critical=eq.true&status=in.(not_started,in_progress,issue)&escalated_at=is.null&select=*,events!inner(id,title,date,workspace_id)&events.date=lte.${isoDay(3)}&events.date=gte.${isoDay(0)}`)) {
  await alert(l.workspace_id, l.event_id, `⚠️ *Critical item not confirmed* — ${l.events.title} (${day(l.events.date)})\n${l.item}\n${APP}/dashboard.html#event/${l.event_id}/logistics`, 'logistics_escalated');
  await sb(`logistics?id=eq.${enc(l.id)}`, 'PATCH', { escalated_at: new Date().toISOString() });
}
""")

# ---------------------------------------------------------------------------------------------------- WF-13
wf("WF-13", "Inbound WhatsApp router + leads + messages", "GreenAPI inbound webhook: known guest -> RSVP keywords; known vendor/client -> forwarded to the planner; unknown number -> new lead. Also notifies on new leads and marketplace messages.",
   events=["lead.created", "message.sent", "greenapi.inbound"], code=r"""
if (event === 'lead.created') {
  const l = await one(`leads?id=eq.${enc(p.lead_id)}`); if (!l) return [];
  const o = await owner(l.workspace_id);
  wa(o.phone, `🆕 New lead: ${l.full_name} (${l.source})\n${l.event_type || ''} ${l.event_date || ''} ${l.budget_range || ''}\n${l.phone || l.email || ''}\n${APP}/dashboard.html#leads`, { workspace_id: l.workspace_id, message_type: 'new_lead' });
  mail(o.email, `New lead: ${l.full_name}`, `<p><b>${l.full_name}</b> via ${l.source}</p><p>${l.event_type || ''} · ${l.event_date || ''} · ${l.budget_range || ''}<br>${l.phone || ''} ${l.email || ''}</p><p>${l.notes || ''}</p>${btn(APP + '/dashboard.html#leads', 'Open pipeline')}`, { workspace_id: l.workspace_id, message_type: 'new_lead' });
  return out;
}
if (event === 'message.sent') {
  const t = await one(`threads?id=eq.${enc(p.thread_id)}`); if (!t) return [];
  const last = await one(`messages?thread_id=eq.${enc(t.id)}&order=created_at.desc`);
  const v = await one(`vendors?id=eq.${enc(t.vendor_id)}`);
  const toVendor = last && last.sender_id === t.planner_profile_id;
  const target = toVendor ? { email: v && v.email, phone: v && (v.whatsapp || v.phone) } : await one(`profiles?id=eq.${enc(t.planner_profile_id)}`);
  const link = toVendor ? `${APP}/vendor-dashboard.html#messages` : `${APP}/dashboard.html#vendors`;
  if (target) mail(target.email, `New message: ${t.subject || 'booking'}`, `<p><b>${last.sender_name}</b> wrote:</p><blockquote>${String(last.body).slice(0, 600)}</blockquote>${btn(link, 'Reply')}`, { message_type: 'message_notification' });
  return out;
}
// GreenAPI inbound (webhook path downtown/greenapi.inbound; configure it as the instance's incoming webhook URL)
const msg = inbound.body || {};
if (msg.typeWebhook !== 'incomingMessageReceived') return [];
const from = String((msg.senderData && msg.senderData.sender) || '').replace('@c.us', '');
const text = ((msg.messageData && (msg.messageData.textMessageData || msg.messageData.extendedTextMessageData)) || {}).textMessage || ((msg.messageData && msg.messageData.extendedTextMessageData) || {}).text || '';
const local = '0' + from.slice(3);
const variants = [from, '+' + from, local].map(enc).join(',');
const guest = await one(`guests?phone=in.(${variants})&order=created_at.desc&select=*,events(id,title,date,workspace_id,status)`);
if (guest && guest.events && ['planning', 'confirmed'].includes(guest.events.status)) {
  const t = text.trim().toLowerCase();
  if (/^(yes|y|attending|i will come|coming)\b/.test(t)) { await sb(`guests?id=eq.${enc(guest.id)}`, 'PATCH', { rsvp_status: 'attending', responded_at: new Date().toISOString() }); wa(from, `Thank you! You're confirmed for *${guest.events.title}*. Your QR pass: ${APP}/ticket.html?g=${guest.id}`, { workspace_id: guest.events.workspace_id, event_id: guest.events.id, message_type: 'rsvp_whatsapp' }); return out; }
  if (/^(no|n|not attending|can't|cannot)\b/.test(t)) { await sb(`guests?id=eq.${enc(guest.id)}`, 'PATCH', { rsvp_status: 'declined', responded_at: new Date().toISOString() }); wa(from, `Thanks for letting us know. We'll miss you!`, { workspace_id: guest.events.workspace_id, event_id: guest.events.id, message_type: 'rsvp_whatsapp' }); return out; }
}
const client = await one(`clients?phone=in.(${variants})`);
const vendor = !client && await one(`vendors?or=(phone.in.(${variants}),whatsapp.in.(${variants}))`);
const wsId = (client && client.workspace_id) || (guest && guest.events && guest.events.workspace_id) || $env.DEFAULT_INBOUND_WORKSPACE_ID;
if (!wsId) return [];
const o = await owner(wsId);
if (client || vendor || guest) {
  const who = client ? `client ${client.full_name}` : vendor ? `vendor ${vendor.business_name}` : `guest ${guest.full_name}`;
  wa(o.phone, `💬 WhatsApp from ${who} (+${from}):\n"${text.slice(0, 500)}"`, { workspace_id: wsId, message_type: 'inbound_forward' });
  if (client) { const conv = client.conversation || []; conv.push({ at: new Date().toISOString(), from: 'client', channel: 'whatsapp', body: text }); await sb(`clients?id=eq.${enc(client.id)}`, 'PATCH', { conversation: conv }); }
  return out;
}
// unknown number -> lead for the default workspace (strict lookup; brief risk: WF-13 mis-routing)
const lead = (await sb('leads', 'POST', { workspace_id: wsId, full_name: (msg.senderData && msg.senderData.senderName) || '+' + from, phone: '+' + from, source: 'WhatsApp', notes: text.slice(0, 1000) }))[0];
wa(from, `Hello! Thanks for contacting ${o.ws.name}. A planner will reply shortly. Tell us your event type, date and guest count to speed things up.`, { workspace_id: wsId, message_type: 'lead_autoreply' });
wa(o.phone, `🆕 New WhatsApp lead +${from}: "${text.slice(0, 300)}"\n${APP}/dashboard.html#leads`, { workspace_id: wsId, message_type: 'new_lead' });
""")

# ---------------------------------------------------------------------------------------------------- WF-14
wf("WF-14", "Payment milestone reminder", "Daily 09:30: milestones due in 3 days get a payment link; overdue ones are marked overdue and the planner told. Also delivers links sent manually.",
   events=["milestone.link_sent"], cron="30 9 * * *", code=r"""
const send = async (ms, kind) => {
  const inv = await one(`invoices?id=eq.${enc(ms.invoice_id)}`); const c = inv && inv.client_id ? await one(`clients?id=eq.${enc(inv.client_id)}`) : null; if (!c) return;
  const ws = await one(`workspaces?id=eq.${enc(ms.workspace_id)}`);
  const link = `${APP}/pay.html?kind=milestone&id=${enc(ms.id)}`;
  const meta = { workspace_id: ms.workspace_id, event_id: ms.event_id, message_type: kind };
  wa(c.phone, `Hello ${c.full_name.split(' ')[0]}, a friendly reminder from ${ws.name}: *${ms.label}* of ${naira(ms.amount)} is due on ${day(ms.due_date)}.\nPay securely: ${link}`, meta);
  mail(c.email, `${ms.label} due ${day(ms.due_date)}`, `<p>Hello ${c.full_name},</p><p><b>${ms.label}</b> for invoice ${inv.number} — <b>${naira(ms.amount)}</b> — is due on ${day(ms.due_date)}.</p>${btn(link, 'Pay now')}`, meta);
};
if (event === 'milestone.link_sent') { const ms = await one(`payment_schedule?id=eq.${enc(p.milestone_id)}`); if (ms) await send(ms, 'milestone_link'); return out; }
for (const ms of await sb(`payment_schedule?status=eq.pending&reminder_sent=eq.false&due_date=eq.${isoDay(3)}`)) { await send(ms, 'milestone_reminder'); await sb(`payment_schedule?id=eq.${enc(ms.id)}`, 'PATCH', { reminder_sent: true }); }
for (const ms of await sb(`payment_schedule?status=eq.pending&due_date=lt.${isoDay(0)}`)) {
  await sb(`payment_schedule?id=eq.${enc(ms.id)}`, 'PATCH', { status: 'overdue' });
  const o = await owner(ms.workspace_id);
  wa(o.phone, `⏰ Overdue: ${ms.label} (${naira(ms.amount)}) was due ${day(ms.due_date)}. ${APP}/dashboard.html#finance`, { workspace_id: ms.workspace_id, event_id: ms.event_id, message_type: 'milestone_overdue' });
}
""")

# ---------------------------------------------------------------------------------------------------- WF-15
wf("WF-15", "Guest cancellation + waitlist", "Guest cancels: the app promotes the next waitlisted person; this workflow invites them to confirm. New waitlist entries get their position.",
   events=["guest.cancelled", "waitlist.joined"], code=r"""
if (event === 'waitlist.joined') {
  const w = await one(`waitlist?event_id=eq.${enc(p.event_id)}&email=eq.${enc(String(p.email || '').toLowerCase())}&order=created_at.desc`); if (!w) return [];
  const e = await one(`events?id=eq.${enc(w.event_id)}`);
  const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'waitlist_joined' };
  wa(w.phone, `You're on the waitlist for *${e.title}* (position ${w.position}). We'll message you here the moment a seat opens.`, meta);
  mail(w.email, `You're on the waitlist for ${e.title}`, `<p>The event is currently full. You're <b>number ${w.position}</b> on the waitlist; we'll email you if a seat opens.</p>`, meta);
  return out;
}
// The app already promoted the next waitlisted person when the guest cancelled (api.cancelGuest); tell them.
if (!p.promoted_guest_id) return [];
const ng = await one(`guests?id=eq.${enc(p.promoted_guest_id)}`); if (!ng) return [];
const e = await one(`events?id=eq.${enc(ng.event_id)}`);
const site = await one(`event_sites?event_id=eq.${enc(e.id)}`);
const link = site ? `${APP}/site.html?s=${enc(site.subdomain)}#rsvp` : `${APP}/ticket.html?g=${enc(ng.id)}`;
const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'waitlist_promoted' };
wa(ng.phone, `Good news ${ng.full_name.split(' ')[0]}! 🎉 A seat opened up for *${e.title}* on ${day(e.date)}.\nPlease confirm your place here: ${link}`, meta);
mail(ng.email, `A seat opened up: ${e.title}`, `<p>Good news — a seat opened up for <b>${e.title}</b> on ${day(e.date)} and you're next on the waitlist.</p>${btn(link, 'Confirm my place')}`, meta);
""")

# ---------------------------------------------------------------------------------------------------- WF-16
wf("WF-16", "Vendor registration review", "New vendor application: tell admins to review KYC and confirm receipt to the vendor. Approved/rejected/suspended: tell the vendor.",
   events=["vendor.registered", "vendor.approved", "vendor.rejected", "vendor.suspended"], code=r"""
const v = await one(`vendors?id=eq.${enc(p.vendor_id)}`); if (!v) return [];
const meta = { message_type: event.replace('.', '_') };
if (event === 'vendor.registered') {
  mail(v.email, 'We received your vendor application', `<p>Hello ${v.contact_name || v.business_name},</p><p>Thanks for applying to list <b>${v.business_name}</b>. Our team reviews CAC and ID documents within 2 working days. We'll message you as soon as you're live.</p>${btn(APP + '/vendor-dashboard.html', 'Open vendor dashboard')}`, meta);
  wa(v.whatsapp || v.phone, `Thanks for applying to Downtown Events, ${v.business_name}! We'll review your documents within 2 working days.`, meta);
  for (const a of await sb(`profiles?role=eq.admin`)) mail(a.email, `Vendor to verify: ${v.business_name}`, `<p>${v.business_name} (${v.category}, ${v.city}) applied.</p>${btn(APP + '/admin.html#vendors', 'Review KYC')}`, { message_type: 'admin_vendor_review' });
} else if (event === 'vendor.approved') {
  const link = `${APP}/vendor.html?id=${enc(v.id)}`;
  mail(v.email, `You're live on Downtown Events 🎉`, `<p>${v.business_name} is now verified and visible to planners in the marketplace.</p>${btn(link, 'See my public listing')}<p>Tip: listings with 8+ photos and clear packages get 3× more requests.</p>`, meta);
  wa(v.whatsapp || v.phone, `🎉 ${v.business_name} is now live on Downtown Events! Your listing: ${link}`, meta);
} else if (event === 'vendor.rejected') {
  mail(v.email, 'Your vendor application needs changes', `<p>We couldn't approve ${v.business_name} yet.</p><p><b>Reason:</b> ${v.review_note || 'Documents could not be verified.'}</p>${btn(APP + '/vendor-dashboard.html#profile', 'Update and resubmit')}`, meta);
} else if (event === 'vendor.suspended') {
  mail(v.email, 'Your listing has been paused', `<p>${v.business_name} is temporarily hidden from the marketplace.</p><p>${v.review_note || ''}</p><p>Reply to this email to resolve it.</p>`, meta);
}
""")

# ---------------------------------------------------------------------------------------------------- WF-17
wf("WF-17", "Booking request / response", "Booking requested: email + WhatsApp the vendor. Accepted: planner gets the deposit link. Declined: planner gets 3 alternatives. Hourly: 24h no-response reminder.",
   events=["booking.requested", "booking.accepted", "booking.declined", "booking.deposit_paid"], cron="15 * * * *", code=r"""
const vendorOf = (b) => one(`vendors?id=eq.${enc(b.vendor_id)}`);
if (!event) {
  const since = new Date(Date.now() - 24 * 3600e3).toISOString(), until = new Date(Date.now() - 23 * 3600e3).toISOString();
  for (const b of await sb(`bookings?status=eq.requested&created_at=lt.${until}&created_at=gte.${since}`)) {
    const v = await vendorOf(b);
    wa(v && (v.whatsapp || v.phone), `⏳ Reminder: ${b.client_name} is waiting for your reply on a booking for ${day(b.event_date)} (${naira(b.amount)}). Respond: ${APP}/vendor-dashboard.html#bookings`, { message_type: 'booking_reminder' });
  }
  return out;
}
const b = await one(`bookings?id=eq.${enc(p.booking_id)}`); if (!b) return [];
const v = await vendorOf(b);
const meta = { workspace_id: b.workspace_id, event_id: b.event_id, message_type: event.replace('.', '_') };
const plannerLink = b.event_id ? `${APP}/dashboard.html#event/${b.event_id}/vendors` : `${APP}/account.html#bookings`;
if (event === 'booking.requested') {
  wa(v.whatsapp || v.phone, `📩 New booking request from ${b.client_name}\n📅 ${day(b.event_date)} · ${b.guests || '?'} guests\n💰 ${naira(b.amount)} (deposit ${naira(b.deposit_amount)} held in escrow)\n\nAccept or decline within 24h: ${APP}/vendor-dashboard.html#bookings`, meta);
  mail(v.email, `New booking request — ${day(b.event_date)}`, `<p>${b.client_name} wants to book <b>${v.business_name}</b> for ${day(b.event_date)} (${b.guests || '?'} guests).</p><p>Value: <b>${naira(b.amount)}</b>. Once you accept, they pay a ${naira(b.deposit_amount)} deposit which we hold in escrow until the event is delivered.</p><p>${b.notes || ''}</p>${btn(APP + '/vendor-dashboard.html#bookings', 'Respond to request')}`, meta);
} else if (event === 'booking.accepted') {
  mail(b.client_email, `${v.business_name} accepted your booking`, `<p>Great news — <b>${v.business_name}</b> is available on ${day(b.event_date)}.</p><p>Pay the <b>${naira(b.deposit_amount)}</b> deposit to lock the date. It stays in escrow and is only released to the vendor after your event.</p>${btn(plannerLink, 'Pay deposit')}`, meta);
} else if (event === 'booking.declined') {
  const alts = await sb(`vendors?status=eq.approved&listed=eq.true&category=eq.${enc(v.category)}&city=eq.${enc(v.city)}&id=neq.${enc(v.id)}&order=rating.desc&limit=3`);
  mail(b.client_email, `${v.business_name} can't take this booking`, `<p>${v.business_name} isn't available on ${day(b.event_date)}${p.message ? `: "${p.message}"` : ''}.</p><p>Here are similar ${v.category} vendors in ${v.city}:</p><ul>${alts.map((a) => `<li><a href="${APP}/vendor.html?id=${a.id}">${a.business_name}</a> — from ${naira(a.price_from)} · ★ ${a.rating}</li>`).join('')}</ul>${btn(`${APP}/marketplace.html?cat=${enc(v.category)}&city=${enc(v.city)}`, 'Browse more')}`, meta);
} else if (event === 'booking.deposit_paid') {
  wa(v.whatsapp || v.phone, `✅ Deposit of ${naira(b.deposit_amount)} is secured in escrow for ${b.client_name}'s event on ${day(b.event_date)}. The date is now blocked on your calendar.`, meta);
}
""")

# ---------------------------------------------------------------------------------------------------- WF-18
wf("WF-18", "Ticket delivery", "Paid (or free) ticket order: email + WhatsApp each ticket's QR link to the buyer.",
   events=["ticket.purchased"], code=r"""
const o = await one(`orders?id=eq.${enc(p.order_id)}`); if (!o || o.status !== 'paid') return [];
const e = await one(`events?id=eq.${enc(o.event_id)}`);
const tickets = await sb(`tickets?order_id=eq.${enc(o.id)}&select=code,seat`);
const links = tickets.map((t) => `${APP}/ticket.html?code=${enc(t.code)}`);
const meta = { workspace_id: e.workspace_id, event_id: e.id, message_type: 'tickets' };
mail(o.buyer_email, `Your tickets for ${e.title}`, `<p>Hello ${o.buyer_name}, thanks for your order${o.total ? ` (${naira(o.total)})` : ''}.</p><p><b>${e.title}</b><br>${day(e.date)} ${e.start_time || ''}<br>${e.venue || ''}</p>${tickets.map((t, i) => `<p>🎟️ <b>${t.seat}</b> — ${t.code} — <a href="${links[i]}">open QR ticket</a></p>`).join('')}<p>Each QR code admits one person and can only be scanned once.</p>`, meta);
wa(o.buyer_phone, `🎟️ Your ${tickets.length} ticket(s) for *${e.title}* (${day(e.date)}):\n${links.join('\n')}\nShow the QR code at the entrance.`, meta);
""")

# ---------------------------------------------------------------------------------------------------- WF-19
wf("WF-19", "Escrow release + vendor payout", "Booking completed (Worker released escrow): pay the vendor via Flutterwave Transfers minus the platform fee. Daily 13:00 sweep retries pending payouts and asks clients to confirm delivery 2 days after events. Disputes alert admins.",
   events=["booking.completed", "booking.disputed"], cron="0 13 * * *", secret=True, code=r"""
const payout = async (b) => {
  const v = await one(`vendors?id=eq.${enc(b.vendor_id)}`); const k = await one(`vendor_kyc?vendor_id=eq.${enc(b.vendor_id)}`);
  const amount = Number(b.deposit_amount) - Number(b.platform_fee || 0);
  if (!k || !k.account_number) { await sb(`bookings?id=eq.${enc(b.id)}`, 'PATCH', { payout_status: 'failed', payout_error: 'No payout account on file' }); return; }
  try {
    const banks = await this.helpers.httpRequest({ url: 'https://api.flutterwave.com/v3/banks/NG', headers: { Authorization: `Bearer ${$env.FLW_SECRET_KEY}` }, json: true });
    const bank = (banks.data || []).find((x) => x.name.toLowerCase() === String(k.bank_name).toLowerCase()) || (banks.data || []).find((x) => x.name.toLowerCase().includes(String(k.bank_name).toLowerCase().split(' ')[0]));
    if (!bank) throw new Error('Unknown bank: ' + k.bank_name);
    const ref = `PAYOUT-${b.id}`;   // idempotent: Flutterwave rejects a duplicate reference
    const r = await this.helpers.httpRequest({ method: 'POST', url: 'https://api.flutterwave.com/v3/transfers', json: true, headers: { Authorization: `Bearer ${$env.FLW_SECRET_KEY}` },
      body: { account_bank: bank.code, account_number: k.account_number, amount, currency: 'NGN', narration: `Downtown Events booking ${b.id}`, reference: ref, debit_currency: 'NGN' } });
    if (r.status !== 'success') throw new Error(r.message || 'Transfer failed');
    await sb(`bookings?id=eq.${enc(b.id)}`, 'PATCH', { payout_status: 'paid', payout_ref: ref, payout_error: null });
    mail(v.email, `Payout sent: ${naira(amount)}`, `<p>We've sent <b>${naira(amount)}</b> to ${k.bank_name} ****${String(k.account_number).slice(-4)} for the booking on ${day(b.event_date)} (deposit ${naira(b.deposit_amount)} minus ${naira(b.platform_fee)} platform fee).</p>`, { message_type: 'vendor_payout' });
  } catch (err) {
    await sb(`bookings?id=eq.${enc(b.id)}`, 'PATCH', { payout_status: 'failed', payout_error: String(err.message || err).slice(0, 300) });
    for (const a of await sb(`profiles?role=eq.admin`)) mail(a.email, `Payout failed: booking ${b.id}`, `<p>${String(err.message || err)}</p>${btn(APP + '/admin.html#bookings', 'Open bookings')}`, { message_type: 'payout_failed' });
  }
};
if (event === 'booking.completed') {
  requireSecret();
  const b = await one(`bookings?id=eq.${enc(p.booking_id)}`);
  if (b && b.escrow_status === 'released' && b.payout_status === 'pending') await payout(b);
  return out;
}
if (event === 'booking.disputed') {
  const b = await one(`bookings?id=eq.${enc(p.booking_id)}`); if (!b) return [];
  for (const a of await sb(`profiles?role=eq.admin`)) mail(a.email, `Dispute opened on booking ${b.id}`, `<p>${b.client_name}: ${b.dispute_reason || p.reason || ''}</p><p>Escrow (${naira(b.deposit_amount)}) is frozen.</p>${btn(APP + '/admin.html#bookings', 'Resolve dispute')}`, { message_type: 'dispute_opened' });
  return out;
}
// daily sweep
for (const b of await sb(`bookings?escrow_status=eq.released&payout_status=eq.pending`)) await payout(b);
for (const b of await sb(`bookings?status=eq.deposit_paid&escrow_status=eq.held&event_date=eq.${isoDay(-2)}`)) {
  const link = b.event_id ? `${APP}/dashboard.html#event/${b.event_id}/vendors` : `${APP}/account.html#bookings`;
  mail(b.client_email, 'Did your vendor deliver?', `<p>Your event on ${day(b.event_date)} has passed. If the vendor delivered as agreed, release their escrow payment. If something went wrong, open a dispute and we'll step in.</p>${btn(link, 'Release payment or report a problem')}`, { workspace_id: b.workspace_id, event_id: b.event_id, message_type: 'confirm_delivery' });
}
""")


# ====================================================================================================== emit JSON
def node(name, type_, version, pos, params, **extra):
    n = {"parameters": params, "id": str(uuid.uuid5(uuid.NAMESPACE_URL, name + type_ + str(pos))), "name": name, "type": type_, "typeVersion": version, "position": pos}
    n.update(extra)
    return n

def build(w):
    nodes, conns = [], {}
    def link(a, b, out=0):
        conns.setdefault(a, {"main": []})
        while len(conns[a]["main"]) <= out: conns[a]["main"].append([])
        conns[a]["main"][out].append({"node": b, "type": "main", "index": 0})
    y = 0
    triggers = []
    for ev in w["events"]:
        nm = f"Webhook: {ev}"
        nodes.append(node(nm, "n8n-nodes-base.webhook", 2, [0, y], {"httpMethod": "POST", "path": f"downtown/{ev}", "responseMode": "onReceived", "options": {}},
                          webhookId=str(uuid.uuid5(uuid.NAMESPACE_URL, w["id"] + ev))))
        triggers.append(nm); y += 180
    if w["cron"]:
        nm = "Schedule"
        nodes.append(node(nm, "n8n-nodes-base.scheduleTrigger", 1.2, [0, y], {"rule": {"interval": [{"field": "cronExpression", "expression": w["cron"]}]}}))
        triggers.append(nm)
    code = f"// {w['id']} — {w['name']}\n// {w['description']}\n" + PRELUDE + w["code"] + TAIL
    nodes.append(node("Build messages", "n8n-nodes-base.code", 2, [300, 160], {"jsCode": code}, alwaysOutputData=False))
    for t in triggers: link(t, "Build messages")
    nodes.append(node("Is WhatsApp?", "n8n-nodes-base.if", 2, [560, 160], {
        "conditions": {"options": {"caseSensitive": True, "typeValidation": "strict"}, "combinator": "and",
                       "conditions": [{"id": "c1", "leftValue": "={{ $json.channel }}", "rightValue": "whatsapp", "operator": {"type": "string", "operation": "equals"}}]}, "options": {}}))
    link("Build messages", "Is WhatsApp?")
    nodes.append(node("WhatsApp (GreenAPI)", "n8n-nodes-base.httpRequest", 4.2, [820, 60], {
        "method": "POST", "url": "={{ 'https://api.green-api.com/waInstance' + $env.GREENAPI_INSTANCE_ID + '/sendMessage/' + $env.GREENAPI_TOKEN }}",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify({ chatId: $json.chatId, message: $json.message }) }}",
        "options": {"batching": {"batch": {"batchSize": 1, "batchInterval": 20000}}}}, onError="continueRegularOutput", retryOnFail=True, maxTries=3))
    nodes.append(node("Email (SMTP)", "n8n-nodes-base.emailSend", 2.1, [820, 260], {
        "fromEmail": "={{ $env.MAIL_FROM || 'Downtown Events <hello@downtownevents.com>' }}", "toEmail": "={{ $json.to }}", "subject": "={{ $json.subject }}",
        "emailFormat": "html", "html": "={{ $json.html }}", "options": {"appendAttribution": False}},
        credentials={"smtp": {"id": "SMTP_CREDENTIAL_ID", "name": "Downtown Events SMTP"}}, onError="continueRegularOutput", retryOnFail=True, maxTries=3))
    link("Is WhatsApp?", "WhatsApp (GreenAPI)", 0)
    link("Is WhatsApp?", "Email (SMTP)", 1)
    nodes.append(node("Log", "n8n-nodes-base.code", 2, [1080, 160], {"jsCode": LOG_JS}))
    link("WhatsApp (GreenAPI)", "Log"); link("Email (SMTP)", "Log")
    return {"name": f"{w['id']} · {w['name']}", "nodes": nodes, "connections": conns, "active": False,
            "settings": {"executionOrder": "v1", "timezone": "Africa/Lagos", "saveManualExecutions": True},
            "meta": {"templateCredsSetupCompleted": False}, "tags": [{"name": "downtown-events"}],
            "pinData": {}, "staticData": None, "description": w["description"]}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    index = []
    for w in WF:
        fn = f"{w['id']}-{w['name'].lower().replace(' + ', '-').replace(' ', '-').replace('/', '').replace('(', '').replace(')', '').replace(',', '').replace('&', 'and').replace(':', '')}.json"
        fn = fn.replace('--', '-')
        with open(os.path.join(OUT, fn), "w") as f: json.dump(build(w), f, indent=2, ensure_ascii=False)
        index.append((w, fn))
    with open(os.path.join(HERE, "README.md"), "w") as f:
        f.write("# n8n workflows (WF-01 … WF-19)\n\nGenerated by `python3 n8n/build.py` — edit the generator, not the JSON, then re-import.\n\n")
        f.write("Import: n8n → Workflows → Import from file → pick a file in `n8n/workflows/`. Then set the SMTP credential on the *Email (SMTP)* node and activate.\n\n")
        f.write("## Environment variables (n8n container)\n\n| Name | Used for |\n|---|---|\n")
        for k, v in [("SUPABASE_URL", "Supabase project URL"), ("SUPABASE_SERVICE_ROLE_KEY", "Server-side reads/writes (never in the browser)"), ("APP_URL", "Public site, e.g. https://downtownevents.com"),
                     ("N8N_WEBHOOK_SECRET", "Must equal the Worker secret; required on WF-05, WF-06, WF-19 Worker events"), ("GREENAPI_INSTANCE_ID / GREENAPI_TOKEN", "WhatsApp sending"),
                     ("MAIL_FROM", "Sender address"), ("FLW_SECRET_KEY", "WF-19 vendor payouts (Flutterwave Transfers)"), ("DEFAULT_INBOUND_WORKSPACE_ID", "WF-13: workspace that owns the shared WhatsApp number's unknown leads"),
                     ("N8N_BLOCK_ENV_ACCESS_IN_NODE=false", "Lets Code nodes read the variables above")]:
            f.write(f"| `{k}` | {v} |\n")
        f.write("\nWebhook URLs are `<n8n>/webhook/downtown/<event>`; set `N8N_WEBHOOK_BASE=<n8n>/webhook/downtown` in `assets/js/env.js` and in the Worker. Point the GreenAPI instance's incoming webhook at `<n8n>/webhook/downtown/greenapi.inbound`.\n\n")
        f.write("WhatsApp sends are throttled to one every 20 s per run (brief: stay under 200/hour to avoid number bans).\n\n")
        f.write("## Workflows\n\n| ID | Name | Triggers | What it does |\n|---|---|---|---|\n")
        for w, fn in index:
            trig = ", ".join([f"`{e}`" for e in w["events"]] + ([f"cron `{w['cron']}`"] if w["cron"] else []))
            f.write(f"| {w['id']} | [{w['name']}](workflows/{fn}) | {trig} | {w['description']} |\n")
    print(f"wrote {len(index)} workflows")
