// Signup + workspace creation wizard (brief F01) + team-invite acceptance.
import { db } from "../db.js";
import { $, toast, params, dashboardFor, slugify, icons, esc } from "../ui.js";
import { signUp, createWorkspace, acceptInvite } from "../api.js";
import { CONFIG } from "../config.js";
import { authLayout } from "./_auth-layout.js";

const q = params();
const invite = q.invite ? await db.findOne("workspace_members", { eq: { invite_token: q.invite } }).catch(() => null) : null; // anonymous lookup is demo-only; Supabase accepts by token after sign-up
const inviteWs = invite ? await db.get("workspaces", invite.workspace_id).catch(() => null) : null;

function step1() {
  authLayout(`
    <h1 class="de-h2">${inviteWs ? `Join ${esc(inviteWs.name)}` : "Create your account"}</h1>
    <p class="muted mt8 mb24">${inviteWs ? `You've been invited as <b>${esc(invite.role.replace("_", " "))}</b>.` : `Free forever for 1 event. Pro free for ${CONFIG.TRIAL_DAYS} days.`}</p>
    <form class="de-form" id="f">
      ${inviteWs ? `<input type="hidden" name="role" value="planner">` : `<div class="de-role">
        <label><input type="radio" name="role" value="planner" ${q.role !== "guest" ? "checked" : ""}><i data-lucide="briefcase"></i><br>Event planner</label>
        <label onclick="location.href='vendor-register.html'"><input type="radio" name="role" value="vendor"><i data-lucide="store"></i><br>Vendor</label>
        <label><input type="radio" name="role" value="guest" ${q.role === "guest" ? "checked" : ""}><i data-lucide="party-popper"></i><br>Guest / host</label></div>`}
      <label class="de-field"><span>Full name</span><input name="full_name" required value="${esc(invite?.full_name || "")}"></label>
      <label class="de-field"><span>Email</span><input name="email" type="email" required value="${esc(invite?.email || "")}"></label>
      <label class="de-field"><span>WhatsApp number</span><input name="phone" type="tel" placeholder="+234…" value="${esc(invite?.phone || "")}"><small>Used for reminders and event-day alerts.</small></label>
      <label class="de-field"><span>Password</span><input name="password" type="password" minlength="8" required></label>
      <label class="de-check small"><input type="checkbox" required> I agree to the <a class="de-link" href="help.html#terms">Terms</a> and <a class="de-link" href="help.html#privacy">Privacy Policy</a></label>
      <button class="de-btn primary lg block">Continue</button>
    </form>
    <p class="muted center mt24">Already have an account? <a class="de-link" href="login.html">Log in</a></p>`);
  icons();
  $("#f").onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const user = await signUp(f);
      if (q.invite) { await acceptInvite(user, q.invite); location.href = "dashboard.html"; return; }
      if (f.role === "planner") return step2(user);
      location.href = q.next || dashboardFor(user);
    } catch (err) { toast(err.message, "err"); }
  };
}

function step2(user) {
  authLayout(`
    <div class="de-steps"><div class="done"><i></i><span>Account</span></div><div class="on"><i></i><span>Workspace</span></div><div><i></i><span>First event</span></div></div>
    <h1 class="de-h2">Set up your workspace</h1>
    <p class="muted mt8 mb24">This is your business on Downtown Events. Your team, clients and events live here.</p>
    <form class="de-form" id="f">
      <label class="de-field"><span>Business name</span><input name="name" required placeholder="e.g. Elegant Moments"></label>
      <label class="de-field"><span>Public profile link</span><div class="de-row" style="gap:0"><span class="muted small" style="padding:0 8px 0 0">${CONFIG.ROOT_DOMAIN}/p/</span><input name="slug" required style="flex:1"></div></label>
      <label class="de-field"><span>City</span><input name="city" placeholder="Lagos"></label>
      <label class="de-field"><span>Logo (optional)</span><input name="logo" type="file" accept="image/*"></label>
      <button class="de-btn primary lg block">Create workspace</button>
    </form>`, { title: "Your business, organised.", text: "Invite your team with roles like Coordinator, Finance and Check-In Staff once you're in." });
  const f = $("#f");
  f.name.oninput = () => { f.slug.value = slugify(f.name.value); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const logo_url = f.logo.files[0] ? await db.uploadFile(f.logo.files[0]) : "";
      await createWorkspace(user, { name: f.name.value, slug: f.slug.value, city: f.city.value, logo_url, phone: user.phone });
      location.href = "dashboard.html#events/new";
    } catch (err) { toast(err.message, "err"); }
  };
}

const existing = await db.currentUser();
if (existing && existing.role === "planner" && !existing.workspace_id && !invite) step2(existing); else step1();
