// Downtown Events — runtime configuration.
//
// Real values are injected by assets/js/env.js (window.DE_CONFIG), which Cloudflare Pages
// can generate at deploy time. Leave a value empty to run that part in DEMO mode:
//   - no SUPABASE_URL             -> data lives in this browser (localStorage), seeded with demo data
//   - no FLUTTERWAVE_PUBLIC_KEY   -> payments open a "simulate payment" dialog
//   - no WORKER_URL               -> AI actions use built-in offline generators; QR made in the browser
//   - no N8N_WEBHOOK_BASE         -> automation events are only logged (Settings > Automations)
// Secret keys (Flutterwave secret, Gemini, GreenAPI, Supabase service role) live ONLY in the
// Cloudflare Worker and n8n — never here.
const defaults = {
  BRAND: "Downtown Events",
  ROOT_DOMAIN: "downtownevents.com",       // event sites: <slug>.ROOT_DOMAIN, profiles: ROOT_DOMAIN/p/<slug>
  CURRENCY: "NGN",
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  WORKER_URL: "",                          // Cloudflare Worker base, e.g. https://api.downtownevents.com
  FLUTTERWAVE_PUBLIC_KEY: "",              // FLWPUBK_TEST-...  (primary gateway per brief)
  PAYSTACK_PUBLIC_KEY: "",                 // pk_test_...       (documented fallback)
  N8N_WEBHOOK_BASE: "",                    // e.g. https://n8n.example.com/webhook/downtown
  PLATFORM_FEE_PERCENT: 5,                 // marketplace commission on vendor bookings
  BOOKING_DEPOSIT_PERCENT: 30,             // deposit taken into escrow when a vendor booking is confirmed
  TRIAL_DAYS: 30,                          // Pro trial length (brief F19)
};

export const CONFIG = Object.assign({}, defaults, (typeof window !== "undefined" && window.DE_CONFIG) || {});
export const isDemo = () => !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;

// Plan limits (brief §10). null = unlimited.
export const PLANS = {
  free:   { name: "Free",   price: 0,     events: 1,    guests: 50,   seats: 1,  leads: 5,    milestones: 1,    ai: false, whatsapp: false, docs: false, branding: false, analytics: "basic" },
  pro:    { name: "Pro",    price: 15000, events: 10,   guests: 500,  seats: 3,  leads: null, milestones: null, ai: true,  whatsapp: true,  docs: true,  branding: false, analytics: "full" },
  agency: { name: "Agency", price: 35000, events: null, guests: null, seats: 10, leads: null, milestones: null, ai: true,  whatsapp: true,  docs: true,  branding: true,  analytics: "export" },
  vendor: { name: "Vendor Listing", price: 8000 },
};

export const ROLES = {
  owner: "Owner", admin: "Admin", coordinator: "Coordinator", finance: "Finance",
  vendor_manager: "Vendor Manager", checkin: "Check-In Staff", dayof: "Day-of Staff",
};
// What each workspace role can open in the app (brief F01).
export const ROLE_ACCESS = {
  owner: "*", admin: "*",
  coordinator: ["home", "leads", "clients", "events", "vendors", "ai", "documents", "messages", "notifications"],
  finance: ["home", "events", "clients", "invoices", "analytics", "notifications"],
  vendor_manager: ["home", "events", "vendors", "messages", "notifications"],
  checkin: ["home", "events", "notifications"],
  dayof: ["home", "events", "notifications"],
};
