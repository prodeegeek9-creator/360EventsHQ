// Shared two-column layout for login / signup / forgot password.
import { logo } from "../ui.js";
export function authLayout(inner, side = {}) {
  document.body.innerHTML = `
  <div class="de-auth">
    <div class="de-auth-art">
      ${logo(true)}
      <div>
        <h2 style="font-size:36px;line-height:1.15;margin-bottom:14px">${side.title || "Plan. Manage. Wow."}</h2>
        <p style="color:#cbd5e1;max-width:420px;font-size:16px;line-height:1.6">${side.text || "Leads, clients, budgets, vendors, guests and event day — one workspace built for African event planners."}</p>
      </div>
      <div style="display:flex;gap:26px;color:#94a3b8;font-size:13px"><span>✓ Flutterwave payments</span><span>✓ WhatsApp automations</span><span>✓ QR check-in</span></div>
    </div>
    <div class="de-auth-form"><div>${inner}</div></div>
  </div>`;
}
