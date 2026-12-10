// Demo data used when no Supabase project is configured.
// Mirrors the content of the original designs so every page shows the same world:
// planner "Elegant Moments" (Amara), the David & Sarah wedding, Elite Photography, etc.
export const IMG = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;
export const PHOTOS = {
  wedding: "1519741497674-611481863552", wedding2: "1511285560929-80b456fea0bc", wedding3: "1465495976277-4387d4b0b4c6",
  couple: "1522673607200-164d1b6ce486", decor: "1478146059778-26028b07395a",
  flowers: "1469371670807-013ccf25f16a", camera: "1452587925148-ce544e77e70d", dj: "1492684223066-81342ee5ff30",
  catering: "1555244162-803834f70033", makeup: "1487412947147-5cebf100ffc2", hall: "1519167758481-83f550bb49b3",
  cake: "1535141192574-5d4897c12636", party: "1530103862676-de8c9debad1d", conference: "1540575467063-178a50c2df87",
  conference2: "1505373877841-8d25f7d46678", gala: "1511795409834-ef04bbd61622", birthday: "1464366400600-7168b8af9bc3",
  outdoor: "1519225421980-715cb0215aed", venue2: "1525258946800-98cfd641d0de", portrait1: "1494790108377-be9c29b29330",
  portrait2: "1507003211169-0a1dd7228f2d", car: "1583939003579-730e3918a45a", security: "1606216794074-735e91aa2c92",
  mc: "1522413452208-996ff3f3e740",
};

export const CATEGORIES = [
  { id: "photography", label: "Photography", icon: "camera" },
  { id: "catering", label: "Catering", icon: "utensils" },
  { id: "decoration", label: "Decoration", icon: "flower-2" },
  { id: "mc", label: "MC / Host", icon: "mic" },
  { id: "dj", label: "DJ & Sound", icon: "headphones" },
  { id: "venue", label: "Venue", icon: "landmark" },
  { id: "makeup", label: "Makeup", icon: "sparkles" },
  { id: "cake", label: "Cake & Pastry", icon: "cake" },
  { id: "security", label: "Security", icon: "shield" },
  { id: "transport", label: "Transport", icon: "car" },
  { id: "videography", label: "Videography", icon: "video" },
  { id: "rentals", label: "Rentals & Tents", icon: "tent" },
  { id: "lighting", label: "Lighting & Stage", icon: "lamp" },
  { id: "fashion", label: "Fashion & Aso-ebi", icon: "shirt" },
  { id: "entertainment", label: "Live Band & Acts", icon: "music" },
];

export const CITIES = ["Lagos", "Abuja", "Port Harcourt", "Ibadan", "Lekki", "Enugu", "Kano", "Benin City", "Accra", "Nairobi"];

export const EVENT_TYPES = [
  { id: "wedding", label: "Wedding" }, { id: "traditional", label: "Traditional Wedding" },
  { id: "corporate", label: "Corporate Event" }, { id: "conference", label: "Conference" },
  { id: "birthday", label: "Birthday" }, { id: "party", label: "Party" },
  { id: "concert", label: "Concert / Show" }, { id: "memorial", label: "Memorial / Funeral" },
  { id: "religious", label: "Religious Event" }, { id: "baby", label: "Baby Shower / Naming" },
];

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

function vendor(id, business_name, category, city, rating, review_count, price_from, photo, extra = {}) {
  return {
    id, business_name, slug: id.replace(/^v_/, "").replace(/_/g, "-"), category, city, country: "NG",
    rating, review_count, price_from, price_unit: extra.price_unit || "",
    cover_url: IMG(PHOTOS[photo], 900), logo_url: "", gallery: [photo, "wedding", "decor", "party", "gala", "outdoor"].map((p) => IMG(PHOTOS[p] || PHOTOS.wedding, 600)),
    about: extra.about || `${business_name} delivers premium ${category} services for weddings, corporate events and celebrations across ${city} and beyond.`,
    years_experience: extra.years || 6, events_completed: extra.events || 120, response_time: extra.response || "Within 2 hours", response_rate: 90,
    verified: true, status: "approved", plan: "starter", owner_id: extra.owner_id || null,
    phone: "+234 800 000 0000", email: `${id.replace(/^v_/, "")}@demo.downtownevents.com`, instagram: "", website: "",
    faqs: [
      { q: "How far in advance should we book?", a: "We recommend 3–6 months for weekend dates." },
      { q: "Do you travel outside your city?", a: "Yes. Travel and accommodation are billed separately." },
      { q: "How do payments work?", a: "A deposit is held in Downtown Events escrow and released to us after your event." },
    ],
    created_at: "2025-01-15T10:00:00Z",
  };
}

buildSeed.VERSION = 5;
export function buildSeed() {
  const W = "w_elegant"; // demo workspace (Chioma's planning business from the brief personas)
  const profiles = [
    { id: "u_chioma", role: "planner", full_name: "Chioma Eze", email: "chioma@demo.com", _pw: "demo1234", phone: "+2348012345678", city: "Lagos", workspace_id: W },
    { id: "u_tolu", role: "planner", full_name: "Tolu Adebayo", email: "tolu@demo.com", _pw: "demo1234", phone: "+2348023456789", city: "Lagos", workspace_id: W },
    { id: "u_ife", role: "planner", full_name: "Ife Musa", email: "ife@demo.com", _pw: "demo1234", phone: "+2348034567890", city: "Lagos", workspace_id: W },
    { id: "u_elite", role: "vendor", full_name: "Femi Adeyemi", email: "elite@demo.com", _pw: "demo1234", phone: "+2348021112222", city: "Lagos" },
    { id: "u_tunde", role: "vendor", full_name: "Tunde Bakare", email: "tunde@demo.com", _pw: "demo1234", city: "Lagos" },
    { id: "u_guest", role: "guest", full_name: "Ngozi Nwosu", email: "ngozi@demo.com", _pw: "demo1234", city: "Abuja" },
    { id: "u_admin", role: "admin", full_name: "Platform Admin", email: "admin@demo.com", _pw: "demo1234" },
  ];
  const workspaces = [
    { id: W, owner_id: "u_chioma", name: "Elegant Moments", slug: "elegant-moments", logo_url: "", city: "Lagos", plan: "pro", plan_expires_at: addDays(24),
      bio: "Luxury weddings, corporate dinners and milestone celebrations across Nigeria. 6 years, 140+ events.", years_experience: 6, specialties: ["Weddings", "Corporate dinners", "Birthdays"],
      cover_url: IMG(PHOTOS.wedding), rating: 4.9, events_count: 140, public: true, instagram: "elegantmoments.ng", phone: "+2348012345678", email: "hello@elegantmoments.ng",
      packages: [{ name: "Day-of Coordination", price: 350000, desc: "We run your day so you can enjoy it." }, { name: "Partial Planning", price: 900000, desc: "Vendor sourcing, budget and timeline from 3 months out." }, { name: "Full Planning", price: 2500000, desc: "End-to-end planning, design and execution." }],
      settings: { whatsapp: { rsvp: true, reminders: true, invoices: true, tasks: true, vendor: true, briefing: true, feedback: true }, brand_color: "#FF6B00" } },
    { id: "w_prestige", owner_id: null, name: "Prestige Events", slug: "prestige-events", city: "Abuja", plan: "agency", rating: 4.8, events_count: 95, public: true, bio: "Corporate galas, brand activations and state events.", cover_url: IMG(PHOTOS.gala), specialties: ["Corporate", "Concerts"], packages: [], settings: {} },
    { id: "w_royal", owner_id: null, name: "Royal Celebrations", slug: "royal-celebrations", city: "Port Harcourt", plan: "pro", rating: 4.9, events_count: 150, public: true, bio: "Traditional weddings, birthdays and milestone parties.", cover_url: IMG(PHOTOS.party), specialties: ["Traditional", "Birthdays"], packages: [], settings: {} },
  ];
  const workspace_members = [
    { id: "wm_1", workspace_id: W, user_id: "u_chioma", role: "owner", status: "active", email: "chioma@demo.com", full_name: "Chioma Eze", phone: "+2348012345678" },
    { id: "wm_2", workspace_id: W, user_id: "u_tolu", role: "coordinator", status: "active", email: "tolu@demo.com", full_name: "Tolu Adebayo", phone: "+2348023456789" },
    { id: "wm_3", workspace_id: W, user_id: "u_ife", role: "finance", status: "active", email: "ife@demo.com", full_name: "Ife Musa", phone: "+2348034567890" },
  ];

  const vendors = [
    vendor("v_elite_photography", "Elite Photography", "photography", "Lagos", 4.9, 128, 150000, "camera", { owner_id: "u_elite", years: 10, events: 200 }),
    vendor("v_royal_decorators", "Royal Decorators", "decoration", "Abuja", 4.8, 96, 200000, "decor"),
    vendor("v_deejay_flexy", "DeeJay Flexy", "dj", "Lagos", 4.9, 75, 100000, "dj"),
    vendor("v_tasty_bites", "Tasty Bites Catering", "catering", "Lagos", 4.7, 63, 2500, "catering", { price_unit: "/plate", owner_id: "u_tunde" }),
    vendor("v_bloom_petal", "Bloom & Petal", "decoration", "Ibadan", 4.8, 54, 180000, "flowers"),
    vendor("v_glow_makeup", "Glow Makeup Studio", "makeup", "Abuja", 5.0, 112, 75000, "makeup"),
    vendor("v_grand_hall", "The Grand Hall", "venue", "Lekki", 4.6, 89, 800000, "hall", { capacity: 600, facilities: ["Parking", "Generator", "Bridal suite", "Air conditioning"] }),
    vendor("v_sweet_tier", "Sweet Tier Cakes", "cake", "Port Harcourt", 4.9, 47, 45000, "cake"),
    vendor("v_mc_laffs", "MC Laffs", "mc", "Lagos", 4.8, 140, 250000, "mc"),
    vendor("v_shield_guard", "ShieldGuard Security", "security", "Abuja", 4.5, 31, 120000, "security"),
    vendor("v_luxe_rides", "Luxe Rides", "transport", "Lagos", 4.7, 58, 90000, "car"),
    vendor("v_frame_motion", "Frame & Motion Films", "videography", "Lagos", 4.8, 66, 300000, "wedding2"),
    vendor("v_canopy_rentals", "Canopy Rentals", "rentals", "Ibadan", 4.4, 22, 60000, "outdoor"),
    vendor("v_lumen_stage", "Lumen Stage & Light", "lighting", "Abuja", 4.7, 40, 220000, "gala"),
    vendor("v_aso_ebi_house", "Aso-Ebi House", "fashion", "Lagos", 4.6, 77, 35000, "wedding3", { price_unit: "/outfit" }),
    vendor("v_highlife_band", "Highlife Band NG", "entertainment", "Enugu", 4.9, 38, 400000, "party"),
    vendor("v_spice_route", "Spice Route Kitchen", "catering", "Abuja", 4.6, 41, 3000, "catering", { price_unit: "/plate" }),
    vendor("v_lens_africa", "Lens Africa Studios", "photography", "Accra", 4.7, 52, 180000, "couple"),
    vendor("v_palm_venue", "Palm Court Gardens", "venue", "Abuja", 4.8, 64, 650000, "venue2", { capacity: 400, facilities: ["Garden", "Parking", "Generator"] }),
    vendor("v_beat_masters", "Beat Masters Sound", "dj", "Port Harcourt", 4.6, 29, 85000, "dj"),
  ].map((v) => ({ ...v, workspace_id: null, listed: true, performance_score: Math.round(70 + v.rating * 5) }));
  vendors.push({ ...vendor("v_new_bloom", "Petals by Kemi", "decoration", "Lagos", 0, 0, 90000, "flowers"), workspace_id: null, listed: true, verified: false, status: "pending", review_count: 0 });
  // workspace-private directory entries (brief F05: planners keep their own vendor list)
  vendors.push({ id: "v_ws_generator", workspace_id: W, listed: false, business_name: "Baba Sule Generators", category: "rentals", city: "Lagos", phone: "+2348099990000", email: "", contact_name: "Sule", price_from: 80000, rating: 4.2, review_count: 0, status: "private", verified: false, performance_score: 82, notes: "Always on time; bring own diesel.", gallery: [], cover_url: "" });
  vendors.push({ id: "v_ws_ushers", workspace_id: W, listed: false, business_name: "Sharp Ushers Co.", category: "entertainment", city: "Lagos", phone: "+2348088880000", email: "", contact_name: "Bimpe", price_from: 15000, price_unit: "/usher", rating: 4.0, review_count: 0, status: "private", verified: false, performance_score: 74, notes: "", gallery: [], cover_url: "" });

  const vendor_packages = [];
  for (const v of vendors.filter((x) => x.listed)) {
    const base = v.price_from;
    [["Silver Package", 1, false], ["Gold Package", 2, true], ["Premium Package", 3.3, false]].forEach(([name, m, popular], i) =>
      vendor_packages.push({ id: `pkg_${v.id}_${i}`, vendor_id: v.id, name, price: Math.round(base * m), popular, unit: v.price_unit,
        description: ["Essentials for intimate events.", "Our most booked package.", "The full luxury experience."][i],
        features: [["Up to 6 hours coverage", "1 lead professional", "Online delivery"], ["Up to 10 hours coverage", "2 professionals", "Premium delivery", "Planning call"], ["Full-day coverage", "Full team", "Luxury extras", "Priority scheduling", "Dedicated coordinator"]][i] }));
  }
  const reviewers = ["Chioma E.", "Chidi & Ngozi", "Funke A.", "Ibrahim S.", "Kemi L.", "Daniel E."];
  const vendor_reviews = [];
  vendors.filter((v) => v.status === "approved").forEach((v, vi) => {
    for (let i = 0; i < 3; i++) vendor_reviews.push({ id: `rev_${v.id}_${i}`, vendor_id: v.id, author_name: reviewers[(vi + i) % reviewers.length], rating: i === 2 ? 4 : 5,
      body: ["Absolutely professional from start to finish. Our guests are still talking about it!", "Responsive, on time and worth every naira. Booking through escrow made it stress-free.", "Great service. A couple of small delays, but the result was beautiful."][i],
      created_at: `2026-0${(i % 9) + 1}-1${i}T12:00:00Z` });
  });

  const leads = [
    ["Adaeze Obi", "Instagram", "consultation", "wedding", 140, "₦8M–₦12M", "Wants a garden wedding, 300 guests."],
    ["Zenith Partners (Mr. Okon)", "Referral", "proposal", "corporate", 95, "₦20M–₦30M", "End-of-year gala, 800 guests. Proposal sent."],
    ["Bola Hassan", "Public profile", "lead", "birthday", 70, "₦2M–₦4M", "50th birthday, Ikoyi."],
    ["St. Mary's Parish", "WhatsApp", "negotiation", "religious", 50, "₦3M–₦5M", "Harvest thanksgiving."],
    ["Kunle & Temi", "Website", "lead", "traditional", 200, "₦6M–₦9M", "Engagement + white wedding same weekend."],
    ["Sarah Johnson", "Referral", "won", "wedding", 34, "₦10M", "Converted → David & Sarah wedding."],
  ].map(([full_name, source, stage, event_type, d, budget_range, notes], i) => ({ id: `lead_${i}`, workspace_id: W, full_name, email: `${full_name.split(" ")[0].toLowerCase()}@example.com`, phone: `+23480${i}1234567`, source, stage, event_type, event_date: addDays(d), budget_range, notes, assigned_to: i % 2 ? "u_tolu" : "u_chioma", last_contact_at: new Date(Date.now() - i * 2 * 864e5).toISOString(), client_id: stage === "won" ? "c_sarah" : null }));

  const clients = [
    { id: "c_sarah", workspace_id: W, lead_id: "lead_5", full_name: "Sarah Johnson", email: "sarah@example.com", phone: "+2348055551234", company: "", source: "Referral", notes: "Prefers WhatsApp. Groom: David Okoro.", portal_token: "ptl_sarah" },
    { id: "c_zenith", workspace_id: W, lead_id: null, full_name: "Zenith Partners", email: "events@zenithpartners.ng", phone: "+2348066661234", company: "Zenith Partners Ltd", source: "Referral", notes: "Finance approval needed for spend above ₦2M.", portal_token: "ptl_zenith" },
    { id: "c_tunde", workspace_id: W, lead_id: null, full_name: "Tunde Bakare", email: "tunde40@example.com", phone: "+2348077771234", company: "", source: "Instagram", notes: "", portal_token: "ptl_tunde" },
    { id: "c_ats", workspace_id: W, lead_id: null, full_name: "Africa Tech Summit Ltd", email: "ops@africatechsummit.com", phone: "+2348088881234", company: "ATS Ltd", source: "Website", notes: "", portal_token: "ptl_ats" },
  ];

  const events = [
    { id: "e_david_sarah", workspace_id: W, client_id: "c_sarah", owner_id: "u_chioma", lead_id: "u_chioma", title: "Wedding of David & Sarah", type: "wedding", date: addDays(34), start_time: "14:00", venue: "Eko Hotel Grand Ballroom", city: "Lagos", guest_count: 350, budget: 10000000, status: "planning", slug: "davidandsarah", cover_url: IMG(PHOTOS.wedding, 1600), ticketing_enabled: false, hosts: "David & Sarah", theme: "Gold & ivory", emergency_contacts: [{ name: "Eko Hotel duty manager", phone: "+2341277000" }, { name: "Lagos ambulance", phone: "112" }] },
    { id: "e_gala", workspace_id: W, client_id: "c_zenith", owner_id: "u_chioma", lead_id: "u_tolu", title: "Corporate Gala Dinner", type: "corporate", date: addDays(51), start_time: "18:00", venue: "Transcorp Hilton", city: "Abuja", guest_count: 820, budget: 25000000, status: "planning", slug: "corporategala2026", cover_url: IMG(PHOTOS.gala, 1600), ticketing_enabled: true, hosts: "Zenith Partners", theme: "Black tie", emergency_contacts: [] },
    { id: "e_tunde40", workspace_id: W, client_id: "c_tunde", owner_id: "u_chioma", lead_id: "u_chioma", title: "Tunde 40th Birthday", type: "birthday", date: addDays(59), start_time: "19:00", venue: "Rivers Club", city: "Port Harcourt", guest_count: 120, budget: 4000000, status: "planning", slug: "tunde40", cover_url: IMG(PHOTOS.birthday, 1600), ticketing_enabled: false, hosts: "Tunde", theme: "Neon", emergency_contacts: [] },
    { id: "e_ats", workspace_id: W, client_id: "c_ats", owner_id: "u_chioma", lead_id: "u_tolu", title: "Africa Tech Summit 2027", type: "conference", date: addDays(120), start_time: "09:00", venue: "Landmark Centre", city: "Lagos", guest_count: 1500, budget: 60000000, status: "planning", slug: "africatechsummit", cover_url: IMG(PHOTOS.conference, 1600), ticketing_enabled: true, hosts: "Africa Tech Summit", theme: "", emergency_contacts: [] },
    { id: "e_naming", workspace_id: W, client_id: "c_tunde", owner_id: "u_chioma", lead_id: "u_chioma", title: "Baby Ada's Naming Ceremony", type: "baby", date: addDays(-20), start_time: "11:00", venue: "Family home, Ikeja", city: "Lagos", guest_count: 80, budget: 1500000, status: "completed", slug: "babyada", cover_url: IMG(PHOTOS.cake, 1600), ticketing_enabled: false, hosts: "The Bakares", theme: "", emergency_contacts: [] },
  ];

  const event_sites = [
    { id: "s_david_sarah", event_id: "e_david_sarah", workspace_id: W, template_id: "classic-romance", subdomain: "davidandsarah", published: true, theme: {}, content: {
      headline: "We're getting married", names: "David & Sarah",
      story: "It started with a chance meeting at a friend's wedding in Lagos five years ago. One dance turned into endless conversations, road trips across Nigeria, and a love that grew stronger each day. Now we can't wait to celebrate the next chapter surrounded by the people we love most.",
      schedule: [{ time: "2:00 PM", title: "Guest Arrival", place: "Eko Hotel Grand Ballroom" }, { time: "3:00 PM", title: "Wedding Ceremony", place: "Garden Pavilion" }, { time: "5:00 PM", title: "Cocktail Hour", place: "Terrace Lounge" }, { time: "7:00 PM", title: "Reception & Dinner", place: "Grand Ballroom" }],
      dresscode: "Formal. Colours of the day: gold and ivory.", registry_url: "https://example.com/registry",
      faq: [{ q: "Can I bring a plus-one?", a: "Your invitation lists everyone included." }, { q: "Is there parking?", a: "Yes, free valet parking at Eko Hotel." }],
      hotels: [{ name: "Eko Hotel & Suites", note: "Quote DAVIDSARAH for 15% off." }], speakers: [], gallery: [],
    } },
    { id: "s_gala", event_id: "e_gala", workspace_id: W, template_id: "midnight-gala", subdomain: "corporategala2026", published: true, theme: {}, content: null },
    { id: "s_tunde40", event_id: "e_tunde40", workspace_id: W, template_id: "birthday-neon", subdomain: "tunde40", published: false, theme: {}, content: null },
    { id: "s_ats", event_id: "e_ats", workspace_id: W, template_id: "tech-conference", subdomain: "africatechsummit", published: true, theme: {}, content: null },
    { id: "s_naming", event_id: "e_naming", workspace_id: W, template_id: "little-blessings", subdomain: "babyada", published: true, theme: {}, content: null },
  ];

  const first = ["Adaeze", "Bola", "Chinedu", "Damilola", "Emeka", "Folake", "Gbenga", "Halima", "Ifeoma", "Jide", "Kunle", "Lola", "Musa", "Nkechi", "Ola", "Precious", "Segun", "Temi", "Uche", "Yemi", "Zainab", "Bisi", "Kelechi", "Ngozi"];
  const last = ["Okafor", "Adeyemi", "Bello", "Eze", "Ibrahim", "Johnson", "Nwosu", "Ogunleye", "Balogun", "Abubakar"];
  const guests = [];
  events.forEach((e, ei) => {
    const n = [48, 24, 18, 12, 20][ei];
    for (let i = 0; i < n; i++) {
      const name = `${first[(i * 7 + ei) % first.length]} ${last[(i + ei * 3) % last.length]}`;
      const status = e.status === "completed" ? "attending" : i % 5 === 0 ? "pending" : i % 7 === 0 ? "declined" : "attending";
      guests.push({ id: `g_${e.id}_${i}`, event_id: e.id, workspace_id: W, full_name: name, email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`, phone: `+23480${i % 10}555${1000 + i}`,
        tier: i % 11 === 0 ? "VVIP" : i % 4 === 0 ? "VIP" : "General", group: ["Family", "Friends", "Colleagues", "Church"][i % 4], table_number: status === "attending" ? String((i % 12) + 1) : "",
        plus_ones: i % 3 === 0 ? 1 : 0, meal_pref: ["", "Jollof & chicken", "Vegetarian", "Fish"][i % 4], invite_status: i % 6 === 0 ? "not_sent" : "sent", rsvp_status: status,
        checked_in: e.status === "completed" && i % 6 !== 0, checked_in_at: e.status === "completed" && i % 6 !== 0 ? new Date(Date.now() - 20 * 864e5).toISOString() : null, reminder_sent: false });
    }
  });
  // the demo guest account (ngozi@demo.com) is on the David & Sarah list and holds a gala ticket
  guests.push({ id: "g_ngozi", event_id: "e_david_sarah", workspace_id: W, full_name: "Ngozi Nwosu", email: "ngozi@demo.com", phone: "+2348099990001", tier: "VIP", group: "Friends", table_number: "3", plus_ones: 1, meal_pref: "Fish", invite_status: "sent", rsvp_status: "attending", checked_in: false, checked_in_at: null, reminder_sent: false });
  const waitlist = [{ id: "wl_1", event_id: "e_tunde40", workspace_id: W, full_name: "Wale Ojo", email: "wale@example.com", phone: "+2348091112222", position: 1, status: "waiting", notified_at: null }];

  const ticket_types = [
    { id: "tt_gala_regular", event_id: "e_gala", name: "Regular", price: 50000, quantity: 600, sold: 412 },
    { id: "tt_gala_vip", event_id: "e_gala", name: "VIP Table (10)", price: 1500000, quantity: 20, sold: 9 },
    { id: "tt_ats_free", event_id: "e_ats", name: "Community (Free)", price: 0, quantity: 500, sold: 221 },
    { id: "tt_ats_std", event_id: "e_ats", name: "Standard", price: 35000, quantity: 800, sold: 304 },
    { id: "tt_ats_vip", event_id: "e_ats", name: "VIP", price: 150000, quantity: 100, sold: 48 },
  ];
  const orders = [{ id: "o_ngozi", event_id: "e_gala", workspace_id: W, buyer_name: "Ngozi Nwosu", buyer_email: "ngozi@demo.com", total: 50000, status: "paid", payment_ref: "TIX-DEMO-NGZ1", created_at: "2026-11-20T10:00:00Z" }, { id: "o_demo1", event_id: "e_ats", buyer_name: "Amara Okafor", buyer_email: "amara@example.com", total: 150000, status: "paid", payment_ref: "TIX-DEMO-0481", created_at: "2026-11-02T10:00:00Z" }];
  const tickets = [{ id: "t_ngozi", order_id: "o_ngozi", event_id: "e_gala", ticket_type_id: "tt_gala_regular", holder_name: "Ngozi Nwosu", holder_email: "ngozi@demo.com", code: "COR-NGZ1-2026", seat: "Regular", status: "valid", checked_in_at: null }, { id: "t_demo1", order_id: "o_demo1", event_id: "e_ats", ticket_type_id: "tt_ats_vip", holder_name: "Amara Okafor", holder_email: "amara@example.com", code: "ATS-27-0481", seat: "VIP · A12", status: "valid", checked_in_at: null }];

  // event_vendors: brief F05 assignment pipeline. Marketplace bookings create/advance these rows.
  const event_vendors = [
    { id: "ev_1", event_id: "e_david_sarah", workspace_id: W, vendor_id: "v_elite_photography", status: "paid", agreed_amount: 300000, amount_paid: 90000, booking_id: "b_1", notes: "2 shooters, full day.", score: { attendance: 5, timeliness: 5, delivery: null, complaints: 0 } },
    { id: "ev_2", event_id: "e_david_sarah", workspace_id: W, vendor_id: "v_tasty_bites", status: "confirmed", agreed_amount: 1500000, amount_paid: 450000, booking_id: "b_2", notes: "350 plates, jollof + continental." },
    { id: "ev_3", event_id: "e_david_sarah", workspace_id: W, vendor_id: "v_royal_decorators", status: "negotiating", agreed_amount: 400000, amount_paid: 0, booking_id: "b_3", notes: "Gold & ivory theme." },
    { id: "ev_4", event_id: "e_david_sarah", workspace_id: W, vendor_id: "v_ws_generator", status: "contacted", agreed_amount: 80000, amount_paid: 0, booking_id: null, notes: "2 x 60kVA backup." },
    { id: "ev_5", event_id: "e_gala", workspace_id: W, vendor_id: "v_elite_photography", status: "contacted", agreed_amount: 150000, amount_paid: 0, booking_id: "b_4", notes: "Red carpet + candid." },
  ];
  const bookings = [
    { id: "b_1", event_id: "e_david_sarah", workspace_id: W, requester_id: "u_chioma", vendor_id: "v_elite_photography", package_id: "pkg_v_elite_photography_1", client_name: "Chioma Eze (Elegant Moments)", client_email: "chioma@demo.com", event_date: events[0].date, amount: 300000, deposit_amount: 90000, status: "deposit_paid", escrow_status: "held", notes: "Full-day coverage, 2 shooters.", created_at: "2026-11-01T09:00:00Z" },
    { id: "b_2", event_id: "e_david_sarah", workspace_id: W, requester_id: "u_chioma", vendor_id: "v_tasty_bites", package_id: "pkg_v_tasty_bites_1", client_name: "Chioma Eze (Elegant Moments)", client_email: "chioma@demo.com", event_date: events[0].date, amount: 1500000, deposit_amount: 450000, status: "deposit_paid", escrow_status: "held", notes: "350 plates, jollof + continental.", created_at: "2026-11-03T09:00:00Z" },
    { id: "b_3", event_id: "e_david_sarah", workspace_id: W, requester_id: "u_chioma", vendor_id: "v_royal_decorators", package_id: "pkg_v_royal_decorators_1", client_name: "Chioma Eze (Elegant Moments)", client_email: "chioma@demo.com", event_date: events[0].date, amount: 400000, deposit_amount: 120000, status: "requested", escrow_status: "none", notes: "Gold & ivory theme.", created_at: "2026-12-01T09:00:00Z" },
    { id: "b_4", event_id: "e_gala", workspace_id: W, requester_id: "u_chioma", vendor_id: "v_elite_photography", package_id: "pkg_v_elite_photography_0", client_name: "Chioma Eze (Elegant Moments)", client_email: "chioma@demo.com", event_date: events[1].date, amount: 150000, deposit_amount: 45000, status: "requested", escrow_status: "none", notes: "Red carpet + candid.", created_at: "2026-12-05T09:00:00Z" },
  ];

  const budget_items = [
    ["Venue", "Eko Hotel ballroom", 3500000, 3500000, 3500000, null], ["Catering", "Tasty Bites — 350 plates", 1500000, 1500000, 450000, "v_tasty_bites"],
    ["Photography", "Elite Photography — Gold", 300000, 300000, 90000, "v_elite_photography"], ["Decoration", "Royal Decorators", 450000, 400000, 0, "v_royal_decorators"],
    ["Attire", "Bride & groom", 1200000, 1100000, 1100000, null], ["Entertainment", "DJ + MC", 350000, 0, 0, null], ["Power", "Backup generators", 100000, 80000, 0, "v_ws_generator"],
  ].map(([category, description, estimated, committed, actual, vendor_id], i) => ({ id: `bi_${i}`, event_id: "e_david_sarah", workspace_id: W, category, description, estimated, committed, actual, vendor_id, receipt_url: "" }));

  const invoices = [
    { id: "inv_1", number: "INV-0001", event_id: "e_david_sarah", workspace_id: W, client_id: "c_sarah", amount: 2500000, status: "partial", issued_at: "2026-10-01", due_date: addDays(20), items: [{ desc: "Full wedding planning", qty: 1, price: 2500000 }], notes: "Thank you for choosing Elegant Moments." },
    { id: "inv_2", number: "INV-0002", event_id: "e_gala", workspace_id: W, client_id: "c_zenith", amount: 3000000, status: "sent", issued_at: "2026-11-15", due_date: addDays(10), items: [{ desc: "Gala planning & production management", qty: 1, price: 3000000 }], notes: "" },
    { id: "inv_3", number: "INV-0003", event_id: "e_naming", workspace_id: W, client_id: "c_tunde", amount: 350000, status: "paid", issued_at: "2026-10-20", due_date: addDays(-25), paid_at: addDays(-25), items: [{ desc: "Day-of coordination", qty: 1, price: 350000 }], notes: "" },
  ];
  const payment_schedule = [
    { id: "ms_1", invoice_id: "inv_1", event_id: "e_david_sarah", workspace_id: W, label: "Booking fee", amount: 500000, due_date: addDays(-60), status: "paid", paid_at: addDays(-60), reminder_sent: true },
    { id: "ms_2", invoice_id: "inv_1", event_id: "e_david_sarah", workspace_id: W, label: "First instalment", amount: 1000000, due_date: addDays(2), status: "pending", reminder_sent: false },
    { id: "ms_3", invoice_id: "inv_1", event_id: "e_david_sarah", workspace_id: W, label: "Balance", amount: 1000000, due_date: addDays(27), status: "pending", reminder_sent: false },
    { id: "ms_4", invoice_id: "inv_2", event_id: "e_gala", workspace_id: W, label: "Booking fee", amount: 900000, due_date: addDays(10), status: "pending", reminder_sent: false },
    { id: "ms_5", invoice_id: "inv_2", event_id: "e_gala", workspace_id: W, label: "Balance", amount: 2100000, due_date: addDays(45), status: "pending", reminder_sent: false },
  ];

  const tasks = [
    ["Confirm final headcount with caterer", 2, "todo", "high", "Final prep", "u_chioma"], ["Send save-the-dates", -20, "done", "medium", "Guests", "u_tolu"],
    ["Book photographer", -30, "done", "high", "Vendors", "u_chioma"], ["Approve décor mood board", 5, "in_progress", "medium", "Design", "u_chioma"],
    ["Finalise seating chart", 14, "todo", "medium", "Guests", "u_tolu"], ["Publish wedding website", -10, "done", "low", "Guests", "u_tolu"],
    ["Chase pending RSVPs", 7, "todo", "high", "Guests", "u_tolu"], ["Arrange guest transport", 20, "todo", "low", "Logistics", "u_ife"],
    ["Print seating chart & QR check-in list", 32, "todo", "medium", "Final prep", "u_tolu"],
  ].map(([title, d, status, priority, phase, assignee_id], i) => ({ id: `task_${i}`, event_id: "e_david_sarah", workspace_id: W, title, due_date: addDays(d), status, priority, phase, assignee_id, depends_on: i === 8 ? "task_4" : null }));

  const logistics = [
    ["Decor", "Centrepieces (gold)", 35, "confirmed", false], ["AV Equipment", "Wireless mics", 4, "in_progress", false], ["Power", "60kVA generator x2", 2, "not_started", true],
    ["Transport", "Guest shuttle buses", 3, "not_started", false], ["Catering Supplies", "Chafing dishes", 40, "delivered", false], ["Security", "Gate staff + metal detectors", 8, "confirmed", false],
  ].map(([category, item, quantity, status, is_critical], i) => ({ id: `lg_${i}`, event_id: "e_david_sarah", workspace_id: W, category, item, quantity, status, is_critical, assignee_id: "u_tolu", notes: "" }));

  const event_notes = [
    { id: "note_1", event_id: "e_david_sarah", workspace_id: W, author_id: "u_chioma", author_name: "Chioma Eze", content: "Client approved gold & ivory palette. Decor quote pending from Royal Decorators.", created_at: new Date(Date.now() - 6 * 864e5).toISOString() },
    { id: "note_2", event_id: "e_david_sarah", workspace_id: W, author_id: "u_tolu", author_name: "Tolu Adebayo", content: "Venue moved cocktail hour from Lagoon Deck to Terrace Lounge (renovation).", created_at: new Date(Date.now() - 2 * 864e5).toISOString() },
  ];
  const incidents = [{ id: "inc_1", event_id: "e_naming", workspace_id: W, reported_by: "Tolu Adebayo", description: "Generator failed for 6 minutes; backup kicked in.", severity: "medium", created_at: new Date(Date.now() - 20 * 864e5).toISOString(), resolved: true }];
  const feedback = [
    { id: "fb_1", event_id: "e_naming", workspace_id: W, respondent_type: "client", respondent_name: "Tunde Bakare", rating: 5, comment: "Seamless from start to finish. Guests loved the QR check-in!", submitted_at: addDays(-18), testimonial: true },
    { id: "fb_2", event_id: "e_naming", workspace_id: W, respondent_type: "guest", respondent_name: "Folake A.", rating: 4, comment: "Lovely event, food was great.", submitted_at: addDays(-19), testimonial: false },
  ];
  const intake_forms = [{ id: "if_1", workspace_id: W, title: "Wedding intake", fields: [
    { key: "full_name", label: "Your full name", type: "text", required: true }, { key: "email", label: "Email", type: "email", required: true }, { key: "phone", label: "WhatsApp number", type: "tel", required: true },
    { key: "event_type", label: "Event type", type: "select", options: ["Wedding", "Traditional wedding", "Birthday", "Corporate"], required: true }, { key: "event_date", label: "Event date", type: "date" },
    { key: "location", label: "City / venue", type: "text" }, { key: "guest_count", label: "Guest count", type: "number" }, { key: "budget_range", label: "Budget range", type: "select", options: ["Under ₦2M", "₦2M–₦5M", "₦5M–₦10M", "₦10M+"] },
    { key: "theme", label: "Theme / colours", type: "text" }, { key: "notes", label: "Anything else?", type: "textarea" }] }];
  const documents = [{ id: "doc_1", event_id: "e_david_sarah", workspace_id: W, type: "contract", title: "Planning contract — signed", file_url: "", acknowledged_at: addDays(-55), generated_at: addDays(-58), content: "" }];

  const threads = [
    { id: "th_1", booking_id: "b_1", vendor_id: "v_elite_photography", planner_profile_id: "u_chioma", vendor_profile_id: "u_elite", subject: "David & Sarah — photography", last_message_at: "2026-12-08T14:00:00Z" },
    { id: "th_2", booking_id: "b_3", vendor_id: "v_royal_decorators", planner_profile_id: "u_chioma", vendor_profile_id: null, subject: "Gold & ivory décor quote", last_message_at: "2026-12-02T11:00:00Z" },
  ];
  const messages = [
    { id: "m_1", thread_id: "th_1", sender_id: "u_chioma", sender_name: "Chioma Eze", body: "Hi Femi! Can we add a second shooter for the reception?", created_at: "2026-12-08T13:30:00Z" },
    { id: "m_2", thread_id: "th_1", sender_id: "u_elite", sender_name: "Elite Photography", body: "Absolutely — that's included in Gold. We'll send a shot list next week.", created_at: "2026-12-08T14:00:00Z" },
    { id: "m_3", thread_id: "th_2", sender_id: "u_chioma", sender_name: "Chioma Eze", body: "Could you share a quote for a gold & ivory theme for 350 guests?", created_at: "2026-12-02T11:00:00Z" },
  ];
  const payments = [
    { id: "pay_1", kind: "booking_deposit", ref: "DEP-0001", amount: 90000, currency: "NGN", status: "success", booking_id: "b_1", workspace_id: W, payer_email: "chioma@demo.com", provider: "demo", created_at: "2026-11-01T10:00:00Z" },
    { id: "pay_2", kind: "booking_deposit", ref: "DEP-0002", amount: 450000, currency: "NGN", status: "success", booking_id: "b_2", workspace_id: W, payer_email: "chioma@demo.com", provider: "demo", created_at: "2026-11-03T10:00:00Z" },
    { id: "pay_3", kind: "milestone", ref: "MIL-0001", amount: 500000, currency: "NGN", status: "success", invoice_id: "inv_1", milestone_id: "ms_1", workspace_id: W, payer_email: "sarah@example.com", provider: "demo", created_at: new Date(Date.now() - 60 * 864e5).toISOString() },
    { id: "pay_4", kind: "invoice", ref: "INV-0003", amount: 350000, currency: "NGN", status: "success", invoice_id: "inv_3", workspace_id: W, payer_email: "tunde40@example.com", provider: "demo", created_at: new Date(Date.now() - 25 * 864e5).toISOString() },
    { id: "pay_5", kind: "ticket", ref: "TIX-DEMO-0481", amount: 150000, currency: "NGN", status: "success", order_id: "o_demo1", payer_email: "amara@example.com", provider: "demo", created_at: "2026-11-02T10:00:00Z" },
  ];
  const subscriptions = [
    { id: "sub_w", workspace_id: W, owner_id: "u_chioma", plan: "pro", interval: "monthly", status: "trialing", started_at: addDays(-6), expires_at: addDays(24) },
    { id: "sub_elite", workspace_id: null, owner_id: "u_elite", plan: "vendor", interval: "monthly", status: "active", started_at: addDays(-200), expires_at: addDays(20) },
  ];
  const notifications = [
    { id: "n_1", user_id: "u_chioma", type: "rsvp", title: "9 new RSVPs", body: "Wedding of David & Sarah", link: "dashboard.html#event/e_david_sarah/guests", read: false, created_at: "2026-12-09T09:00:00Z" },
    { id: "n_2", user_id: "u_chioma", type: "payment", title: "Milestone due in 2 days", body: "First instalment · ₦1,000,000 · Sarah Johnson", link: "dashboard.html#event/e_david_sarah/budget", read: false, created_at: "2026-12-09T08:00:00Z" },
    { id: "n_3", user_id: "u_elite", type: "booking", title: "New booking request", body: "Corporate Gala Dinner", link: "vendor-dashboard.html#bookings", read: false, created_at: "2026-12-05T09:00:00Z" },
  ];
  const notifications_log = [
    { id: "nl_1", workspace_id: W, event_id: "e_david_sarah", channel: "whatsapp", recipient: "+2348055551234", message_type: "milestone_reminder", status: "sent", sent_at: new Date(Date.now() - 864e5).toISOString() },
    { id: "nl_2", workspace_id: W, event_id: "e_david_sarah", channel: "whatsapp", recipient: "14 guests", message_type: "rsvp_reminder", status: "sent", sent_at: new Date(Date.now() - 3 * 864e5).toISOString() },
  ];

  return {
    __v: buildSeed.VERSION, profiles, workspaces, workspace_members, vendors, vendor_packages, vendor_reviews, vendor_availability: [], vendor_kyc: [{ id: "v_new_bloom", vendor_id: "v_new_bloom", cac_number: "RC-1849302", cac_doc_url: "", id_type: "NIN", id_number_last4: "4471", id_doc_url: "", bank_name: "GTBank", account_number: "0123456789", account_name: "Petals by Kemi" }, { id: "v_elite_photography", vendor_id: "v_elite_photography", cac_number: "RC-1022334", id_type: "NIN", id_number_last4: "1290", bank_name: "Access Bank", account_number: "0987654321", account_name: "Elite Photography Ltd" }], leads, clients, events, event_sites,
    guests, waitlist, rsvps: [], ticket_types, orders, tickets, event_vendors, bookings, budget_items, invoices, payment_schedule, payments, tasks, logistics,
    event_notes, incidents, feedback, intake_forms, intake_responses: [], documents, proposals: [], threads, messages, subscriptions, notifications,
    notifications_log, favorites: [], automation_log: [],
  };
}
