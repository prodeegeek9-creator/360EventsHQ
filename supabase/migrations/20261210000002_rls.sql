-- Row Level Security (brief F01: "RLS isolation between workspaces").
-- Rule of thumb: tenant rows are visible to active members of their workspace; marketplace rows are
-- public when approved; anything anonymous (RSVP, tickets, portal, proposals, payments) goes through
-- the security-definer functions in the next migration, never through open table access.

-- KYC + payout details live in their own table so the public vendor listing can never leak them.
create table if not exists vendor_kyc (
  vendor_id text primary key references vendors(id) on delete cascade,
  cac_number text default '', cac_doc_url text default '', id_type text default '', id_number_last4 text default '', id_doc_url text default '',
  bank_name text default '', account_number text default '', account_name text default '', flutterwave_subaccount text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table vendors drop column if exists cac_number, drop column if exists cac_doc_url, drop column if exists id_type, drop column if exists id_number_last4,
  drop column if exists id_doc_url, drop column if exists bank_name, drop column if exists account_number, drop column if exists account_name, drop column if exists flutterwave_subaccount;
create trigger vendor_kyc_touch before update on vendor_kyc for each row execute function touch_updated_at();

-- ---------------------------------------------------------------- helpers
create or replace function me() returns text language sql stable as $$ select auth.uid()::text $$;
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid()::text and role = 'admin') $$;
create or replace function is_member(ws text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members where workspace_id = ws and user_id = auth.uid()::text and status = 'active') $$;
create or replace function has_role(ws text, roles text[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members where workspace_id = ws and user_id = auth.uid()::text and status = 'active' and role = any(roles)) $$;
create or replace function event_ws(ev text) returns text language sql stable security definer set search_path = public as $$
  select workspace_id from events where id = ev $$;
create or replace function owns_vendor(v text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vendors where id = v and owner_id = auth.uid()::text) $$;

-- enable RLS everywhere
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security;', t);
  end loop;
end $$;

-- admins can read and fix everything
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop policy if exists admin_all on %I; create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin());', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- profiles
create policy profiles_self on profiles for select to authenticated using (
  id = me()
  or exists (select 1 from workspace_members a join workspace_members b on a.workspace_id = b.workspace_id where a.user_id = me() and b.user_id = profiles.id)
  or exists (select 1 from threads t where (t.planner_profile_id = me() and t.vendor_profile_id = profiles.id) or (t.vendor_profile_id = me() and t.planner_profile_id = profiles.id)));
create policy profiles_update_self on profiles for update to authenticated using (id = me()) with check (id = me());
create or replace function guard_profile() returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and not is_admin() and auth.role() <> 'service_role' then raise exception 'role can only be changed by an admin'; end if;
  return new;
end $$;
create trigger profiles_guard before update on profiles for each row execute function guard_profile();

-- ---------------------------------------------------------------- workspaces & members
create policy ws_read on workspaces for select using (public or is_member(id));
create policy ws_insert on workspaces for insert to authenticated with check (owner_id = me());
create policy ws_update on workspaces for update to authenticated using (has_role(id, array['owner','admin']));
create or replace function guard_workspace() returns trigger language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.plan_expires_at is distinct from old.plan_expires_at) and auth.role() <> 'service_role' and not is_admin()
    then raise exception 'plan changes happen through billing'; end if;
  return new;
end $$;
create trigger workspaces_guard before update on workspaces for each row execute function guard_workspace();
-- the creator becomes owner automatically
create or replace function add_owner_member() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into workspace_members (workspace_id, user_id, role, status, email, full_name, phone)
  select new.id, p.id, 'owner', 'active', p.email, p.full_name, p.phone from profiles p where p.id = new.owner_id
  on conflict (workspace_id, email) do nothing;
  update profiles set workspace_id = new.id where id = new.owner_id and workspace_id is null;
  insert into subscriptions (workspace_id, owner_id, plan, status, expires_at) values (new.id, new.owner_id, 'pro', 'trialing', current_date + 30);
  return new;
end $$;
create trigger workspaces_owner after insert on workspaces for each row execute function add_owner_member();

create policy wm_read on workspace_members for select to authenticated using (is_member(workspace_id) or user_id = me());
create policy wm_write on workspace_members for all to authenticated using (has_role(workspace_id, array['owner','admin'])) with check (has_role(workspace_id, array['owner','admin']));

-- ---------------------------------------------------------------- tenant tables (workspace_id column)
do $$ declare t text; begin
  foreach t in array array['leads','clients','intake_forms','intake_responses','proposals','events','event_notes','tasks','logistics','incidents','feedback','documents',
                           'guests','waitlist','budget_items','event_sites','event_vendors','notifications_log'] loop
    execute format('create policy member_all on %I for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));', t);
  end loop;
end $$;
-- money: finance-capable roles only
do $$ declare t text; begin
  foreach t in array array['invoices','payment_schedule'] loop
    execute format('create policy finance_all on %I for all to authenticated using (has_role(workspace_id, array[''owner'',''admin'',''finance'',''coordinator''])) with check (has_role(workspace_id, array[''owner'',''admin'',''finance'',''coordinator'']));', t);
  end loop;
end $$;
-- event-scoped tables without workspace_id
create policy rsvps_member on rsvps for all to authenticated using (is_member(event_ws(event_id))) with check (is_member(event_ws(event_id)));
create policy tt_member on ticket_types for all to authenticated using (is_member(event_ws(event_id))) with check (is_member(event_ws(event_id)));
create policy tickets_member on tickets for all to authenticated using (is_member(event_ws(event_id))) with check (is_member(event_ws(event_id)));
create policy tickets_holder on tickets for select to authenticated using (lower(holder_email) = (select email from profiles where id = me()));
create policy orders_member on orders for select to authenticated using (is_member(workspace_id));
create policy guests_self on guests for select to authenticated using (lower(email) = (select email from profiles where id = me()));
-- public: published sites
create policy sites_public on event_sites for select using (published);

-- ---------------------------------------------------------------- marketplace
create policy vendors_read on vendors for select using ((listed and status = 'approved') or owner_id = me() or (workspace_id is not null and is_member(workspace_id)));
create policy vendors_insert on vendors for insert to authenticated with check ((owner_id = me() and workspace_id is null) or (workspace_id is not null and is_member(workspace_id)));
create policy vendors_update on vendors for update to authenticated using (owner_id = me() or (workspace_id is not null and is_member(workspace_id)));
create policy vendors_delete on vendors for delete to authenticated using (workspace_id is not null and is_member(workspace_id));
create or replace function guard_vendor() returns trigger language plpgsql as $$
begin
  if auth.role() = 'service_role' or is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.verified := false; new.rating := 0; new.review_count := 0;
    new.status := case when new.workspace_id is not null then 'private' else 'pending' end;
  else
    new.verified := old.verified; new.rating := old.rating; new.review_count := old.review_count; new.performance_score := coalesce(new.performance_score, old.performance_score);
    -- owners may only move rejected -> pending (resubmit); everything else is admin-only
    if new.status is distinct from old.status and not (old.status = 'rejected' and new.status = 'pending') then new.status := old.status; end if;
  end if;
  return new;
end $$;
create trigger vendors_guard before insert or update on vendors for each row execute function guard_vendor();
create policy kyc_owner on vendor_kyc for all to authenticated using (owns_vendor(vendor_id)) with check (owns_vendor(vendor_id));

create policy pkgs_read on vendor_packages for select using (exists (select 1 from vendors v where v.id = vendor_id));
create policy pkgs_write on vendor_packages for all to authenticated using (owns_vendor(vendor_id)) with check (owns_vendor(vendor_id));
create policy avail_read on vendor_availability for select using (true);
create policy avail_write on vendor_availability for all to authenticated using (owns_vendor(vendor_id) and status = 'blocked') with check (owns_vendor(vendor_id) and status = 'blocked');
create policy reviews_read on vendor_reviews for select using (true);
create policy reviews_insert on vendor_reviews for insert to authenticated with check (author_id = me() and exists (select 1 from bookings b where b.id = booking_id and b.requester_id = me() and b.status = 'completed'));
create policy reviews_reply on vendor_reviews for update to authenticated using (owns_vendor(vendor_id));
create policy favs_own on favorites for all to authenticated using (user_id = me()) with check (user_id = me());

create policy bookings_read on bookings for select to authenticated using (requester_id = me() or owns_vendor(vendor_id) or (workspace_id is not null and is_member(workspace_id)));
create policy bookings_insert on bookings for insert to authenticated with check (requester_id = me() and status = 'requested' and escrow_status = 'none');
create policy bookings_update on bookings for update to authenticated using (requester_id = me() or owns_vendor(vendor_id) or (workspace_id is not null and is_member(workspace_id)));
create or replace function guard_booking() returns trigger language plpgsql as $$
begin
  if auth.role() = 'service_role' or is_admin() then return new; end if;
  -- money movement (deposit held / released / refunded) only happens server-side after verification
  new.escrow_status := old.escrow_status; new.amount := old.amount; new.deposit_amount := old.deposit_amount; new.platform_fee := old.platform_fee;
  new.released_at := old.released_at; new.refunded_at := old.refunded_at;
  new.payout_status := old.payout_status; new.payout_ref := old.payout_ref; new.payout_error := old.payout_error;
  if new.status in ('deposit_paid','completed') and new.status is distinct from old.status then new.status := old.status; end if;
  if owns_vendor(old.vendor_id) and not (old.requester_id = me()) then
    if not (old.status = 'requested' and new.status in ('accepted','declined')) and new.status is distinct from old.status then new.status := old.status; end if;
  end if;
  return new;
end $$;
create trigger bookings_guard before update on bookings for each row execute function guard_booking();
create policy ev_vendor_view on event_vendors for select to authenticated using (owns_vendor(vendor_id));

create policy threads_party on threads for all to authenticated using (planner_profile_id = me() or vendor_profile_id = me() or owns_vendor(vendor_id)) with check (planner_profile_id = me() or vendor_profile_id = me() or owns_vendor(vendor_id));
create policy messages_party on messages for all to authenticated using (exists (select 1 from threads t where t.id = thread_id and (t.planner_profile_id = me() or t.vendor_profile_id = me() or owns_vendor(t.vendor_id))))
  with check (sender_id = me() and exists (select 1 from threads t where t.id = thread_id and (t.planner_profile_id = me() or t.vendor_profile_id = me() or owns_vendor(t.vendor_id))));

-- ---------------------------------------------------------------- billing & comms
create policy payments_read on payments for select to authenticated using ((workspace_id is not null and has_role(workspace_id, array['owner','admin','finance'])) or lower(payer_email) = (select email from profiles where id = me())
  or exists (select 1 from bookings b where b.id = booking_id and owns_vendor(b.vendor_id)));
create policy subs_read on subscriptions for select to authenticated using (owner_id = me() or (workspace_id is not null and is_member(workspace_id)));
create policy notif_own on notifications for select to authenticated using (user_id = me());
create policy notif_mark on notifications for update to authenticated using (user_id = me()) with check (user_id = me());
create policy notif_send on notifications for insert to authenticated with check (true);
create policy autolog_insert on automation_log for insert to authenticated with check (workspace_id is null or is_member(workspace_id));
create policy autolog_read on automation_log for select to authenticated using (workspace_id is not null and is_member(workspace_id));

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('media','media',true), ('vendor-media','vendor-media',true), ('event-media','event-media',true), ('kyc','kyc',false)
on conflict (id) do nothing;
create policy "public buckets: signed-in upload" on storage.objects for insert to authenticated with check (bucket_id in ('media','vendor-media','event-media'));
create policy "public buckets: read" on storage.objects for select using (bucket_id in ('media','vendor-media','event-media'));
create policy "private buckets: own folder" on storage.objects for insert to authenticated with check (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "private buckets: owner or admin read" on storage.objects for select to authenticated using (bucket_id = 'kyc' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));
