// Shared UI helpers and the site chrome (top nav, footer, app sidebar).
import { CONFIG } from "./config.js";
import { db } from "./db.js";

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const params = () => Object.fromEntries(new URLSearchParams(location.search));
export const money = (n, unit = "") => "₦" + Number(n || 0).toLocaleString("en-NG") + (unit || "");
export const moneyShort = (n) => n >= 1e6 ? `₦${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `₦${Math.round(n / 1e3)}k` : money(n);
export const fmtDate = (d, o = { day: "numeric", month: "short", year: "numeric" }) => d ? new Date(d + (String(d).length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-GB", o) : "";
export const daysUntil = (d) => Math.ceil((new Date(d + "T00:00:00") - new Date()) / 864e5);
export const slugify = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
export const siteUrl = (sub) => `${sub}.${CONFIG.ROOT_DOMAIN}`;
export const icon = (name, size = 18) => `<i data-lucide="${name}" style="width:${size}px;height:${size}px"></i>`;
export const icons = () => window.lucide && window.lucide.createIcons();

export function toast(msg, kind = "ok") {
  let box = $("#de-toasts");
  if (!box) { box = document.createElement("div"); box.id = "de-toasts"; document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = `de-toast ${kind}`; t.textContent = msg; box.appendChild(t);
  setTimeout(() => t.classList.add("out"), 3200); setTimeout(() => t.remove(), 3700);
}

export function modal(html, { width = 520, onClose } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "de-modal-wrap";
  wrap.innerHTML = `<div class="de-modal" style="max-width:${width}px"><button class="de-modal-x" aria-label="Close">×</button>${html}</div>`;
  const close = () => { wrap.remove(); onClose && onClose(); };
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  wrap.querySelector(".de-modal-x").onclick = close;
  document.body.appendChild(wrap); icons();
  return { el: wrap.querySelector(".de-modal"), close };
}

export function formData(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) {
    if (k in o) o[k] = [].concat(o[k], v); else o[k] = v;
  }
  return o;
}

export function qrSvg(text, cell = 4) {
  if (!window.qrcode) return `<div class="muted">${esc(text)}</div>`;
  const q = window.qrcode(0, "M"); q.addData(String(text)); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

export const logo = (dark = false) => `
  <a href="index.html" class="de-logo ${dark ? "dark" : ""}">
    <span class="de-logo-badge">DE</span><span class="de-logo-word">downtown <b>events</b></span>
  </a>`;

const NAV = [
  ["marketplace.html", "Vendors"], ["planners.html", "For Planners"], ["templates.html", "Templates"],
  ["discover.html", "Discover"], ["pricing.html", "Pricing"],
];

export function dashboardFor(user) {
  if (!user) return "login.html";
  return { vendor: "vendor-dashboard.html", admin: "admin.html", guest: "account.html" }[user.role] || "dashboard.html";
}

export async function renderPublicNav(active = "") {
  const user = await db.currentUser();
  const el = document.createElement("header");
  el.className = "de-nav";
  el.innerHTML = `
    <div class="de-nav-in">
      ${logo()}
      <nav class="de-nav-links">${NAV.map(([h, l]) => `<a href="${h}" class="${active === h ? "on" : ""}">${l}</a>`).join("")}</nav>
      <div class="de-nav-cta">
        ${user
          ? `<a class="de-btn ghost sm" href="${dashboardFor(user)}">${icon("layout-dashboard", 16)} Dashboard</a>
             <button class="de-btn ghost sm" data-signout>Sign out</button>`
          : `<a class="de-link" href="login.html">Log in</a>
             <a class="de-btn sm" href="vendor-register.html">Join as Vendor</a>
             <a class="de-btn primary sm" href="signup.html">Get Started</a>`}
      </div>
      <button class="de-burger" aria-label="Menu">${icon("menu", 22)}</button>
    </div>`;
  document.body.prepend(el);
  el.querySelector(".de-burger").onclick = () => el.classList.toggle("open");
  const so = el.querySelector("[data-signout]");
  if (so) so.onclick = async () => { await db.signOut(); location.href = "index.html"; };
  icons();
  return user;
}

export function renderFooter() {
  const f = document.createElement("footer");
  f.className = "de-footer";
  f.innerHTML = `
    <div class="de-footer-in">
      <div>${logo(true)}<p class="muted" style="max-width:280px;margin-top:12px">The complete event ecosystem for Africa — vendors, websites, ticketing and management in one place.</p></div>
      <div><h4>Product</h4><a href="marketplace.html">Vendor Marketplace</a><a href="templates.html">Website Templates</a><a href="builder.html">Website Builder</a><a href="dashboard.html">Event Management</a><a href="tickets.html?e=africatechsummit">Ticketing</a><a href="pricing.html">Pricing</a></div>
      <div><h4>Join</h4><a href="signup.html?role=planner">For Event Planners</a><a href="vendor-register.html">For Vendors</a><a href="discover.html">For Guests</a><a href="mobile.html">Mobile App</a></div>
      <div><h4>Support</h4><a href="help.html">Help Center</a><a href="help.html#vendors">Vendor Guide</a><a href="help.html#contact">Contact</a><a href="help.html#privacy">Privacy</a></div>
    </div>
    <div class="de-footer-bar"><span>© ${new Date().getFullYear()} ${CONFIG.BRAND}. Plan. Connect. Celebrate.</span><span>${db.mode === "demo" ? "Demo mode · data saved in this browser · <a href='#' data-reset>reset demo data</a>" : ""}</span></div>`;
  document.body.appendChild(f);
  const r = f.querySelector("[data-reset]");
  if (r) r.onclick = (e) => { e.preventDefault(); db.reset(); location.reload(); };
}

// App shell for signed-in dashboards. items: [[hash, label, icon]]
export async function renderAppShell({ items, title, role, user }) {
  document.body.classList.add("de-app");
  const shell = document.createElement("div");
  shell.className = "de-shell";
  shell.innerHTML = `
    <aside class="de-side">
      ${logo(true)}
      <div class="de-side-user">${avatar(user.full_name)}<div><b>${esc(user.full_name)}</b><small>${esc(role)}</small></div></div>
      <nav>${items.map(([h, l, i]) => `<a href="#${h}" data-tab="${h}">${icon(i)}<span>${l}</span></a>`).join("")}</nav>
      <div class="de-side-foot">
        <a href="index.html">${icon("home")}<span>Back to site</span></a>
        <a href="#" data-signout>${icon("log-out")}<span>Sign out</span></a>
      </div>
    </aside>
    <main class="de-main"><div class="de-topbar"><button class="de-burger dark" aria-label="Menu">${icon("menu", 22)}</button><h1 id="de-title">${esc(title)}</h1><div id="de-top-actions"></div><a class="de-bell" href="#notifications" title="Notifications">${icon("bell")}<span id="de-bell-n"></span></a></div><div id="de-view"></div></main>`;
  document.body.prepend(shell);
  shell.querySelector("[data-signout]").onclick = async (e) => { e.preventDefault(); await db.signOut(); location.href = "index.html"; };
  shell.querySelector(".de-burger").onclick = () => shell.classList.toggle("side-open");
  const unread = (await db.list("notifications", { eq: { user_id: user.id, read: false } })).length;
  if (unread) shell.querySelector("#de-bell-n").textContent = unread;
  icons();
  return shell;
}

export function avatar(name = "", size = 38) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
  return `<span class="de-avatar" style="width:${size}px;height:${size}px;font-size:${size * 0.36}px">${esc(ini || "?")}</span>`;
}

export function router(views, fallback) {
  const run = async () => {
    const key = (location.hash || "#" + fallback).slice(1).split("/")[0];
    const fn = views[key] || views[fallback];
    $$(".de-side nav a").forEach((a) => a.classList.toggle("on", a.dataset.tab === key));
    document.querySelector(".de-shell")?.classList.remove("side-open");
    const view = $("#de-view"); view.innerHTML = `<div class="de-loading">Loading…</div>`;
    $("#de-top-actions").innerHTML = "";
    try { await fn(view, location.hash.slice(1).split("/").slice(1)); } catch (e) { console.error(e); view.innerHTML = `<div class="de-card">Something went wrong: ${esc(e.message)}</div>`; }
    icons();
  };
  addEventListener("hashchange", run); run();
}

export async function requireUser(roles) {
  const u = await db.currentUser();
  if (!u) { location.href = `login.html?next=${encodeURIComponent(location.pathname.split("/").pop() + location.search + location.hash)}`; return null; }
  if (roles && !roles.includes(u.role)) { location.href = dashboardFor(u); return null; }
  return u;
}

export function statusPill(s) {
  const map = { requested: "amber", accepted: "blue", deposit_paid: "green", completed: "green", declined: "red", cancelled: "gray", disputed: "red",
    pending: "amber", approved: "green", rejected: "red", suspended: "red", attending: "green", declined_rsvp: "red", paid: "green", valid: "blue", checked_in: "green",
    held: "amber", released: "green", refunded: "gray", none: "gray", success: "green", trialing: "blue", active: "green", planning: "blue", live: "green", draft: "gray", published: "green", sent: "blue", not_sent: "gray" };
  return `<span class="de-pill ${map[s] || "gray"}">${esc(String(s).replace(/_/g, " "))}</span>`;
}

export function empty(msg, cta = "") { return `<div class="de-empty">${icon("inbox", 28)}<p>${msg}</p>${cta}</div>`; }
