// Post-event feedback (brief F13 / WF-09). URL: feedback.html?e=<event id>[&r=client]
import { db } from "../db.js";
import { $, $$, esc, params, fmtDate, toast, logo, empty, formData } from "../ui.js";
import * as api from "../api.js";

const q = params();
const ev = q.e ? await db.get("events", q.e) : null;
document.body.style.background = "var(--bg-soft)";
if (!ev) document.body.innerHTML = `<div class="de-wrap">${empty("Feedback link not found.")}</div>`;
else {
  const ws = await db.get("workspaces", ev.workspace_id);
  const client = q.r === "client";
  document.body.innerHTML = `<div class="de-wrap" style="max-width:560px"><div class="center mb24">${logo()}<h1 class="de-h2 mt16">How was ${esc(ev.title)}?</h1><p class="muted">${fmtDate(ev.date)} · ${esc(ev.venue)}</p></div>
    <form class="de-card de-form" id="f" style="padding:28px"><input type="hidden" name="respondent_type" value="${client ? "client" : "guest"}">
      <div class="center"><div id="stars" style="font-size:40px;cursor:pointer;user-select:none">${[1, 2, 3, 4, 5].map((n) => `<span data-n="${n}">★</span>`).join("")}</div><input type="hidden" name="rating" value="5"></div>
      <label class="de-field"><span>Your name (optional)</span><input name="name"></label>
      <label class="de-field"><span>What stood out? What could be better?</span><textarea name="comment"></textarea></label>
      ${client ? `<label class="de-check small"><input type="checkbox" name="testimonial" checked> ${esc(ws.name)} may show this on their public profile</label>` : ""}
      <button class="de-btn primary lg block">Send feedback</button></form></div>`;
  const paint = (n) => $$("#stars span").forEach((s) => (s.style.color = +s.dataset.n <= n ? "#f59e0b" : "#cbd5e1"));
  $$("#stars span").forEach((s) => (s.onclick = () => { $("[name=rating]").value = s.dataset.n; paint(+s.dataset.n); })); paint(5);
  $("#f").onsubmit = async (e) => { e.preventDefault(); await api.submitFeedback(ev, formData(e.target)); $("#f").outerHTML = `<div class="de-card center" style="padding:40px"><div style="font-size:44px">💛</div><h2 class="de-h3">Thank you!</h2><p class="muted">Your feedback helps ${esc(ws.name)} make every event better.</p></div>`; };
}
