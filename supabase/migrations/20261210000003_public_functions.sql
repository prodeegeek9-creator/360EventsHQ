-- Public (anonymous) entry points. Each is SECURITY DEFINER, validates its own input, and returns only the
-- fields the page needs. The browser calls them through supabase.rpc() (see api.js → pub.*).
-- Matching demo-mode implementations live in assets/js/api.js so both backends behave the same.

-- columns of an event that are safe to show publicly (no budget, client or internal notes)
create or replace function public_event_json(e events) returns jsonb language sql stable as $$
  select jsonb_build_object('id', e.id, 'workspace_id', e.workspace_id, 'owner_id', e.owner_id, 'title', e.title, 'type', e.type, 'date', e.date, 'start_time', e.start_time,
    'venue', e.venue, 'city', e.city, 'guest_count', e.guest_count, 'slug', e.slug, 'cover_url', e.cover_url, 'ticketing_enabled', e.ticketing_enabled, 'hosts', e.hosts,
    'status', e.status, 'media_url', e.media_url) $$;

-- ---------------------------------------------------------------- reads
create or replace function public_site(p_sub text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s event_sites; e events;
begin
  select * into s from event_sites where subdomain = lower(p_sub);
  if s.id is null or (not s.published and not is_member(s.workspace_id)) then return null; end if;
  select * into e from events where id = s.event_id;
  return jsonb_build_object('site', to_jsonb(s), 'event', public_event_json(e),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.price) from ticket_types t where t.event_id = e.id), '[]'));
end $$;

create or replace function public_ticket_event(p_slug text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where slug = p_slug;
  if e.id is null then return null; end if;
  return jsonb_build_object('event', public_event_json(e), 'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.price) from ticket_types t where t.event_id = e.id), '[]'),
    'site', (select jsonb_build_object('subdomain', subdomain, 'published', published) from event_sites where event_id = e.id));
end $$;

create or replace function public_ticketed_events() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public_event_json(e) order by e.date), '[]') from events e where e.ticketing_enabled and e.status not in ('completed','cancelled','archived') $$;

create or replace function public_discover() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'events', coalesce((select jsonb_agg(public_event_json(e) || jsonb_build_object('subdomain', s.subdomain) order by e.date) from events e join event_sites s on s.event_id = e.id
                        where s.published and e.status not in ('completed','cancelled','archived') and (e.ticketing_enabled or e.type in ('conference','concert','corporate','party'))), '[]'),
    'planners', coalesce((select jsonb_agg(jsonb_build_object('name', w.name, 'slug', w.slug, 'city', w.city, 'rating', w.rating, 'events_count', w.events_count, 'bio', w.bio, 'cover_url', w.cover_url)) from workspaces w where w.public), '[]')) $$;

create or replace function public_pass(p_code text default null, p_guest text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t tickets; g guests; e events;
begin
  if p_code is not null then
    select * into t from tickets where code = upper(p_code); if t.id is null then return null; end if;
    select * into e from events where id = t.event_id;
    return jsonb_build_object('code', t.code, 'name', t.holder_name, 'label', t.seat, 'status', t.status, 'event', public_event_json(e));
  end if;
  select * into g from guests where id = p_guest; if g.id is null then return null; end if;
  select * into e from events where id = g.event_id;
  return jsonb_build_object('code', 'G-' || g.id, 'name', g.full_name || case when g.plus_ones > 0 then ' +' || g.plus_ones else '' end,
    'label', concat_ws(' · ', nullif(g.tier,''), case when g.table_number <> '' then 'Table ' || g.table_number end), 'status', case when g.checked_in then 'checked_in' else g.rsvp_status end,
    'event', public_event_json(e));
end $$;

create or replace function public_profile(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('workspace', jsonb_build_object('id', w.id, 'name', w.name, 'slug', w.slug, 'city', w.city, 'bio', w.bio, 'cover_url', w.cover_url, 'logo_url', w.logo_url, 'rating', w.rating,
      'events_count', w.events_count, 'years_experience', w.years_experience, 'specialties', w.specialties, 'packages', w.packages, 'phone', w.phone, 'instagram', w.instagram),
    'testimonials', coalesce((select jsonb_agg(jsonb_build_object('rating', f.rating, 'comment', f.comment, 'respondent_name', f.respondent_name)) from feedback f where f.workspace_id = w.id and f.testimonial), '[]'))
  from workspaces w where w.slug = p_slug and w.public $$;

create or replace function public_intake_form(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('form', to_jsonb(f), 'workspace', jsonb_build_object('name', w.name, 'logo_url', w.logo_url))
  from intake_forms f join workspaces w on w.id = f.workspace_id where f.id = p_id $$;

create or replace function public_feedback_event(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('event', public_event_json(e), 'workspace', jsonb_build_object('name', w.name)) from events e join workspaces w on w.id = e.workspace_id where e.id = p_id $$;

create or replace function public_proposal(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('proposal', to_jsonb(p) - 'lead_id' - 'client_id', 'workspace', jsonb_build_object('name', w.name, 'phone', w.phone, 'email', w.email))
  from proposals p join workspaces w on w.id = p.workspace_id where p.token = p_token $$;

create or replace function invoice_balance(p_invoice text) returns numeric language sql stable security definer set search_path = public as $$
  select case when count(m.id) = 0 then (case when i.status = 'paid' then 0 else i.amount end)
    else coalesce(sum(m.amount) filter (where m.status <> 'paid'), 0) + greatest(0, i.amount - coalesce(sum(m.amount), 0)) end
  from invoices i left join payment_schedule m on m.invoice_id = i.id where i.id = p_invoice group by i.id, i.amount, i.status $$;

create or replace function public_payment(p_kind text, p_id text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i invoices; m payment_schedule; c clients;
begin
  if p_kind = 'milestone' then select * into m from payment_schedule where id = p_id; select * into i from invoices where id = m.invoice_id;
  else select * into i from invoices where id = p_id; end if;
  if i.id is null then return null; end if;
  select * into c from clients where id = i.client_id;
  return jsonb_build_object('invoice', jsonb_build_object('id', i.id, 'number', i.number, 'amount', i.amount, 'status', i.status, 'workspace_id', i.workspace_id),
    'milestone', case when m.id is null then null else to_jsonb(m) end,
    'schedule', coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date) from payment_schedule x where x.invoice_id = i.id), '[]'),
    'balance', invoice_balance(i.id), 'workspace', (select jsonb_build_object('name', name) from workspaces where id = i.workspace_id),
    'event', (select jsonb_build_object('title', title) from events where id = i.event_id),
    'client', case when c.id is null then null else jsonb_build_object('email', c.email, 'portal_token', c.portal_token) end);
end $$;

create or replace function public_portal(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c clients;
begin
  select * into c from clients where portal_token = p_token; if c.id is null then return null; end if;
  return jsonb_build_object('client', jsonb_build_object('id', c.id, 'full_name', c.full_name, 'email', c.email),
    'workspace', (select jsonb_build_object('name', name, 'phone', phone, 'owner_id', owner_id) from workspaces where id = c.workspace_id),
    'events', coalesce((select jsonb_agg(public_event_json(e) || jsonb_build_object(
        'tasks_total', (select count(*) from tasks t where t.event_id = e.id), 'tasks_done', (select count(*) from tasks t where t.event_id = e.id and t.status = 'done'),
        'confirmed', (select count(*) from guests g where g.event_id = e.id and g.rsvp_status = 'attending'),
        'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'amount', i.amount, 'status', i.status)) from invoices i where i.event_id = e.id), '[]'),
        'milestones', coalesce((select jsonb_agg(to_jsonb(m) order by m.due_date) from payment_schedule m where m.event_id = e.id), '[]'),
        'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'title', d.title, 'file_url', d.file_url, 'acknowledged_at', d.acknowledged_at)) from documents d where d.event_id = e.id and d.type in ('contract','brief','report','other')), '[]'),
        'site', (select jsonb_build_object('subdomain', s.subdomain, 'published', s.published) from event_sites s where s.event_id = e.id)) order by e.date)
      from events e where e.client_id = c.id), '[]'));
end $$;

create or replace function order_tickets(p_order text, p_email text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'seat', t.seat, 'holder_name', t.holder_name)), '[]')
  from tickets t join orders o on o.id = t.order_id where o.id = p_order and lower(o.buyer_email) = lower(p_email) $$;

-- ---------------------------------------------------------------- writes
create or replace function notify_owner(p_ws text, p_title text, p_body text, p_link text) returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, type, title, body, link) select owner_id, 'public', p_title, p_body, p_link from workspaces where id = p_ws and owner_id is not null $$;

create or replace function submit_rsvp(p_event text, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare e events; g guests; attending boolean := (p->>'attending') = 'yes'; em text := lower(trim(coalesce(p->>'email',''))); confirmed int; pos int;
begin
  select * into e from events where id = p_event;
  if e.id is null or not exists (select 1 from event_sites where event_id = e.id and published) then raise exception 'RSVP is closed'; end if;
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'Name is required'; end if;
  select * into g from guests where event_id = e.id and ((em <> '' and lower(email) = em) or (coalesce(p->>'phone','') <> '' and phone = p->>'phone') or lower(full_name) = lower(trim(p->>'name'))) limit 1;
  select count(*) into confirmed from guests where event_id = e.id and rsvp_status = 'attending';
  if attending and e.guest_count > 0 and confirmed >= e.guest_count and not (g.id is not null and g.rsvp_status = 'attending') then
    select coalesce(max(position),0) + 1 into pos from waitlist where event_id = e.id;
    insert into waitlist (event_id, workspace_id, full_name, email, phone, position) values (e.id, e.workspace_id, trim(p->>'name'), em, coalesce(p->>'phone',''), pos);
    return jsonb_build_object('waitlisted', true, 'position', pos);
  end if;
  if g.id is null then
    insert into guests (event_id, workspace_id, full_name, email, phone, "group", invite_status, rsvp_status, plus_ones, meal_pref, responded_at)
    values (e.id, e.workspace_id, trim(p->>'name'), em, coalesce(p->>'phone',''), 'Website RSVP', 'sent', case when attending then 'attending' else 'declined' end,
            greatest(0, coalesce((p->>'party_size')::int, 1) - 1), coalesce(p->>'meal_pref', p->>'dietary', ''), now()) returning * into g;
  else
    update guests set rsvp_status = case when attending then 'attending' else 'declined' end, plus_ones = greatest(0, coalesce((p->>'party_size')::int, 1) - 1),
      meal_pref = coalesce(nullif(p->>'meal_pref',''), meal_pref), phone = coalesce(nullif(p->>'phone',''), phone), responded_at = now() where id = g.id returning * into g;
  end if;
  insert into rsvps (event_id, guest_id, name, email, attending, party_size, message) values (e.id, g.id, g.full_name, em, attending, coalesce((p->>'party_size')::int, 1), coalesce(p->>'message',''));
  perform notify_owner(e.workspace_id, g.full_name || case when attending then ' is coming' else ' can''t make it' end, e.title, 'dashboard.html#event/' || e.id || '/guests');
  return jsonb_build_object('guest', jsonb_build_object('id', g.id, 'full_name', g.full_name, 'phone', g.phone));
end $$;

create or replace function create_lead_public(p_ws text, p jsonb, p_source text) returns text language plpgsql security definer set search_path = public as $$
declare lid text; w workspaces;
begin
  select * into w from workspaces where id = p_ws; if w.id is null then raise exception 'Unknown planner'; end if;
  if coalesce(trim(p->>'full_name'),'') = '' then raise exception 'Name is required'; end if;
  insert into leads (workspace_id, full_name, email, phone, source, event_type, event_date, budget_range, guest_count, location, notes, assigned_to, last_contact_at)
  values (w.id, trim(p->>'full_name'), coalesce(p->>'email',''), coalesce(p->>'phone',''), p_source, coalesce(p->>'event_type',''), coalesce(p->>'event_date',''), coalesce(p->>'budget_range',''),
          nullif(p->>'guest_count','')::int, coalesce(p->>'location',''), concat_ws(E'\n', nullif(p->>'notes',''), nullif(p->>'theme','')), w.owner_id, now()) returning id into lid;
  perform notify_owner(w.id, 'New lead: ' || trim(p->>'full_name'), coalesce(p->>'event_type','Event') || ' · ' || p_source, 'dashboard.html#leads');
  return lid;
end $$;
create or replace function submit_intake(p_form text, p jsonb) returns text language plpgsql security definer set search_path = public as $$
declare f intake_forms;
begin
  select * into f from intake_forms where id = p_form; if f.id is null then raise exception 'Form not found'; end if;
  insert into intake_responses (form_id, workspace_id, answers) values (f.id, f.workspace_id, p);
  return create_lead_public(f.workspace_id, p, 'Intake form');
end $$;
create or replace function profile_inquiry(p_slug text, p jsonb) returns text language sql security definer set search_path = public as $$
  select create_lead_public((select id from workspaces where slug = p_slug and public), p, 'Public profile') $$;

create or replace function submit_feedback(p_event text, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event; if e.id is null then raise exception 'Event not found'; end if;
  insert into feedback (event_id, workspace_id, respondent_type, respondent_name, rating, comment, testimonial)
  values (e.id, e.workspace_id, case when p->>'respondent_type' = 'client' then 'client' else 'guest' end, coalesce(nullif(p->>'name',''), 'Anonymous'),
          least(5, greatest(1, coalesce((p->>'rating')::int, 5))), coalesce(p->>'comment',''), p->>'respondent_type' = 'client' and p->>'testimonial' = 'on');
end $$;

create or replace function acknowledge_document(p_token text, p_doc text) returns void language plpgsql security definer set search_path = public as $$
declare c clients; d documents;
begin
  select * into c from clients where portal_token = p_token; if c.id is null then raise exception 'Invalid link'; end if;
  update documents set acknowledged_at = now(), acknowledged_by = c.full_name where id = p_doc and event_id in (select id from events where client_id = c.id) returning * into d;
  if d.id is not null then perform notify_owner(c.workspace_id, c.full_name || ' acknowledged the contract', d.title, 'dashboard.html#client/' || c.id); end if;
end $$;

create or replace function accept_proposal(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare p proposals; w workspaces; l leads; cid text; eid text; iid text; v_slug text; total numeric; ev_date date;
begin
  select * into p from proposals where token = p_token for update;
  if p.id is null then raise exception 'Proposal not found'; end if;
  if p.status = 'accepted' then return jsonb_build_object('event_id', p.event_id, 'invoice_id', p.invoice_id); end if;
  select * into w from workspaces where id = p.workspace_id;
  cid := p.client_id;
  if cid is null and p.lead_id is not null then
    select * into l from leads where id = p.lead_id;
    insert into clients (workspace_id, lead_id, full_name, email, phone, source, notes) values (w.id, l.id, l.full_name, l.email, l.phone, l.source, l.notes) returning id into cid;
    update leads set stage = 'won', client_id = cid where id = l.id;
  end if;
  ev_date := coalesce(p.event_date, current_date + 90);
  v_slug := regexp_replace(lower(p.title), '[^a-z0-9]+', '', 'g'); if exists (select 1 from events e2 where e2.slug = v_slug) then v_slug := v_slug || substr(md5(random()::text), 1, 4); end if;
  insert into events (workspace_id, client_id, owner_id, lead_id, title, type, date, guest_count, budget, slug) values (w.id, cid, w.owner_id, w.owner_id, p.title, coalesce(nullif(lower(p.event_type),''),'party'), ev_date, p.guest_count, p.total, v_slug) returning id into eid;
  insert into event_sites (event_id, workspace_id, subdomain) values (eid, w.id, v_slug);
  total := p.total;
  insert into invoices (workspace_id, event_id, client_id, number, amount, items, due_date)
  values (w.id, eid, cid, 'INV-' || lpad(((select count(*) from invoices where workspace_id = w.id) + 1)::text, 4, '0'), total,
          (select coalesce(jsonb_agg(jsonb_build_object('desc', x->>'name', 'qty', 1, 'price', (x->>'price')::numeric)), '[]') from jsonb_array_elements(p.packages) x), ev_date - 14) returning id into iid;
  insert into payment_schedule (invoice_id, event_id, workspace_id, label, amount, due_date) values
    (iid, eid, w.id, 'Booking fee', round(total * 0.2), current_date), (iid, eid, w.id, 'First instalment', round(total * 0.4), ev_date - 45), (iid, eid, w.id, 'Balance', total - round(total * 0.2) - round(total * 0.4), ev_date - 14);
  update proposals set status = 'accepted', accepted_at = now(), event_id = eid, invoice_id = iid where id = p.id;
  perform notify_owner(w.id, 'Proposal accepted 🎉', p.title, 'dashboard.html#event/' || eid);
  return jsonb_build_object('event_id', eid, 'invoice_id', iid);
end $$;

-- Tickets: create a pending order with server-side prices. Paid orders are fulfilled by the Worker after
-- payment verification (issue_tickets is service-role only); free orders are fulfilled immediately.
create or replace function issue_tickets(p_order text, p_ref text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o orders; e events; k text; q int; t ticket_types; i int;
begin
  select * into o from orders where id = p_order for update; if o.id is null then raise exception 'Order not found'; end if;
  if o.status = 'paid' then return order_tickets(o.id, o.buyer_email); end if;
  select * into e from events where id = o.event_id;
  for k, q in select key, value::int from jsonb_each_text(o.cart) loop
    select * into t from ticket_types where id = k and event_id = e.id for update;
    if t.id is null or q <= 0 then continue; end if;
    if t.sold + q > t.quantity then raise exception 'Only % % tickets left', t.quantity - t.sold, t.name; end if;
    for i in 1..q loop
      insert into tickets (order_id, event_id, ticket_type_id, holder_name, holder_email, code, seat)
      values (o.id, e.id, t.id, o.buyer_name, lower(o.buyer_email), upper(substr(e.slug,1,3) || '-' || substr(md5(random()::text),1,4) || '-' || substr(md5(random()::text),1,4)), t.name);
    end loop;
    update ticket_types set sold = sold + q where id = t.id;
  end loop;
  update orders set status = 'paid', payment_ref = p_ref where id = o.id;
  perform notify_owner(e.workspace_id, 'Tickets sold', e.title, 'dashboard.html#event/' || e.id || '/tickets');
  return order_tickets(o.id, o.buyer_email);
end $$;
revoke execute on function issue_tickets(text, text) from public, anon, authenticated;
grant execute on function issue_tickets(text, text) to service_role;   -- called by the Worker after payment verification

create or replace function create_ticket_order(p_slug text, p_cart jsonb, p_buyer jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare e events; total numeric := 0; k text; q int; t ticket_types; oid text; clean jsonb := '{}';
begin
  select * into e from events where slug = p_slug and ticketing_enabled; if e.id is null then raise exception 'Tickets are not on sale'; end if;
  if coalesce(p_buyer->>'email','') = '' or coalesce(p_buyer->>'name','') = '' then raise exception 'Name and email are required'; end if;
  for k, q in select key, value::int from jsonb_each_text(p_cart) loop
    if q <= 0 then continue; end if;
    select * into t from ticket_types where id = k and event_id = e.id; if t.id is null then continue; end if;
    if q > 10 then raise exception 'Max 10 tickets per type'; end if;
    if t.sold + q > t.quantity then raise exception 'Only % % tickets left', t.quantity - t.sold, t.name; end if;
    total := total + t.price * q; clean := clean || jsonb_build_object(k, q);
  end loop;
  if clean = '{}' then raise exception 'Choose at least one ticket'; end if;
  insert into orders (event_id, workspace_id, buyer_name, buyer_email, buyer_phone, cart, total) values (e.id, e.workspace_id, p_buyer->>'name', lower(p_buyer->>'email'), coalesce(p_buyer->>'phone',''), clean, total) returning id into oid;
  if total = 0 then return jsonb_build_object('order_id', oid, 'total', 0, 'tickets', issue_tickets(oid, 'FREE-' || oid)); end if;
  return jsonb_build_object('order_id', oid, 'total', total);
end $$;

-- team invite acceptance by token (the invitee is signed in by now)
create or replace function accept_invite(p_token text) returns text language plpgsql security definer set search_path = public as $$
declare m workspace_members; p profiles;
begin
  select * into p from profiles where id = auth.uid()::text; if p.id is null then raise exception 'Sign in first'; end if;
  update workspace_members set user_id = p.id, status = 'active', full_name = coalesce(nullif(full_name,''), p.full_name) where invite_token = p_token and status = 'invited' returning * into m;
  if m.id is null then raise exception 'Invite is invalid or already used'; end if;
  update profiles set workspace_id = coalesce(workspace_id, m.workspace_id) where id = p.id;
  return m.workspace_id;
end $$;

grant execute on function public_site(text), public_ticket_event(text), public_ticketed_events(), public_discover(), public_pass(text, text), public_profile(text), public_intake_form(text),
  public_feedback_event(text), public_proposal(text), public_payment(text, text), public_portal(text), order_tickets(text, text), submit_rsvp(text, jsonb), submit_intake(text, jsonb),
  profile_inquiry(text, jsonb), submit_feedback(text, jsonb), acknowledge_document(text, text), accept_proposal(text), create_ticket_order(text, jsonb, jsonb), invoice_balance(text)
  to anon, authenticated;
grant execute on function accept_invite(text) to authenticated;
revoke execute on function create_lead_public(text, jsonb, text), notify_owner(text, text, text, text) from public, anon, authenticated;
