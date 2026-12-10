// Event website templates. A template = theme tokens + hero layout + default section list.
// The same renderer (site-render.js) draws every template, so planner edits in the builder
// (text, colors, fonts, section order/visibility) work across all of them.
import { IMG, PHOTOS } from "./seed.js";

export const FONTS = ["Playfair Display", "Poppins", "Inter", "Cormorant Garamond", "Great Vibes", "Montserrat", "Space Grotesk", "DM Serif Display", "Bebas Neue", "Lora", "Josefin Sans", "Abril Fatface", "Outfit", "Quicksand"];
const LOCAL_FONTS = ["Playfair Display", "Poppins", "Inter"];

export function loadFonts(families) {
  const need = [...new Set(families)].filter((f) => f && !LOCAL_FONTS.includes(f));
  if (!need.length) return;
  const id = "de-gf-" + need.join("-").replace(/\s/g, "");
  if (document.getElementById(id)) return;
  const l = document.createElement("link"); l.id = id; l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?" + need.map((f) => "family=" + f.replace(/ /g, "+") + ":wght@400;600;700").join("&") + "&display=swap";
  document.head.appendChild(l);
}

// section ids understood by the renderer
export const SECTION_TYPES = {
  hero: "Hero & countdown", story: "Our story / About", schedule: "Schedule / Agenda", speakers: "Speakers / Hosts",
  gallery: "Gallery", venue: "Venue & map", rsvp: "RSVP form", tickets: "Tickets", registry: "Gift registry",
  hotels: "Hotels & travel", dresscode: "Dress code", faq: "FAQ", contact: "Contact",
};

const S = (...ids) => ids.map((type) => ({ type, enabled: true }));

export const TEMPLATES = [
  { id: "classic-romance", name: "Classic Romance", types: ["wedding"], tagline: "Timeless ivory & gold with a full-bleed photo hero.",
    cover: IMG(PHOTOS.wedding, 1600), hero: "fullbleed",
    theme: { bg: "#fbf8f3", surface: "#ffffff", text: "#2b2118", muted: "#8a7b6b", primary: "#b8894a", accent: "#2b2118", headingFont: "Playfair Display", bodyFont: "Inter", radius: 14, dark: false },
    sections: S("hero", "story", "schedule", "gallery", "venue", "rsvp", "registry", "faq") },
  { id: "garden-bloom", name: "Garden Bloom", types: ["wedding", "baby"], tagline: "Soft sage greens and botanical calm, split hero.",
    cover: IMG(PHOTOS.flowers, 1600), hero: "split",
    theme: { bg: "#f4f6f1", surface: "#ffffff", text: "#24301f", muted: "#6f7d67", primary: "#6b8f5e", accent: "#c98d6b", headingFont: "Cormorant Garamond", bodyFont: "Inter", radius: 22, dark: false },
    sections: S("hero", "story", "schedule", "gallery", "dresscode", "rsvp", "hotels", "registry") },
  { id: "royal-heritage", name: "Royal Heritage", types: ["traditional", "wedding"], tagline: "Regal purple & gold for traditional ceremonies.",
    cover: IMG(PHOTOS.wedding3, 1600), hero: "framed",
    theme: { bg: "#1d1029", surface: "#2a1838", text: "#f6ecd9", muted: "#c7b38d", primary: "#d4a64a", accent: "#7d3c98", headingFont: "DM Serif Display", bodyFont: "Josefin Sans", radius: 6, dark: true, pattern: true },
    sections: S("hero", "story", "schedule", "dresscode", "gallery", "venue", "rsvp", "registry") },
  { id: "modern-minimal", name: "Modern Minimal", types: ["wedding", "birthday", "party", "corporate"], tagline: "Monochrome, oversized type, zero clutter.",
    cover: IMG(PHOTOS.couple, 1600), hero: "minimal",
    theme: { bg: "#ffffff", surface: "#f4f4f4", text: "#0d0d0d", muted: "#777777", primary: "#0d0d0d", accent: "#ff6b00", headingFont: "Outfit", bodyFont: "Inter", radius: 0, dark: false },
    sections: S("hero", "story", "schedule", "venue", "rsvp", "faq") },
  { id: "midnight-gala", name: "Midnight Gala", types: ["corporate", "party"], tagline: "Black-tie navy & gold for awards and dinners.",
    cover: IMG(PHOTOS.gala, 1600), hero: "fullbleed",
    theme: { bg: "#0b1120", surface: "#111a2e", text: "#f1f5f9", muted: "#94a3b8", primary: "#e2b857", accent: "#ff6b00", headingFont: "Playfair Display", bodyFont: "Inter", radius: 12, dark: true },
    sections: S("hero", "story", "schedule", "speakers", "dresscode", "tickets", "venue", "faq") },
  { id: "corporate-summit", name: "Corporate Summit", types: ["corporate", "conference"], tagline: "Clean blue corporate layout with agenda first.",
    cover: IMG(PHOTOS.conference2, 1600), hero: "split",
    theme: { bg: "#f7f9fc", surface: "#ffffff", text: "#0f172a", muted: "#64748b", primary: "#2563eb", accent: "#0ea5e9", headingFont: "Montserrat", bodyFont: "Inter", radius: 12, dark: false },
    sections: S("hero", "story", "schedule", "speakers", "tickets", "venue", "hotels", "faq", "contact") },
  { id: "tech-conference", name: "Tech Conference", types: ["conference", "corporate"], tagline: "Dark mode, neon gradients, speakers & multi-track agenda.",
    cover: IMG(PHOTOS.conference, 1600), hero: "gradient",
    theme: { bg: "#070b17", surface: "#0f1629", text: "#e6ebff", muted: "#8b95b5", primary: "#7c5cff", accent: "#22d3ee", headingFont: "Space Grotesk", bodyFont: "Inter", radius: 16, dark: true },
    sections: S("hero", "story", "speakers", "schedule", "tickets", "venue", "faq", "contact") },
  { id: "birthday-neon", name: "Neon Night", types: ["birthday", "party"], tagline: "Hot pink & cyan glow for milestone birthdays.",
    cover: IMG(PHOTOS.birthday, 1600), hero: "gradient",
    theme: { bg: "#0c0614", surface: "#1a0f29", text: "#fff0fb", muted: "#c9a9d6", primary: "#ff3dac", accent: "#29e0ff", headingFont: "Bebas Neue", bodyFont: "Poppins", radius: 18, dark: true },
    sections: S("hero", "story", "schedule", "dresscode", "gallery", "rsvp", "venue") },
  { id: "confetti-pop", name: "Confetti Pop", types: ["birthday", "baby", "party"], tagline: "Bright, playful and colourful — great for kids & showers.",
    cover: IMG(PHOTOS.party, 1600), hero: "card",
    theme: { bg: "#fff8ec", surface: "#ffffff", text: "#2d1b4e", muted: "#7a6a92", primary: "#ff5a5f", accent: "#ffb400", headingFont: "Poppins", bodyFont: "Poppins", radius: 26, dark: false, confetti: true },
    sections: S("hero", "story", "schedule", "rsvp", "registry", "venue") },
  { id: "afro-fiesta", name: "Afro Fiesta", types: ["party", "concert", "birthday", "traditional"], tagline: "Bold Ankara-inspired orange & green for owambes.",
    cover: IMG(PHOTOS.dj, 1600), hero: "framed",
    theme: { bg: "#fff4e6", surface: "#ffffff", text: "#1c1208", muted: "#7c6650", primary: "#ff6b00", accent: "#0e8a4f", headingFont: "Abril Fatface", bodyFont: "Poppins", radius: 8, dark: false, pattern: true },
    sections: S("hero", "story", "schedule", "dresscode", "gallery", "rsvp", "venue", "faq") },
  { id: "serene-tribute", name: "Serene Tribute", types: ["memorial", "religious"], tagline: "Gentle, respectful layout for memorials and services.",
    cover: IMG(PHOTOS.outdoor, 1600), hero: "minimal",
    theme: { bg: "#f6f5f2", surface: "#ffffff", text: "#2e2e2e", muted: "#7a7a7a", primary: "#5b6b7a", accent: "#a38f6d", headingFont: "Lora", bodyFont: "Inter", radius: 10, dark: false },
    sections: S("hero", "story", "schedule", "venue", "gallery", "rsvp", "contact") },
  { id: "grace-fellowship", name: "Grace Fellowship", types: ["religious", "conference"], tagline: "Warm cream & burgundy for services, crusades and retreats.",
    cover: IMG(PHOTOS.hall, 1600), hero: "split",
    theme: { bg: "#fbf6ee", surface: "#ffffff", text: "#3a1d1d", muted: "#8b6f6f", primary: "#8c1c3a", accent: "#c79a3b", headingFont: "Josefin Sans", bodyFont: "Inter", radius: 14, dark: false },
    sections: S("hero", "story", "schedule", "speakers", "venue", "rsvp", "contact") },
  { id: "little-blessings", name: "Little Blessings", types: ["baby", "birthday"], tagline: "Pastel baby shower & naming-ceremony design.",
    cover: IMG(PHOTOS.cake, 1600), hero: "card",
    theme: { bg: "#f3f7ff", surface: "#ffffff", text: "#2b3a55", muted: "#7d8aa5", primary: "#7aa7ff", accent: "#ff9ec7", headingFont: "Quicksand", bodyFont: "Quicksand", radius: 24, dark: false },
    sections: S("hero", "story", "schedule", "registry", "rsvp", "venue") },
  { id: "concert-live", name: "Live On Stage", types: ["concert", "party"], tagline: "Ticket-first poster layout for shows and festivals.",
    cover: IMG(PHOTOS.dj, 1600), hero: "poster",
    theme: { bg: "#0a0a0a", surface: "#161616", text: "#ffffff", muted: "#a3a3a3", primary: "#ff2e2e", accent: "#ffd400", headingFont: "Bebas Neue", bodyFont: "Inter", radius: 4, dark: true },
    sections: S("hero", "tickets", "speakers", "schedule", "venue", "faq") },
];

export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];

export function defaultContent(tpl, ev) {
  const wedding = ["wedding", "traditional"].includes(ev.type);
  const conf = ["conference", "corporate"].includes(ev.type);
  return {
    headline: wedding ? "We're getting married" : conf ? "You're invited" : ev.type === "memorial" ? "In loving memory" : "Join the celebration",
    names: ev.hosts || ev.title,
    story: wedding ? "Tell your guests how you met, the proposal, and what this day means to you." : `Everything you need to know about ${ev.title}. Edit this text in the website builder.`,
    schedule: conf
      ? [{ time: "9:00 AM", title: "Registration & breakfast", place: "Main lobby" }, { time: "10:00 AM", title: "Opening keynote", place: "Main hall" }, { time: "1:00 PM", title: "Networking lunch", place: "Terrace" }, { time: "4:00 PM", title: "Closing panel", place: "Main hall" }]
      : [{ time: "2:00 PM", title: "Guest arrival", place: ev.venue || "Venue" }, { time: "3:00 PM", title: wedding ? "Ceremony" : "Welcome", place: ev.venue || "Venue" }, { time: "6:00 PM", title: "Reception & dinner", place: ev.venue || "Venue" }],
    speakers: conf ? [{ name: "Speaker Name", role: "CEO, Company" }, { name: "Speaker Name", role: "Founder, Startup" }, { name: "Speaker Name", role: "Investor" }] : [{ name: ev.hosts || "Host", role: "Host" }],
    dresscode: wedding ? "Formal — colours of the day are gold and ivory." : "Smart casual.",
    hotels: [{ name: "Partner hotel", note: "Mention the event for a group rate." }],
    faq: [{ q: "Can I bring a plus-one?", a: "Please check your invitation — it lists everyone included." }, { q: "Is there parking?", a: "Yes, free parking is available at the venue." }],
    registry_url: "", contact_email: ev.client_email || "", contact_phone: "",
    gallery: [], sections: tpl.sections.map((s) => ({ ...s })),
  };
}
