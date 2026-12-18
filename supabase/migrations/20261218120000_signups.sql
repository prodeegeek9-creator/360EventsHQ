-- Free-trial requests sent from get-started.html.
--
-- The page sends each request straight to this table with the project's
-- publishable key, as the anon role. That role can add a row with the columns
-- granted below and nothing else: it cannot read, change or delete rows, so
-- one visitor never sees another's details. Read requests in the Supabase
-- dashboard (Table Editor > signups) or from a server with the secret key.

create table public.signups (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  full_name     text not null check (char_length(full_name) between 1 and 120),
  email         text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text check (char_length(phone) <= 40),
  role          text not null check (role in ('planner', 'vendor', 'host', 'venue', 'other')),
  business      text check (char_length(business) <= 120),
  city          text check (char_length(city) <= 80),
  message       text check (char_length(message) <= 2000),
  plan          text check (plan in ('starter', 'professional', 'enterprise')),
  billing       text check (billing in ('monthly', 'annual')),
  interest      text check (interest in ('mobile')),
  wants_updates boolean not null default false,
  status        text not null default 'new' check (status in ('new', 'contacted', 'trial', 'closed'))
);

comment on table public.signups is
  'Free-trial requests from get-started.html. Visitors can only add rows; read them in the dashboard.';
comment on column public.signups.wants_updates is
  'The visitor ticked "Email me product news": consent to marketing email. Do not send it otherwise.';
comment on column public.signups.status is
  'For your team: new, contacted, trial or closed. Visitors cannot set it.';

-- For the repeat check and the rate limit in private.tidy_signup().
create index signups_email_created_at_idx on public.signups (email, created_at desc);
create index signups_created_at_idx on public.signups (created_at desc);

alter table public.signups enable row level security;

-- Supabase gives the API roles full access to new tables in public. Take that
-- back, then allow adding a row with these columns only (id, created_at and
-- status always get their defaults).
revoke all on table public.signups from anon, authenticated;
grant insert (full_name, email, phone, role, business, city, message, plan, billing, interest, wants_updates)
  on table public.signups to anon, authenticated;

create policy "Visitors can send a trial request"
  on public.signups
  for insert
  to anon, authenticated
  with check (status = 'new');

-- Tidies each request before it is stored, quietly skips a repeat from the
-- same email address within an hour (a double click, or a retry after a slow
-- connection: the visitor still sees "Thanks"), and refuses new requests while
-- more than 30 arrived in the last 10 minutes, which caps what a flood of
-- automated requests can add. The page then offers to send the request by
-- email instead. Raise the limit here if real traffic ever comes close.
create schema if not exists private;

create or replace function private.tidy_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.full_name := btrim(new.full_name);
  new.email     := lower(btrim(new.email));
  new.phone     := nullif(btrim(new.phone), '');
  new.business  := nullif(btrim(new.business), '');
  new.city      := nullif(btrim(new.city), '');
  new.message   := nullif(btrim(new.message), '');
  new.plan      := nullif(new.plan, '');
  new.billing   := nullif(new.billing, '');
  new.interest  := nullif(new.interest, '');

  if exists (
    select 1 from public.signups s
    where s.email = new.email and s.created_at > now() - interval '1 hour'
  ) then
    return null;
  end if;

  if (select count(*) from public.signups s where s.created_at > now() - interval '10 minutes') >= 30 then
    -- PostgREST answers SQLSTATE PT429 with HTTP 429 Too Many Requests.
    raise sqlstate 'PT429' using message = 'Too many trial requests right now. Please try again in a few minutes.';
  end if;

  return new;
end;
$$;

revoke all on function private.tidy_signup() from public;

create trigger tidy_signup
  before insert on public.signups
  for each row execute function private.tidy_signup();

-- Let the API see the new table straight away.
notify pgrst, 'reload schema';
