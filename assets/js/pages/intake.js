// Client intake form (brief F02). URL: intake.html?f=<form id>. Submission → intake_responses + lead (F02).
import { db } from "../db.js";
import { $, esc, params, toast, logo, empty, formData } from "../ui.js";
import * as api from "../api.js";

const form = params().f ? await db.get("intake_forms", params().f) : null;
const ws = form ? await db.get("workspaces", form.workspace_id) : null;
document.body.style.background = "var(--bg-soft)";
if (!form) document.body.innerHTML = `<div class="de-wrap">${empty("This form link is no longer active.")}</div>`;
else {
  document.title = `${form.title} – ${ws.name}`;
  const fld = (x) => {
    const req = x.required ? "required" : "";
    const input = x.type === "select" ? `<select name="${x.key}" ${req}><option value="">Choose…</option>${(x.options || []).map((o) => `<option>${esc(o)}</option>`).join("")}</select>`
      : x.type === "textarea" ? `<textarea name="${x.key}" ${req}></textarea>` : `<input name="${x.key}" type="${x.type || "text"}" ${req}>`;
    return `<label class="de-field"><span>${esc(x.label)}${x.required ? " *" : ""}</span>${input}</label>`;
  };
  document.body.innerHTML = `<div class="de-wrap" style="max-width:640px"><div class="center mb24"><div class="de-avatar" style="width:64px;height:64px;font-size:22px">${esc(ws.name.split(" ").map((s) => s[0]).slice(0, 2).join(""))}</div><h1 class="de-h2 mt16">${esc(ws.name)}</h1><p class="muted">${esc(form.title)} · takes 2 minutes</p></div>
    <form class="de-card de-form" id="f" style="padding:28px">${form.fields.map(fld).join("")}<button class="de-btn primary lg block">Submit</button></form><p class="center xs mut mt24">Powered by ${logo()}</p></div>`;
  $("#f").onsubmit = async (e) => { e.preventDefault(); try { await api.submitIntake(form, formData(e.target)); $("#f").outerHTML = `<div class="de-card center" style="padding:40px"><div style="font-size:44px">🎉</div><h2 class="de-h3">Thank you!</h2><p class="muted">${esc(ws.name)} has your details and will reach out on WhatsApp shortly.</p></div>`; } catch (err) { toast(err.message, "err"); } };
}
