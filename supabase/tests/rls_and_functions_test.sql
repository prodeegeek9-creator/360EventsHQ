\set ON_ERROR_STOP 1
grant all on all tables in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to service_role;
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','a@x.com','{"full_name":"Ann","role":"planner"}'),
 ('22222222-2222-2222-2222-222222222222','b@x.com','{"full_name":"Ben","role":"planner"}'),
 ('33333333-3333-3333-3333-333333333333','v@x.com','{"full_name":"Vee","role":"vendor"}');
select id, role, full_name from profiles order by email;
-- Ann creates a workspace + event as herself
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claim.role','authenticated',false);
insert into workspaces (id, owner_id, name, slug) values ('wa','11111111-1111-1111-1111-111111111111','Ann Events','ann');
insert into events (id, workspace_id, title, date, slug, guest_count, budget) values ('ea','wa','Ann Wedding','2027-03-01','annwed',1, 5000000);
insert into event_sites (event_id, workspace_id, subdomain, published) values ('ea','wa','annwed', true);
insert into ticket_types (id, event_id, name, price, quantity) values ('tfree','ea','Free',0,5);
update events set ticketing_enabled = true where id='ea';
insert into documents (id, event_id, workspace_id, type, title) values ('d1','ea','wa','contract','Contract');
insert into leads (id, workspace_id, full_name) values ('l1','wa','Lead One');
insert into proposals (workspace_id, lead_id, title, event_type, event_date, guest_count, packages, total, token) values ('wa','l1','Lead wedding','wedding','2027-08-01',100,'[{"name":"Full","price":1000000}]',1000000,'tok1');
select count(*) as ann_sees_members from workspace_members;
-- update plan should fail
do $$ begin begin update workspaces set plan='agency' where id='wa'; raise exception 'plan change allowed!'; exception when others then if sqlerrm like '%billing%' then raise notice 'plan guard ok'; else raise; end if; end; end $$;
-- Ben sees nothing of Ann's
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select (select count(*) from events) ev, (select count(*) from leads) leads, (select count(*) from documents) docs, (select count(*) from event_sites) sites_public;
-- anon public functions
reset role; set role anon; select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','anon',false);
select (public_site('annwed')->'event'->>'title') site_title, (public_site('annwed')->'event' ? 'budget') leaks_budget;
select submit_rsvp('ea','{"name":"Gee","email":"g@x.com","attending":"yes"}');
select submit_rsvp('ea','{"name":"Over","email":"o@x.com","attending":"yes"}');
select create_ticket_order('annwed','{"tfree":2}','{"name":"Tix","email":"t@x.com"}');
select accept_proposal('tok1');
select count(*) as anon_events_visible from events;
reset role;
select (select count(*) from clients) clients, (select count(*) from invoices) invoices, (select count(*) from payment_schedule) ms, (select count(*) from tickets) tickets, (select count(*) from notifications) notifs, (select sum(amount) from payment_schedule) ms_total;
select public_payment('invoice', (select id from invoices limit 1))->>'balance' balance;
select jsonb_array_length(public_portal((select portal_token from clients limit 1))->'events') portal_events;
-- vendor guard: vendor tries to self-approve
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false), set_config('request.jwt.claim.role','authenticated',false);
insert into vendors (id, owner_id, business_name, slug, category, status, verified) values ('vv','33333333-3333-3333-3333-333333333333','Vee Co','vee','dj','approved',true);
select status, verified from vendors where id='vv';
update vendors set status='approved' where id='vv'; select status from vendors where id='vv';
reset role; select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','anon',false); set role anon; select count(*) anon_sees_pending_vendor from vendors where id='vv';  -- expect 0
