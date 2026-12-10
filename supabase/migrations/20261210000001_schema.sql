-- Downtown Events — core schema (brief §6, §8).
-- Every tenant table carries workspace_id; RLS (next migration) isolates workspaces.
-- IDs are text (uuid by default) so the same code works with the demo data layer.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- identity & tenancy
create table if not exists profiles (
  id text primary key,                        -- = auth.users.id::text
  email text unique not null,
  full_name text not null default '',
  role text not null default 'planner' check (role in ('planner','vendor','guest','admin')),
  phone text default '', city text default '',
  workspace_id text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists workspaces (
  id text primary key default gen_random_uuid()::text,
  owner_id text references profiles(id) on delete set null,
  name text not null, slug text unique not null,
  logo_url text default '', cover_url text default '', city text default '', bio text default '',
  phone text default '', email text default '', instagram text default '',
  years_experience int default 0, specialties text[] default '{}', packages jsonb default '[]',
  rating numeric(2,1) default 0, events_count int default 0, public boolean default true,
  plan text not null default 'pro' check (plan in ('free','pro','agency')), plan_expires_at date,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table profiles add constraint profiles_workspace_fk foreign key (workspace_id) references workspaces(id) on delete set null;

create table if not exists workspace_members (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  user_id text references profiles(id) on delete cascade,
  role text not null check (role in ('owner','admin','coordinator','finance','vendor_manager','checkin','dayof')),
  status text not null default 'invited' check (status in ('invited','active','removed')),
  email text not null, full_name text default '', phone text default '',
  invite_token text unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (workspace_id, email)
);

-- ---------------------------------------------------------------- CRM (F02–F04)
create table if not exists leads (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  full_name text not null, email text default '', phone text default '',
  source text default 'Manual', stage text not null default 'lead' check (stage in ('lead','consultation','proposal','negotiation','won','lost')),
  event_type text default '', event_date text default '', budget_range text default '', guest_count int, location text default '', notes text default '',
  assigned_to text references profiles(id) on delete set null, last_contact_at timestamptz, client_id text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists clients (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  lead_id text references leads(id) on delete set null,
  full_name text not null, email text default '', phone text default '', company text default '', source text default '', notes text default '',
  conversation jsonb default '[]',
  portal_token text unique not null default ('ptl_' || replace(gen_random_uuid()::text,'-','')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table leads add constraint leads_client_fk foreign key (client_id) references clients(id) on delete set null;
create table if not exists intake_forms (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  title text not null, fields jsonb not null default '[]',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists intake_responses (
  id text primary key default gen_random_uuid()::text,
  form_id text references intake_forms(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  answers jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists proposals (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  client_id text references clients(id) on delete set null, lead_id text references leads(id) on delete set null,
  title text not null, event_type text default '', event_date date, guest_count int default 0,
  packages jsonb not null default '[]', notes text default '', total numeric(14,2) not null default 0,
  status text not null default 'sent' check (status in ('draft','sent','accepted','declined')),
  token text unique not null default ('prp_' || replace(gen_random_uuid()::text,'-','')),
  accepted_at timestamptz, event_id text, invoice_id text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- events (F08–F13)
create table if not exists events (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade,
  client_id text references clients(id) on delete set null,
  owner_id text references profiles(id) on delete set null, lead_id text references profiles(id) on delete set null,
  title text not null, type text default 'party', date date not null, start_time text default '', venue text default '', city text default '',
  guest_count int default 0, budget numeric(14,2) default 0, theme text default '', hosts text default '',
  status text not null default 'planning' check (status in ('planning','confirmed','live','completed','cancelled','archived')),
  slug text unique not null, cover_url text default '', ticketing_enabled boolean default false,
  emergency_contacts jsonb default '[]', invite_design text, media_url text,
  live_at timestamptz, completed_at timestamptz, archived_at timestamptz, cancelled_at timestamptz, signed_off_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table proposals add constraint proposals_event_fk foreign key (event_id) references events(id) on delete set null;
create table if not exists event_notes (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  author_id text references profiles(id) on delete set null, author_name text default '', content text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists tasks (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  title text not null, due_date date, status text not null default 'todo' check (status in ('todo','in_progress','done')),
  priority text default 'medium', phase text default 'Planning', assignee_id text references profiles(id) on delete set null,
  depends_on text references tasks(id) on delete set null, completed_at timestamptz, reminder_sent boolean default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists logistics (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  category text default '', item text not null, quantity int default 1,
  status text not null default 'not_started' check (status in ('not_started','in_progress','confirmed','delivered','issue')),
  is_critical boolean default false, assignee_id text references profiles(id) on delete set null, notes text default '', escalated_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists incidents (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  reported_by text default '', description text not null, severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  resolved boolean default false, resolved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists feedback (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  respondent_type text default 'guest', respondent_name text default 'Anonymous', rating int not null check (rating between 1 and 5), comment text default '',
  testimonial boolean default false, submitted_at date default current_date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists documents (
  id text primary key default gen_random_uuid()::text,
  event_id text references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  type text not null default 'other', title text not null, file_url text default '', content text default '',
  generated_at timestamptz, acknowledged_at timestamptz, acknowledged_by text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- guests, RSVP, waitlist (F10)
create table if not exists guests (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  full_name text not null, email text default '', phone text default '',
  tier text default 'General', "group" text default '', table_number text default '', plus_ones int default 0, meal_pref text default '',
  invite_status text default 'not_sent', invited_at timestamptz, rsvp_status text not null default 'pending' check (rsvp_status in ('pending','invited','attending','declined','cancelled')),
  responded_at timestamptz, walk_in boolean default false,
  checked_in boolean default false, checked_in_at timestamptz, checked_in_by text, reminder_sent boolean default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists guests_event_idx on guests(event_id);
create index if not exists guests_email_idx on guests(lower(email));
create table if not exists rsvps (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, guest_id text references guests(id) on delete cascade,
  name text, email text, attending boolean, party_size int default 1, message text default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists waitlist (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  full_name text not null, email text default '', phone text default '', position int not null,
  status text not null default 'waiting' check (status in ('waiting','invited','expired')), notified_at timestamptz, guest_id text references guests(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- money (F06, F07)
create table if not exists budget_items (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  category text default '', description text default '', estimated numeric(14,2) default 0, committed numeric(14,2) default 0, actual numeric(14,2) default 0,
  vendor_id text, receipt_url text default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists invoices (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references workspaces(id) on delete cascade, event_id text references events(id) on delete set null, client_id text references clients(id) on delete set null,
  number text not null, amount numeric(14,2) not null, items jsonb default '[]', notes text default '',
  status text not null default 'sent' check (status in ('draft','sent','partial','paid','void')),
  issued_at date default current_date, due_date date, paid_at date, paid_extra numeric(14,2), flutterwave_tx_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
alter table proposals add constraint proposals_invoice_fk foreign key (invoice_id) references invoices(id) on delete set null;
create table if not exists payment_schedule (
  id text primary key default gen_random_uuid()::text,
  invoice_id text not null references invoices(id) on delete cascade, event_id text references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  label text not null, amount numeric(14,2) not null, due_date date not null,
  status text not null default 'pending' check (status in ('pending','paid','overdue')), paid_at date, reminder_sent boolean default false, flutterwave_tx_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- marketplace (F05, F23)
create table if not exists vendors (
  id text primary key default gen_random_uuid()::text,
  owner_id text references profiles(id) on delete set null,
  workspace_id text references workspaces(id) on delete cascade,   -- set = private directory entry of that workspace
  listed boolean not null default true,
  business_name text not null, slug text unique, category text not null, categories text[] default '{}',
  city text default '', state text default '', country text default 'NG', address text default '', service_areas text[] default '{}',
  about text default '', years_experience int default 0, events_completed int default 0, capacity int, facilities text[] default '{}',
  price_from numeric(14,2) default 0, price_unit text default '', cover_url text default '', logo_url text default '', gallery text[] default '{}',
  phone text default '', email text default '', whatsapp text default '', instagram text default '', website text default '', contact_name text default '', notes text default '',
  faqs jsonb default '[]', rating numeric(2,1) default 0, review_count int default 0, performance_score int,
  response_time text default 'Within 24 hours', response_rate int default 100,
  verified boolean default false, status text not null default 'pending' check (status in ('pending','approved','rejected','suspended','private')),
  plan text default 'vendor', review_note text default '', reviewed_at timestamptz,
  -- KYC + payout (readable only by the owner and admins: see vendor_private view rules in RLS)
  cac_number text default '', cac_doc_url text default '', id_type text default '', id_number_last4 text default '', id_doc_url text default '',
  bank_name text default '', account_number text default '', account_name text default '', flutterwave_subaccount text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists vendors_market_idx on vendors(status, listed, category, city);
alter table budget_items add constraint budget_vendor_fk foreign key (vendor_id) references vendors(id) on delete set null;
create table if not exists vendor_packages (
  id text primary key default gen_random_uuid()::text,
  vendor_id text not null references vendors(id) on delete cascade,
  name text not null, price numeric(14,2) not null, unit text default '', description text default '', features text[] default '{}', popular boolean default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists vendor_availability (
  id text primary key default gen_random_uuid()::text,
  vendor_id text not null references vendors(id) on delete cascade, date date not null,
  status text not null default 'blocked' check (status in ('blocked','booked','available')), booking_id text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists bookings (
  id text primary key default gen_random_uuid()::text,
  vendor_id text not null references vendors(id) on delete cascade, package_id text references vendor_packages(id) on delete set null,
  requester_id text references profiles(id) on delete set null, workspace_id text references workspaces(id) on delete set null, event_id text references events(id) on delete set null,
  client_name text default '', client_email text default '', event_date date, guests int,
  amount numeric(14,2) not null, deposit_amount numeric(14,2) not null, platform_fee numeric(14,2),
  status text not null default 'requested' check (status in ('requested','accepted','declined','deposit_paid','completed','cancelled','disputed')),
  escrow_status text not null default 'none' check (escrow_status in ('none','held','released','refunded')),
  notes text default '', dispute_reason text, delivered_at timestamptz, released_at timestamptz, refunded_at timestamptz,
  payout_status text not null default 'none' check (payout_status in ('none','pending','paid','failed')), payout_ref text, payout_error text,   -- WF-19 vendor transfer
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table vendor_availability add constraint availability_booking_fk foreign key (booking_id) references bookings(id) on delete cascade;
create table if not exists event_vendors (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  vendor_id text not null references vendors(id) on delete cascade, booking_id text references bookings(id) on delete set null,
  status text not null default 'contacted' check (status in ('contacted','negotiating','confirmed','paid')),
  agreed_amount numeric(14,2) default 0, amount_paid numeric(14,2) default 0, notes text default '', contract_url text, score jsonb, arrived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists vendor_reviews (
  id text primary key default gen_random_uuid()::text,
  vendor_id text not null references vendors(id) on delete cascade, booking_id text references bookings(id) on delete set null,
  author_id text references profiles(id) on delete set null, author_name text default '', rating int not null check (rating between 1 and 5), body text default '', reply text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists favorites (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references profiles(id) on delete cascade, vendor_id text not null references vendors(id) on delete cascade,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (user_id, vendor_id)
);
create table if not exists threads (
  id text primary key default gen_random_uuid()::text,
  booking_id text references bookings(id) on delete cascade, vendor_id text references vendors(id) on delete cascade,
  planner_profile_id text references profiles(id) on delete cascade, vendor_profile_id text references profiles(id) on delete set null,
  subject text default '', last_message_at timestamptz default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists messages (
  id text primary key default gen_random_uuid()::text,
  thread_id text not null references threads(id) on delete cascade, sender_id text references profiles(id) on delete set null, sender_name text default '', body text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- websites & ticketing (F22)
create table if not exists event_sites (
  id text primary key default gen_random_uuid()::text,
  event_id text not null unique references events(id) on delete cascade, workspace_id text not null references workspaces(id) on delete cascade,
  template_id text not null default 'classic-romance', subdomain text unique not null,
  theme jsonb not null default '{}', content jsonb, published boolean default false, published_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists ticket_types (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade,
  name text not null, price numeric(14,2) not null default 0, quantity int not null, sold int not null default 0 check (sold <= quantity),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists orders (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references events(id) on delete cascade, workspace_id text references workspaces(id) on delete cascade,
  buyer_name text not null, buyer_email text not null, buyer_phone text default '', cart jsonb default '{}',
  total numeric(14,2) not null default 0, status text not null default 'pending' check (status in ('pending','paid','failed','refunded')), payment_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists tickets (
  id text primary key default gen_random_uuid()::text,
  order_id text references orders(id) on delete cascade, event_id text not null references events(id) on delete cascade, ticket_type_id text references ticket_types(id) on delete set null,
  holder_name text default '', holder_email text default '', code text unique not null, seat text default '',
  status text not null default 'valid' check (status in ('valid','checked_in','void')), checked_in_at timestamptz, checked_in_by text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- billing, comms, logs
create table if not exists payments (
  id text primary key default gen_random_uuid()::text,
  ref text unique not null, kind text not null check (kind in ('booking_deposit','ticket','subscription','invoice','milestone','vendor_listing')),
  amount numeric(14,2) not null, currency text default 'NGN', status text not null default 'success', provider text default 'flutterwave', provider_tx_id text,
  workspace_id text references workspaces(id) on delete set null, booking_id text references bookings(id) on delete set null, order_id text references orders(id) on delete set null,
  invoice_id text references invoices(id) on delete set null, milestone_id text references payment_schedule(id) on delete set null, payer_email text default '',
  raw jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists subscriptions (
  id text primary key default gen_random_uuid()::text,
  workspace_id text references workspaces(id) on delete cascade, owner_id text references profiles(id) on delete cascade,
  plan text not null check (plan in ('free','pro','agency','vendor')), interval text default 'monthly' check (interval in ('monthly','annual')),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','cancelled')),
  started_at date default current_date, expires_at date, last_payment_at date, flutterwave_tx_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists notifications (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references profiles(id) on delete cascade, type text default '', title text not null, body text default '', link text default '', read boolean default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications(user_id, read);
create table if not exists notifications_log (
  id text primary key default gen_random_uuid()::text,
  workspace_id text references workspaces(id) on delete cascade, event_id text references events(id) on delete cascade,
  channel text not null, recipient text default '', message_type text default '', status text default 'queued', error text, sent_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists automation_log (
  id text primary key default gen_random_uuid()::text,
  workspace_id text references workspaces(id) on delete cascade,
  event text not null, workflow text, payload jsonb default '{}', at timestamptz default now(), delivered boolean default false, target text, error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- triggers
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
do $$ declare t text; begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'updated_at' loop
    execute format('drop trigger if exists %I_touch on %I; create trigger %I_touch before update on %I for each row execute function touch_updated_at();', t, t, t, t);
  end loop;
end $$;

-- New auth user -> profile (role/full_name/phone come from signUp options.data)
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, role, phone)
  values (new.id::text, lower(new.email), coalesce(new.raw_user_meta_data->>'full_name', ''),
          case when new.raw_user_meta_data->>'role' in ('planner','vendor','guest') then new.raw_user_meta_data->>'role' else 'planner' end,
          coalesce(new.raw_user_meta_data->>'phone', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
