import worker from "../src/index.js";
const db = { bookings:[{id:"b1",status:"accepted",deposit_amount:50000,amount:200000,vendor_id:"v1",event_id:"e1",workspace_id:"w1",event_date:"2026-01-01",requester_id:"u1",escrow_status:"none"}],
  event_vendors:[{id:"ev1",booking_id:"b1",amount_paid:0}], budget_items:[], vendor_availability:[], vendors:[{id:"v1",owner_id:"u9"}], payments:[], notifications:[], automation_log:[],
  workspaces:[{id:"w1",owner_id:"u1",plan:"pro"}], workspace_members:[], profiles:[{id:"u1",role:"planner"}] };
globalThis.fetch = async (url, init={}) => {
  url = String(url); const m = init.method||"GET";
  const J = (b,s=200)=>new Response(JSON.stringify(b),{status:s});
  if (url.includes("flutterwave.com/v3/transactions/")) return J({status:"success",data:{id:9,status:"successful",tx_ref:"DEP-1",amount:50000,currency:"NGN",customer:{email:"a@b.c"},meta:{kind:"booking_deposit",booking_id:"b1"}}});
  if (url.includes("/auth/v1/user")) return J({id:"u1"});
  if (url.includes("generativelanguage")) return J({candidates:[{content:{parts:[{text:"Hello plan"}]}}]});
  const u = new URL(url); const table = u.pathname.split("/rest/v1/")[1];
  const f = [...u.searchParams].filter(([k])=>k!=="limit").map(([k,v])=>[k,v.replace(/^eq\./,"")]);
  const rows = (db[table]||[]).filter(r=>f.every(([k,v])=>String(r[k])===v));
  if (m==="GET") return J(rows);
  if (m==="POST") { const row={id:"x"+Math.random(),...JSON.parse(init.body)}; if(table==="payments"&&db.payments.some(p=>p.ref===row.ref)) return J({code:"23505"},409); (db[table]??=[]).push(row); return J([row]); }
  if (m==="PATCH") { const p=JSON.parse(init.body); rows.forEach(r=>Object.assign(r,p)); return J(rows); }
};
const env = { SUPABASE_URL:"https://sb", SUPABASE_SERVICE_ROLE_KEY:"k", FLW_SECRET_KEY:"s", FLW_WEBHOOK_HASH:"h", GEMINI_API_KEY:"g" };
const ctx = { waitUntil:(p)=>p };
const call = (path, body, headers={}) => worker.fetch(new Request("https://w"+path,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)}), env, ctx).then(async r=>[r.status, await r.json()]);
console.log(await call("/payments/verify",{gateway:"flutterwave",transaction_id:9,tx_ref:"DEP-1",kind:"booking_deposit",booking_id:"b1"}));
console.log(db.bookings[0].status, db.bookings[0].escrow_status, db.event_vendors[0], db.vendor_availability.length, db.payments.length);
console.log(await call("/webhooks/flutterwave",{event:"charge.completed",data:{id:9,status:"successful"}},{"verif-hash":"h"}));
console.log(await call("/webhooks/flutterwave",{event:"charge.completed",data:{id:9,status:"successful"}},{"verif-hash":"bad"}));
console.log(await call("/escrow/release",{booking_id:"b1"},{Authorization:"Bearer t"}));
console.log(await call("/ai",{action:"timeline",context:{event:{workspace_id:"w1"}}},{Authorization:"Bearer t"}));
console.log(await call("/ai",{action:"timeline",context:{event:{workspace_id:"w1"}}}));
