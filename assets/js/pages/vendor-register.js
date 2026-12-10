// Vendor registration (brief F23 + marketplace onboarding). 7 steps:
// account → business → location & contact → packages → portfolio → verification & payout → plan & submit.
// Submitting creates vendors (status "pending") + vendor_packages + a 14-day listing trial, and emits
// vendor.registered → WF-16 (admin verification queue in admin.html#vendors).
import { db } from "../db.js";
import { $, $$, esc, money, toast, icon, icons, renderPublicNav, renderFooter, formData } from "../ui.js";
import { CATEGORIES, CITIES } from "../seed.js";
import { CONFIG, PLANS } from "../config.js";
import * as api from "../api.js";

let user = await renderPublicNav("vendor-register.html");
if (user && user.role === "vendor" && (await api.vendorForUser(user))) location.href = "vendor-dashboard.html";

const KEY = "de_vendor_draft";
const d = Object.assign({ packages: [{ name: "Silver", price: "", description: "", features: "" }, { name: "Gold", price: "", description: "", features: "" }, { name: "Premium", price: "", description: "", features: "" }], gallery: [], extra_categories: [], service_areas: [] }, JSON.parse(localStorage.getItem(KEY) || "{}"));
const save = () => localStorage.setItem(KEY, JSON.stringify(d));
const STEPS = ["Account", "Business", "Location", "Packages", "Portfolio", "Verification", "Plan"];
let step = user ? 1 : 0;

const main = document.createElement("main");
main.innerHTML = `<section style="background:linear-gradient(135deg,#0b1120,#1e293b);color:#fff"><div class="de-wrap" style="padding:56px 28px 40px">
  <span class="de-pill" style="background:rgba(255,107,0,.18);color:#ffb27a">For vendors</span>
  <h1 class="de-h1" style="margin-top:14px">Get booked by Africa's top event planners</h1>
  <p style="color:#cbd5e1;max-width:620px;font-size:17px;line-height:1.6">List your business on the ${CONFIG.BRAND} marketplace. Planners find you, book a package, and pay a ${CONFIG.BOOKING_DEPOSIT_PERCENT}% deposit into escrow, released to you after the event. ${money(PLANS.vendor.price)}/month after a 14-day free trial.</p>
  <div class="de-row mt16" style="gap:26px;color:#94a3b8;font-size:14px"><span>✓ Verified badge</span><span>✓ Escrow-protected deposits</span><span>✓ WhatsApp booking alerts</span><span>✓ Reviews & performance score</span></div></div></section>
  <div class="de-wrap" style="max-width:820px"><div class="de-steps" id="steps"></div><div class="de-card" style="padding:28px" id="body"></div></div>`;
document.body.appendChild(main);
renderFooter();
render();

function render() {
  $("#steps").innerHTML = STEPS.map((s, i) => `<div class="${i < step ? "done" : i === step ? "on" : ""}"><i></i><span class="xs ${i === step ? "b" : "mut"}">${i + 1}. ${s}</span></div>`).join("");
  const B = $("#body");
  const nav = (next = "Continue") => `<div class="de-row between mt24">${step > (user ? 1 : 0) ? `<button type="button" class="de-btn" data-back>${icon("arrow-left", 15)} Back</button>` : "<span></span>"}<button class="de-btn primary">${next} ${icon("arrow-right", 15)}</button></div>`;
  const v = (k) => esc(d[k] ?? "");
  if (step === 0) {
    B.innerHTML = `<h2 class="de-h3">Create your vendor account</h2><p class="muted small mb16">Already have one? <a class="de-link" href="login.html?next=vendor-register.html">Log in</a></p>
      <form class="de-form" id="f"><div class="de-grid g2"><label class="de-field"><span>Your full name</span><input name="full_name" required value="${v("full_name")}"></label>
      <label class="de-field"><span>WhatsApp number</span><input name="phone" type="tel" required placeholder="+234…" value="${v("phone")}"></label></div>
      <label class="de-field"><span>Email</span><input name="email" type="email" required value="${v("email")}"></label>
      <label class="de-field"><span>Password</span><input name="password" type="password" minlength="8" required></label>
      <label class="de-check small"><input type="checkbox" required> I agree to the <a class="de-link" href="help.html#terms">Terms</a>, <a class="de-link" href="help.html#vendors">Vendor Guidelines</a> and <a class="de-link" href="help.html#privacy">Privacy Policy</a></label>${nav("Create account")}</form>`;
  } else if (step === 1) {
    B.innerHTML = `<h2 class="de-h3">Tell planners about your business</h2>
      <form class="de-form" id="f"><label class="de-field"><span>Business name</span><input name="business_name" required value="${v("business_name")}"></label>
      <label class="de-field"><span>Main category</span><select name="category" required><option value="">Choose…</option>${CATEGORIES.map((c) => `<option value="${c.id}" ${d.category === c.id ? "selected" : ""}>${c.label}</option>`).join("")}</select></label>
      <div class="de-field"><span>Also offer (optional)</span><div class="de-chips">${CATEGORIES.map((c) => `<label class="de-chip ${d.extra_categories.includes(c.id) ? "on" : ""}"><input type="checkbox" name="extra_categories" value="${c.id}" ${d.extra_categories.includes(c.id) ? "checked" : ""} hidden>${c.label}</label>`).join("")}</div></div>
      <label class="de-field"><span>About your business</span><textarea name="about" required minlength="40" placeholder="What makes you different, your style, the events you love doing…">${v("about")}</textarea><small>At least 40 characters. This is the first thing planners read.</small></label>
      <div class="de-grid g2"><label class="de-field"><span>Years in business</span><input name="years_experience" type="number" min="0" value="${v("years_experience")}"></label><label class="de-field"><span>Events completed</span><input name="events_completed" type="number" min="0" value="${v("events_completed")}"></label></div>${nav()}</form>`;
    $$(".de-chip input").forEach((c) => (c.onchange = () => c.parentElement.classList.toggle("on", c.checked)));
  } else if (step === 2) {
    B.innerHTML = `<h2 class="de-h3">Where do you work?</h2>
      <form class="de-form" id="f"><div class="de-grid g2"><label class="de-field"><span>City</span><input name="city" list="cities" required value="${v("city")}"><datalist id="cities">${CITIES.map((c) => `<option>${c}</option>`).join("")}</datalist></label>
      <label class="de-field"><span>State</span><input name="state" value="${v("state")}"></label></div>
      <label class="de-field"><span>Business address</span><input name="address" value="${v("address")}"><small>Shown only to planners who have booked you.</small></label>
      <div class="de-field"><span>Cities you also serve</span><div class="de-chips">${CITIES.map((c) => `<label class="de-chip ${d.service_areas.includes(c) ? "on" : ""}"><input type="checkbox" name="service_areas" value="${c}" ${d.service_areas.includes(c) ? "checked" : ""} hidden>${c}</label>`).join("")}</div></div>
      <div class="de-grid g2"><label class="de-field"><span>Business phone</span><input name="biz_phone" type="tel" required value="${esc(d.biz_phone || user?.phone || "")}"></label><label class="de-field"><span>WhatsApp for booking alerts</span><input name="whatsapp" type="tel" value="${esc(d.whatsapp || user?.phone || "")}"></label></div>
      <div class="de-grid g2"><label class="de-field"><span>Business email</span><input name="biz_email" type="email" required value="${esc(d.biz_email || user?.email || "")}"></label><label class="de-field"><span>Instagram</span><input name="instagram" placeholder="@yourbusiness" value="${v("instagram")}"></label></div>
      <div class="de-grid g2"><label class="de-field"><span>Website</span><input name="website" placeholder="https://" value="${v("website")}"></label>${d.category === "venue" ? `<label class="de-field"><span>Venue capacity (guests)</span><input name="capacity" type="number" min="1" value="${v("capacity")}"></label>` : ""}</div>${nav()}</form>`;
    $$(".de-chip input").forEach((c) => (c.onchange = () => c.parentElement.classList.toggle("on", c.checked)));
  } else if (step === 3) {
    B.innerHTML = `<h2 class="de-h3">Your packages</h2><p class="muted small mb16">Planners book a package. Add at least one; three is best (most planners pick the middle one).</p>
      <form class="de-form" id="f"><label class="de-field" style="max-width:260px"><span>Price is</span><select name="price_unit"><option value="">Per event</option>${["/plate", "/hour", "/day", "/guest", "/outfit", "/usher"].map((u) => `<option value="${u}" ${d.price_unit === u ? "selected" : ""}>Per ${u.slice(1)}</option>`).join("")}</select></label>
      ${d.packages.map((p, i) => `<div class="de-card flat" style="background:var(--bg-soft)"><div class="de-grid g2"><label class="de-field"><span>Package ${i + 1} name</span><input name="pk_name_${i}" ${i === 0 ? "required" : ""} value="${esc(p.name)}"></label><label class="de-field"><span>Price (₦)</span><input name="pk_price_${i}" type="number" min="0" ${i === 0 ? "required" : ""} value="${esc(p.price)}"></label></div>
        <label class="de-field mt8"><span>Short description</span><input name="pk_desc_${i}" value="${esc(p.description)}"></label>
        <label class="de-field mt8"><span>What's included (one per line)</span><textarea name="pk_feat_${i}" style="min-height:70px">${esc(p.features)}</textarea></label></div>`).join("")}${nav()}</form>`;
  } else if (step === 4) {
    B.innerHTML = `<h2 class="de-h3">Show your work</h2><p class="muted small mb16">A cover photo and at least 3 portfolio photos. Listings with 6+ photos get twice the booking requests.</p>
      <form class="de-form" id="f"><div class="de-field"><span>Cover photo</span><div class="de-row"><div id="cov" style="width:200px;height:120px;border-radius:12px;background:var(--bg-soft) center/cover;${d.cover_url ? `background-image:url('${esc(d.cover_url)}')` : ""}"></div><input type="file" accept="image/*" id="cover" style="max-width:260px"></div></div>
      <div class="de-field"><span>Portfolio (up to 12)</span><input type="file" accept="image/*" multiple id="gal"><div id="gl" class="de-row mt8"></div></div>
      <label class="de-field"><span>Or paste image links (one per line)</span><textarea id="urls" style="min-height:60px" placeholder="https://…"></textarea></label>${nav()}</form>`;
    const paintG = () => { $("#gl").innerHTML = d.gallery.map((g, i) => `<div style="position:relative;width:92px;height:92px;border-radius:10px;background:url('${esc(g)}') center/cover var(--bg-soft)"><button type="button" class="de-icon-btn" data-rm="${i}" style="position:absolute;top:4px;right:4px;width:24px;height:24px">×</button></div>`).join(""); $$("[data-rm]").forEach((b) => (b.onclick = () => { d.gallery.splice(+b.dataset.rm, 1); save(); paintG(); })); };
    paintG();
    $("#cover").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; d.cover_url = await upload(f); save(); $("#cov").style.backgroundImage = `url('${d.cover_url}')`; };
    $("#gal").onchange = async (e) => { for (const f of [...e.target.files].slice(0, 12 - d.gallery.length)) d.gallery.push(await upload(f)); save(); paintG(); };
  } else if (step === 5) {
    B.innerHTML = `<h2 class="de-h3">Verification & payouts</h2><p class="muted small mb16">We verify every vendor before they go live (usually within 24 hours). Your documents are private and only seen by our team.</p>
      <form class="de-form" id="f"><div class="de-grid g2"><label class="de-field"><span>CAC registration number</span><input name="cac_number" placeholder="RC-1234567 or BN-…" value="${v("cac_number")}"><small>Optional for freelancers, required for the Verified badge.</small></label>
        <label class="de-field"><span>CAC certificate</span><input type="file" accept="image/*,application/pdf" data-up="cac_doc_url"><small>${d.cac_doc_url ? "✓ Uploaded" : "PDF or photo"}</small></label></div>
      <div class="de-grid g2"><label class="de-field"><span>Owner ID type</span><select name="id_type" required>${["NIN", "Driver's licence", "International passport", "Voter's card"].map((t) => `<option ${d.id_type === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="de-field"><span>ID number</span><input name="id_number" required value="${v("id_number")}"></label></div>
      <label class="de-field"><span>Photo of ID</span><input type="file" accept="image/*,application/pdf" data-up="id_doc_url" ${d.id_doc_url ? "" : "required"}><small>${d.id_doc_url ? "✓ Uploaded" : ""}</small></label>
      <h3 class="de-h3 mt16">Payout account</h3><p class="muted small">Escrow releases and booking payments are paid here via Flutterwave transfers.</p>
      <div class="de-grid g3"><label class="de-field"><span>Bank</span><select name="bank_name" required>${["Access Bank", "GTBank", "First Bank", "Zenith Bank", "UBA", "Kuda", "Opay", "Moniepoint", "Wema Bank", "Fidelity Bank", "Stanbic IBTC", "Sterling Bank"].map((b) => `<option ${d.bank_name === b ? "selected" : ""}>${b}</option>`).join("")}</select></label>
        <label class="de-field"><span>Account number</span><input name="account_number" required pattern="\\d{10}" title="10-digit NUBAN" value="${v("account_number")}"></label>
        <label class="de-field"><span>Account name</span><input name="account_name" required value="${v("account_name")}"></label></div>${nav()}</form>`;
    $$("[data-up]").forEach((i) => (i.onchange = async () => { if (i.files[0]) { d[i.dataset.up] = await upload(i.files[0], "kyc"); save(); i.nextElementSibling.textContent = "✓ Uploaded"; } }));
  } else if (step === 6) {
    const cat = CATEGORIES.find((c) => c.id === d.category);
    B.innerHTML = `<h2 class="de-h3">Review & submit</h2>
      <div class="de-grid g2 mt16"><div class="de-vcard" style="cursor:default"><div class="img" style="background-image:url('${esc(d.cover_url || "")}')"><span class="tag">${esc(cat?.label || "")}</span></div><div class="body"><b>${esc(d.business_name)}</b><div class="small muted">${esc(d.city)} · from ${money(Math.min(...d.packages.filter((p) => p.price).map((p) => +p.price)))}${esc(d.price_unit || "")}</div><p class="small muted">${esc((d.about || "").slice(0, 110))}…</p></div></div>
      <div class="de-card flat" style="border:2px solid var(--orange)"><span class="de-pill amber">Vendor listing</span><div style="font:700 30px Poppins;margin:10px 0">${money(PLANS.vendor.price)}<span class="small muted">/month</span></div>
        <p class="small muted">First 14 days free. Cancel anytime. Pay annually and save 20%.</p><ul class="small" style="padding-left:18px;line-height:1.9"><li>Marketplace listing + Verified badge</li><li>Unlimited booking requests</li><li>Escrow-protected deposits</li><li>WhatsApp + email booking alerts</li><li>Reviews and performance score</li></ul></div></div>
      <form id="f"><label class="de-check small mt24"><input type="checkbox" required> I confirm the details are true and agree to the ${CONFIG.PLATFORM_FEE_PERCENT}% platform fee on bookings paid through ${CONFIG.BRAND}.</label>${nav("Submit for verification")}</form>`;
  } else {
    B.innerHTML = `<div class="center" style="padding:20px 0"><div style="width:68px;height:68px;border-radius:50%;background:#dcfce7;color:#16a34a;display:inline-flex;align-items:center;justify-content:center">${icon("check", 34)}</div>
      <h2 class="de-h2 mt16">Application received</h2><p class="muted" style="max-width:460px;margin:10px auto 22px">Our team is checking your documents. We'll WhatsApp and email you when you're live, usually within 24 hours. You can finish your profile meanwhile.</p>
      <a class="de-btn primary lg" href="vendor-dashboard.html">Go to vendor dashboard</a></div>`;
    $("#steps").innerHTML = "";
  }
  icons();
  const back = $("[data-back]"); if (back) back.onclick = () => { step--; render(); };
  const f = $("#f"); if (f) f.onsubmit = (e) => { e.preventDefault(); next(f).catch((err) => toast(err.message, "err")); };
}

async function next(f) {
  const x = formData(f);
  if (step === 0) {
    Object.assign(d, { full_name: x.full_name, phone: x.phone, email: x.email }); save();
    user = await api.signUp({ ...x, role: "vendor" });
  } else if (step === 1) { Object.assign(d, x, { extra_categories: [].concat(x.extra_categories || []) }); }
  else if (step === 2) { Object.assign(d, x, { service_areas: [].concat(x.service_areas || []) }); }
  else if (step === 3) {
    d.price_unit = x.price_unit;
    d.packages = d.packages.map((p, i) => ({ name: x[`pk_name_${i}`] || "", price: x[`pk_price_${i}`] || "", description: x[`pk_desc_${i}`] || "", features: x[`pk_feat_${i}`] || "" }));
    if (!d.packages.some((p) => p.name && +p.price > 0)) throw new Error("Add at least one package with a price.");
  } else if (step === 4) {
    const urls = $("#urls").value.split(/\s+/).filter((u) => /^https?:\/\//.test(u));
    d.gallery.push(...urls);
    if (!d.cover_url && d.gallery.length) d.cover_url = d.gallery[0];
    if (!d.cover_url) throw new Error("Add a cover photo.");
  } else if (step === 5) { Object.assign(d, x); }
  else if (step === 6) {
    const v = await api.registerVendor(user, {
      ...d, phone: d.biz_phone || d.phone, email: d.biz_email || d.email,
      packages: d.packages.filter((p) => p.name && +p.price > 0).map((p) => ({ ...p, features: String(p.features || "").split("\n").map((s) => s.trim()).filter(Boolean) })),
    });
    localStorage.removeItem(KEY);
    toast(`${v.business_name} submitted for verification`);
  }
  save(); step++; render(); scrollTo({ top: 0, behavior: "smooth" });
}

async function upload(file, bucket = "vendor-media") {
  if (file.size > 5e6) { toast("Max 5MB per file", "err"); throw new Error("too big"); }
  if (db.mode === "demo" && file.size > 4e5 && file.type.startsWith("image/")) return await shrink(file);
  return db.uploadFile(file, bucket);
}
// demo mode keeps files in localStorage, so downscale big photos first
function shrink(file) {
  return new Promise((res) => { const img = new Image(); img.onload = () => { const s = Math.min(1, 900 / img.width); const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.72)); }; img.src = URL.createObjectURL(file); });
}
