import { db } from "../db.js";
import { $, toast, params, dashboardFor, icons } from "../ui.js";
import { authLayout } from "./_auth-layout.js";

const next = params().next;
authLayout(`
  <h1 class="de-h2">Welcome back</h1>
  <p class="muted mt8 mb24">Log in to your Downtown Events account.</p>
  <form class="de-form" id="f">
    <label class="de-field"><span>Email</span><input name="email" type="email" required autocomplete="email"></label>
    <label class="de-field"><span>Password</span><input name="password" type="password" required autocomplete="current-password"></label>
    <div class="de-row between"><label class="de-check"><input type="checkbox" checked> Keep me signed in</label><a class="de-link small" href="forgot.html">Forgot password?</a></div>
    <button class="de-btn primary lg block">Log in</button>
  </form>
  <p class="muted center mt24">New here? <a class="de-link" href="signup.html">Create an account</a> · <a class="de-link" href="vendor-register.html">Join as a vendor</a></p>
  ${db.mode === "demo" ? `<div class="de-card flat mt24"><b class="small">Demo accounts</b> <span class="muted xs">(password <code>demo1234</code>)</span>
     <div class="de-chips mt8">${[["chioma@demo.com", "Planner (owner)"], ["ife@demo.com", "Finance"], ["elite@demo.com", "Vendor"], ["ngozi@demo.com", "Guest"], ["admin@demo.com", "Admin"]]
       .map(([e, l]) => `<button class="de-chip" data-demo="${e}">${l}</button>`).join("")}</div></div>` : ""}
`);
icons();
const f = $("#f");
document.querySelectorAll("[data-demo]").forEach((b) => (b.onclick = () => { f.email.value = b.dataset.demo; f.password.value = "demo1234"; f.requestSubmit(); }));
f.onsubmit = async (e) => {
  e.preventDefault();
  try {
    const u = await db.signIn({ email: f.email.value, password: f.password.value });
    location.href = next || dashboardFor(u);
  } catch (err) { toast(err.message, "err"); }
};
