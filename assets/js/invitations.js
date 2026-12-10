// 10 invitation card designs. Each renders a personalised card (guest name, RSVP link + QR pass)
// that planners can print, download, or share on WhatsApp from the event's Invitations tab.
import { esc, fmtDate, qrSvg } from "./ui.js";
import { loadFonts } from "./templates.js";

export const INVITES = [
  { id: "gilded", name: "Gilded Frame", bg: "#fbf8f3", fg: "#2b2118", ac: "#b8894a", hf: "Playfair Display", deco: "frame" },
  { id: "botanical", name: "Botanical", bg: "#f2f5ee", fg: "#24301f", ac: "#6b8f5e", hf: "Cormorant Garamond", deco: "leaf" },
  { id: "royal", name: "Royal Purple", bg: "#1d1029", fg: "#f6ecd9", ac: "#d4a64a", hf: "DM Serif Display", deco: "frame" },
  { id: "noir", name: "Black Tie", bg: "#0b1120", fg: "#f1f5f9", ac: "#e2b857", hf: "Playfair Display", deco: "line" },
  { id: "minimal", name: "Modern Minimal", bg: "#ffffff", fg: "#0d0d0d", ac: "#ff6b00", hf: "Outfit", deco: "none" },
  { id: "ankara", name: "Ankara Bold", bg: "#fff4e6", fg: "#1c1208", ac: "#ff6b00", hf: "Abril Fatface", deco: "dots" },
  { id: "neon", name: "Neon Party", bg: "#0c0614", fg: "#fff0fb", ac: "#ff3dac", hf: "Bebas Neue", deco: "glow" },
  { id: "confetti", name: "Confetti", bg: "#fff8ec", fg: "#2d1b4e", ac: "#ff5a5f", hf: "Poppins", deco: "confetti" },
  { id: "pastel", name: "Little Blessings", bg: "#f3f7ff", fg: "#2b3a55", ac: "#7aa7ff", hf: "Quicksand", deco: "dots" },
  { id: "corporate", name: "Corporate", bg: "#f7f9fc", fg: "#0f172a", ac: "#2563eb", hf: "Montserrat", deco: "line" },
];

export function inviteCard(design, ev, guest, rsvpUrl) {
  const d = INVITES.find((x) => x.id === design) || INVITES[0];
  loadFonts([d.hf]);
  const decoCss = {
    frame: `outline:2px solid ${d.ac};outline-offset:-14px;`,
    leaf: `background-image:radial-gradient(circle at 0 0, ${d.ac}33 0 90px, transparent 91px),radial-gradient(circle at 100% 100%, ${d.ac}33 0 110px, transparent 111px);`,
    line: `border-top:6px solid ${d.ac};`,
    dots: `background-image:radial-gradient(${d.ac}33 2px, transparent 2.5px);background-size:18px 18px;`,
    glow: `box-shadow:inset 0 0 80px ${d.ac}55;`,
    confetti: `background-image:radial-gradient(${d.ac} 3px,transparent 3.5px),radial-gradient(#ffb400 3px,transparent 3.5px);background-size:70px 70px,90px 90px;background-position:5px 10px,40px 50px;`,
    none: "",
  }[d.deco];
  const wedding = ["wedding", "traditional"].includes(ev.type);
  return `<div class="inv-card" style="width:420px;aspect-ratio:5/7;background:${d.bg};color:${d.fg};${decoCss}border-radius:14px;padding:44px 34px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:Inter,sans-serif;box-sizing:border-box;position:relative;overflow:hidden">
    <div style="letter-spacing:.3em;font-size:11px;text-transform:uppercase;color:${d.ac};font-weight:700">${guest ? `Dear ${esc(guest.full_name.split(" ")[0])}` : "You're invited"}</div>
    <div style="font-size:13px;margin:16px 0 6px;opacity:.8">${wedding ? "together with their families" : "you are warmly invited to"}</div>
    <div style="font-family:'${d.hf}',serif;font-size:${d.hf === "Bebas Neue" ? 52 : 38}px;line-height:1.05;margin:6px 0 14px">${esc(ev.hosts || ev.title)}</div>
    <div style="font-size:13px;opacity:.85">${wedding ? "request the pleasure of your company at their wedding" : esc(ev.title)}</div>
    <div style="width:60px;height:2px;background:${d.ac};margin:20px 0"></div>
    <div style="font-weight:700;letter-spacing:.12em;text-transform:uppercase;font-size:13px">${fmtDate(ev.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
    <div style="font-size:13px;margin-top:4px;opacity:.85">${esc(ev.start_time || "")} · ${esc(ev.venue || "")}${ev.city ? ", " + esc(ev.city) : ""}</div>
    <div style="margin-top:22px;background:#fff;padding:6px;border-radius:8px;width:92px;height:92px">${qrSvg(guest ? "G-" + guest.id : rsvpUrl, 2)}</div>
    <div style="font-size:11px;margin-top:8px;opacity:.75">${guest ? `Pass for ${esc(guest.full_name)}${guest.plus_ones ? ` +${guest.plus_ones}` : ""}${guest.table_number ? ` · Table ${esc(guest.table_number)}` : ""}` : "Scan to RSVP"}</div>
    <div style="font-size:11px;margin-top:6px;opacity:.75">RSVP: ${esc(rsvpUrl.replace(/^https?:\/\//, "").slice(0, 48))}</div>
  </div>`;
}
