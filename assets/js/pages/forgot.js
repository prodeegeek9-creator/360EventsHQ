import { db } from "../db.js";
import { $, toast } from "../ui.js";
import { authLayout } from "./_auth-layout.js";
authLayout(`
  <h1 class="de-h2">Reset your password</h1>
  <p class="muted mt8 mb24">We'll email you a secure link to set a new password.</p>
  <form class="de-form" id="f"><label class="de-field"><span>Email</span><input name="email" type="email" required></label><button class="de-btn primary lg block">Send reset link</button></form>
  <p class="muted center mt24"><a class="de-link" href="login.html">Back to log in</a></p>`);
$("#f").onsubmit = async (e) => {
  e.preventDefault();
  const email = e.target.email.value;
  try {
    if (db.mode === "supabase") { const { error } = await db.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/login.html" }); if (error) throw error; }
    e.target.outerHTML = `<div class="de-card flat"><b>Check your inbox</b><p class="muted mt8">If an account exists for ${email}, a reset link is on its way.${db.mode === "demo" ? " (Demo mode: no email is sent.)" : ""}</p></div>`;
  } catch (err) { toast(err.message, "err"); }
};
