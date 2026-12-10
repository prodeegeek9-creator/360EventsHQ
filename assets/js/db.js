// Data layer with two interchangeable backends.
//   LocalDB    — localStorage, seeded with demo data (default, works on any static host)
//   SupabaseDB — the real backend; same method signatures, tables from supabase/migrations
//
// Query shape:  db.list("vendors", { eq: { city: "Lagos" }, in: { status: ["approved"] },
//                                     order: ["rating", "desc"], limit: 20 })
import { CONFIG, isDemo } from "./config.js";
import { buildSeed } from "./seed.js";

const KEY = "de_db_v1";
const SESSION_KEY = "de_session_v1";

export const uid = (p = "") =>
  p + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function matches(row, q = {}) {
  for (const [k, v] of Object.entries(q.eq || {})) if (row[k] !== v) return false;
  for (const [k, v] of Object.entries(q.in || {})) if (!v.includes(row[k])) return false;
  for (const [k, v] of Object.entries(q.gte || {})) if (!(row[k] >= v)) return false;
  for (const [k, v] of Object.entries(q.lte || {})) if (!(row[k] <= v)) return false;
  if (q.search) {
    const { fields, term } = q.search;
    const t = String(term || "").toLowerCase().trim();
    if (t && !fields.some((f) => String(row[f] ?? "").toLowerCase().includes(t))) return false;
  }
  return true;
}

class LocalDB {
  constructor() {
    this.mode = "demo";
    this._load();
  }
  _load() {
    try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch { this.data = null; }
    if (!this.data || this.data.__v !== buildSeed.VERSION) { this.data = buildSeed(); this._save(); }
  }
  _save() { localStorage.setItem(KEY, JSON.stringify(this.data)); }
  reset() { localStorage.removeItem(KEY); localStorage.removeItem(SESSION_KEY); this._load(); }
  _t(table) { return (this.data[table] ||= []); }

  async list(table, q = {}) {
    let rows = this._t(table).filter((r) => matches(r, q));
    if (q.order) {
      const [f, dir] = q.order;
      rows = rows.slice().sort((a, b) => (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * (dir === "desc" ? -1 : 1));
    }
    if (q.limit) rows = rows.slice(0, q.limit);
    return structuredClone(rows);
  }
  async get(table, id) { const r = this._t(table).find((x) => x.id === id); return r ? structuredClone(r) : null; }
  async findOne(table, q) { return (await this.list(table, { ...q, limit: 1 }))[0] || null; }
  async insert(table, row) {
    const r = { id: row.id || uid(), created_at: new Date().toISOString(), ...row };
    this._t(table).push(r); this._save(); return structuredClone(r);
  }
  async update(table, id, patch) {
    const r = this._t(table).find((x) => x.id === id);
    if (!r) throw new Error(`${table} ${id} not found`);
    Object.assign(r, patch, { updated_at: new Date().toISOString() }); this._save(); return structuredClone(r);
  }
  async remove(table, id) { this.data[table] = this._t(table).filter((x) => x.id !== id); this._save(); }

  // --- auth (demo: plain local accounts, NOT secure; production uses Supabase Auth) ---
  async signUp({ email, password, full_name, role, phone }) {
    email = email.trim().toLowerCase();
    if (this._t("profiles").some((p) => p.email === email)) throw new Error("An account with this email already exists.");
    const p = await this.insert("profiles", { email, full_name, role, phone: phone || "", _pw: password });
    this._setSession(p); return p;
  }
  async signIn({ email, password }) {
    email = email.trim().toLowerCase();
    const p = this._t("profiles").find((x) => x.email === email);
    if (!p || p._pw !== password) throw new Error("Email or password is incorrect.");
    this._setSession(p); return structuredClone(p);
  }
  async signOut() { localStorage.removeItem(SESSION_KEY); }
  _setSession(p) { localStorage.setItem(SESSION_KEY, JSON.stringify({ id: p.id })); }
  async currentUser() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY));
      return s ? await this.get("profiles", s.id) : null;
    } catch { return null; }
  }
  async uploadFile(file) {
    // Demo: keep small images as data URLs so they survive reloads.
    return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  }
  async invoke(fn, body) { return { demo: true, fn, body }; }
  async fileUrl(ref) { return ref; }
  async rpc(fn) { throw new Error(`rpc ${fn} is only used in Supabase mode`); }
}

class SupabaseDB {
  constructor() {
    this.mode = "supabase";
    if (!window.supabase) throw new Error("assets/vendor/supabase.js must be loaded before db.js in Supabase mode");
    this.sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  }
  _q(table, q = {}) {
    let r = this.sb.from(table).select("*");
    for (const [k, v] of Object.entries(q.eq || {})) r = r.eq(k, v);
    for (const [k, v] of Object.entries(q.in || {})) r = r.in(k, v);
    for (const [k, v] of Object.entries(q.gte || {})) r = r.gte(k, v);
    for (const [k, v] of Object.entries(q.lte || {})) r = r.lte(k, v);
    if (q.search && q.search.term) r = r.or(q.search.fields.map((f) => `${f}.ilike.%${q.search.term}%`).join(","));
    if (q.order) r = r.order(q.order[0], { ascending: q.order[1] !== "desc" });
    if (q.limit) r = r.limit(q.limit);
    return r;
  }
  async list(table, q) { const { data, error } = await this._q(table, q); if (error) throw error; return data; }
  async get(table, id) { const { data, error } = await this.sb.from(table).select("*").eq("id", id).maybeSingle(); if (error) throw error; return data; }
  async findOne(table, q) { return (await this.list(table, { ...q, limit: 1 }))[0] || null; }
  async insert(table, row) { const { data, error } = await this.sb.from(table).insert(row).select().single(); if (error) throw error; return data; }
  async update(table, id, patch) { const { data, error } = await this.sb.from(table).update(patch).eq("id", id).select().single(); if (error) throw error; return data; }
  async remove(table, id) { const { error } = await this.sb.from(table).delete().eq("id", id); if (error) throw error; }
  reset() {}
  async signUp({ email, password, full_name, role, phone }) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { full_name, role, phone } } });
    if (error) throw error;
    return { id: data.user.id, email, full_name, role, phone };
  }
  async signIn({ email, password }) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error; return this.currentUser();
  }
  async signOut() { await this.sb.auth.signOut(); }
  async currentUser() {
    const { data } = await this.sb.auth.getUser();
    if (!data.user) return null;
    return (await this.get("profiles", data.user.id)) || { id: data.user.id, email: data.user.email, ...data.user.user_metadata };
  }
  async uploadFile(file, bucket = "media") {
    const { data: { user } } = await this.sb.auth.getUser();
    const name = `${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
    const path = bucket === "kyc" ? `${user.id}/${name}` : name; // private bucket: files live under the uploader's folder
    const { error } = await this.sb.storage.from(bucket).upload(path, file);
    if (error) throw error;
    return bucket === "kyc" ? `kyc:${path}` : this.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }
  /** Turns a stored reference into a URL; private "kyc:" files get a 1-hour signed URL (owner/admin only). */
  async fileUrl(ref) {
    if (!ref || !ref.startsWith("kyc:")) return ref;
    const { data, error } = await this.sb.storage.from("kyc").createSignedUrl(ref.slice(4), 3600);
    if (error) throw error; return data.signedUrl;
  }
  async rpc(fn, args) { const { data, error } = await this.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
  async invoke(fn, body) { const { data, error } = await this.sb.functions.invoke(fn, { body }); if (error) throw error; return data; }
}

export const db = isDemo() ? new LocalDB() : new SupabaseDB();
