-- Kainchi server schema. The deploy workflow runs this file on every deploy
-- when the SUPABASE_DB_URL secret is set. It can also be pasted into the
-- Supabase SQL editor.
--
-- Every statement must stay safe to run again: create things with "if not
-- exists" or "or replace", and add columns with "add column if not exists".
--
-- Each device keeps its own copy of the data and syncs rows here. Column
-- names are the snake_case form of the fields in src/db.ts, and the column
-- lists in src/lib/sync.ts must match this file.

-- ---------------------------------------------------------------- tables

create table if not exists public.salons (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id),
  name text not null,
  language text not null,
  day_cutoff_time text not null,
  entry_mode text not null,
  allow_price_override boolean not null,
  default_commission_type text not null,
  default_commission_value integer not null,
  -- PIN hashes are only ever readable by the owner (see the policies below).
  owner_pin_salt text,
  owner_pin_hash text,
  avg_service_minutes integer,
  public_slug text unique,
  created_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.staff (
  id uuid primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  name text not null,
  pin_salt text not null,
  pin_hash text not null,
  commission_type text not null,
  commission_value integer not null,
  salary_paise integer not null,
  sort_order integer not null,
  active boolean not null,
  created_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  name text not null,
  name_hi text not null,
  price_paise integer not null,
  sort_order integer not null,
  active boolean not null,
  commission_type_override text,
  commission_value_override integer,
  updated_at timestamptz not null default now()
);

create table if not exists public.bills (
  id uuid primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  staff_id uuid not null,
  device_id text not null,
  business_date date not null,
  created_at timestamptz not null,
  payment_mode text not null,
  total_paise integer not null,
  commission_paise integer not null,
  price_overridden boolean not null,
  customer_phone text,
  status text not null,
  replaces_bill_id uuid,
  cancelled_by text,
  cancel_reason text,
  cancelled_at timestamptz,
  -- The service lines, as saved on the device.
  items jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.day_closes (
  id uuid primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  business_date date not null,
  expected_cash_paise integer not null,
  counted_cash_paise integer not null,
  upi_total_paise integer not null,
  note text not null,
  closed_at timestamptz not null,
  reopened_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.queue_entries (
  id uuid primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  business_date date not null,
  token integer not null,
  name text not null,
  phone text,
  preferred_staff_id uuid,
  status text not null,
  joined_at timestamptz not null,
  staff_id uuid,
  started_at timestamptz,
  finished_at timestamptz,
  bill_id uuid,
  updated_at timestamptz not null default now()
);

-- Columns added after the first release. New ones go here, never into the
-- "create table" statements above, which do nothing on an existing database.
alter table public.salons add column if not exists show_prices_on_link boolean;
alter table public.services add column if not exists duration_minutes integer;
alter table public.services add column if not exists learned_minutes integer;
alter table public.services add column if not exists learned_samples integer;
alter table public.services add column if not exists fixed_duration boolean;
alter table public.queue_entries add column if not exists service_ids jsonb;
alter table public.staff add column if not exists is_owner boolean;
alter table public.staff add column if not exists away_date date;
alter table public.queue_entries add column if not exists missed_at timestamptz;
-- Given to the phone that joined from the customer link, and needed to leave
-- again. Devices never sync it and public_queue never shows it.
alter table public.queue_entries add column if not exists leave_code text;

create index if not exists staff_sync on public.staff (salon_id, updated_at);
create index if not exists services_sync on public.services (salon_id, updated_at);
create index if not exists bills_sync on public.bills (salon_id, updated_at);
create index if not exists bills_day on public.bills (salon_id, business_date);
create index if not exists day_closes_sync on public.day_closes (salon_id, updated_at);
create index if not exists queue_entries_sync on public.queue_entries (salon_id, updated_at);
create index if not exists queue_entries_day on public.queue_entries (salon_id, business_date);

-- ---------------------------------------------- updated_at, set by the server

-- Devices ask for "rows changed since I last looked", so this stamp must come
-- from the server clock and never from a device.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['salons', 'staff', 'services', 'bills', 'day_closes', 'queue_entries'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format(
      'create trigger touch_updated_at before insert or update on public.%I
         for each row execute function public.touch_updated_at()', t);
  end loop;
end;
$$;

-- ------------------------------------------------- accounts and licences

-- One row per person who has signed in.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Emails that are admins as soon as they sign in for the first time.
create table if not exists public.pending_admins (
  email text primary key,
  created_at timestamptz not null default now()
);

-- A licence lets one email run one salon. Only admins create licences, which
-- is what makes salon creation admin-only. Licences are suspended, never deleted.
create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null,
  salon_name text not null,
  plan text not null default 'trial' check (plan in ('trial', 'paid')),
  -- The last day the plan is valid. Null means no end date.
  valid_until date,
  suspended boolean not null default false,
  notes text not null default '',
  -- Set by the server when the owner's salon first syncs.
  salon_id uuid unique references public.salons (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists licenses_owner_email on public.licenses (lower(owner_email));

-- These three are reached only through the functions below.
alter table public.profiles enable row level security;
alter table public.pending_admins enable row level security;
alter table public.licenses enable row level security;
revoke all on public.profiles, public.pending_admins, public.licenses from anon, authenticated;

create or replace function public.current_email()
returns text
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, is_admin)
  values (
    new.id,
    lower(new.email),
    exists (select 1 from public.pending_admins where email = lower(new.email))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- People who signed in before this table existed.
insert into public.profiles (id, email, is_admin)
select u.id, lower(u.email), exists (select 1 from public.pending_admins p where p.email = lower(u.email))
from auth.users u
where u.email is not null
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_admin);
$$;

-- 'active', 'grace' (ended, but still usable for 3 days), 'expired' or 'suspended'.
-- The app mirrors this rule in src/lib/license.ts so it also holds offline.
create or replace function public.license_status(p_suspended boolean, p_valid_until date)
returns text
language sql
stable
as $$
  select case
    when p_suspended then 'suspended'
    when p_valid_until is null or t.today <= p_valid_until then 'active'
    when t.today <= p_valid_until + 3 then 'grace'
    else 'expired'
  end
  from (select (now() at time zone 'Asia/Kolkata')::date as today) t;
$$;

create or replace function public.license_usable(p_suspended boolean, p_valid_until date)
returns boolean
language sql
stable
as $$
  select public.license_status(p_suspended, p_valid_until) in ('active', 'grace');
$$;

-- ------------------------------------------------------ row-level security

-- An owner sees only their own salon and its rows, and can change them only
-- while the salon's licence is usable. Admins get no access to these tables:
-- what they may see comes from the admin functions further down.

create or replace function public.owns_salon(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.salons where id = sid and owner_id = auth.uid());
$$;

-- The signed-in owner holds a usable licence that is free, or already tied to this salon.
create or replace function public.may_create_salon(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.licenses l
    where lower(l.owner_email) = public.current_email()
      and (l.salon_id is null or l.salon_id = sid)
      and public.license_usable(l.suspended, l.valid_until)
  );
$$;

create or replace function public.salon_writable(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.owns_salon(sid) and exists (
    select 1 from public.licenses l
    where l.salon_id = sid and public.license_usable(l.suspended, l.valid_until)
  );
$$;

-- Ties the owner's licence to their salon the first time it syncs.
create or replace function public.link_license()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.licenses l
  set salon_id = new.id
  where l.salon_id is null
    and lower(l.owner_email) = (select lower(u.email) from auth.users u where u.id = new.owner_id);
  return new;
end;
$$;

drop trigger if exists link_license on public.salons;
create trigger link_license
  after insert on public.salons
  for each row execute function public.link_license();

alter table public.salons enable row level security;
drop policy if exists owner_all on public.salons;
drop policy if exists owner_read on public.salons;
drop policy if exists owner_insert on public.salons;
drop policy if exists owner_update on public.salons;
create policy owner_read on public.salons
  for select to authenticated
  using (owner_id = auth.uid());
create policy owner_insert on public.salons
  for insert to authenticated
  with check (owner_id = auth.uid() and public.may_create_salon(id));
create policy owner_update on public.salons
  for update to authenticated
  using (owner_id = auth.uid() and public.salon_writable(id))
  with check (owner_id = auth.uid() and public.salon_writable(id));

do $$
declare
  t text;
begin
  foreach t in array array['staff', 'services', 'bills', 'day_closes', 'queue_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('drop policy if exists owner_read on public.%I', t);
    execute format('drop policy if exists owner_insert on public.%I', t);
    execute format('drop policy if exists owner_update on public.%I', t);
    execute format(
      'create policy owner_read on public.%I for select to authenticated
         using (public.owns_salon(salon_id))', t);
    execute format(
      'create policy owner_insert on public.%I for insert to authenticated
         with check (public.salon_writable(salon_id))', t);
    execute format(
      'create policy owner_update on public.%I for update to authenticated
         using (public.salon_writable(salon_id)) with check (public.salon_writable(salon_id))', t);
  end loop;
end;
$$;

-- Signed-in owners work on the tables through the API, limited by the policies
-- above. Rows are never deleted. Visitors who are not signed in get no table access.
grant select, insert, update on
  public.salons, public.staff, public.services, public.bills, public.day_closes, public.queue_entries
  to authenticated;
revoke all on
  public.salons, public.staff, public.services, public.bills, public.day_closes, public.queue_entries
  from anon;

-- ------------------------------------------------------------ the account

-- What the app needs to know about whoever is signed in.
create or replace function public.my_account()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'email', public.current_email(),
    'isAdmin', public.is_admin(),
    'license', (
      select jsonb_build_object(
        'salonName', l.salon_name,
        'plan', l.plan,
        'validUntil', l.valid_until,
        'suspended', l.suspended
      )
      from public.licenses l
      where lower(l.owner_email) = public.current_email()
    )
  );
$$;

-- ------------------------------------------------------------------ admin

-- Everything the admin page shows. Deliberately no bills, amounts, staff or
-- customers: only who runs which salon, its plan, and when it was last used.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  return jsonb_build_object(
    'salons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'ownerEmail', l.owner_email,
        'salonName', coalesce(s.name, l.salon_name),
        'plan', l.plan,
        'validUntil', l.valid_until,
        'suspended', l.suspended,
        'notes', l.notes,
        'setUp', l.salon_id is not null,
        'createdAt', l.created_at,
        'lastActivityAt', (
          select max(x.at) from (
            select max(b.updated_at) as at from public.bills b where b.salon_id = l.salon_id
            union all
            select max(q.updated_at) from public.queue_entries q where q.salon_id = l.salon_id
          ) x
        )
      ) order by l.created_at desc)
      from public.licenses l
      left join public.salons s on s.id = l.salon_id
    ), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'email', p.email,
        'isAdmin', p.is_admin,
        'createdAt', p.created_at,
        'lastSignInAt', u.last_sign_in_at
      ) order by p.is_admin desc, p.email)
      from public.profiles p
      left join auth.users u on u.id = p.id
    ), '[]'::jsonb),
    -- Admins who were added by email and have not signed in yet.
    'pendingAdmins', coalesce((
      select jsonb_agg(pa.email order by pa.email)
      from public.pending_admins pa
      where not exists (select 1 from public.profiles p where p.email = pa.email)
    ), '[]'::jsonb)
  );
end;
$$;

-- Creates a licence (p_id null) or changes one. The owner's email is fixed
-- once their salon exists, because the salon belongs to that account.
create or replace function public.admin_save_license(
  p_id uuid,
  p_owner_email text,
  p_salon_name text,
  p_plan text,
  p_valid_until date,
  p_suspended boolean,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_owner_email, '')));
  v_name text := btrim(coalesce(p_salon_name, ''));
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if v_email !~ '^\S+@\S+\.\S+$' or v_name = '' or p_plan not in ('trial', 'paid') then
    raise exception 'invalid_input';
  end if;
  if exists (select 1 from public.licenses where lower(owner_email) = v_email and id is distinct from p_id) then
    raise exception 'email_in_use';
  end if;

  if p_id is null then
    insert into public.licenses (owner_email, salon_name, plan, valid_until, suspended, notes)
    values (v_email, v_name, p_plan, p_valid_until, coalesce(p_suspended, false), coalesce(p_notes, ''))
    returning id into v_id;
  else
    update public.licenses
    set owner_email = case when salon_id is null then v_email else owner_email end,
        salon_name = v_name,
        plan = p_plan,
        valid_until = p_valid_until,
        suspended = coalesce(p_suspended, false),
        notes = coalesce(p_notes, ''),
        updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'not_found';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_admin_unchecked(p_email text, p_is_admin boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^\S+@\S+\.\S+$' then
    raise exception 'invalid_input';
  end if;
  if p_is_admin then
    insert into public.pending_admins (email) values (v_email) on conflict do nothing;
  else
    -- There must always be someone who can manage admins.
    if exists (select 1 from public.profiles where email = v_email and is_admin)
       and (select count(*) from public.profiles where is_admin) <= 1 then
      raise exception 'last_admin';
    end if;
    delete from public.pending_admins where email = v_email;
  end if;
  update public.profiles set is_admin = p_is_admin where email = v_email;
end;
$$;

-- Makes an email an admin, or removes that. Works before the person has signed in.
create or replace function public.admin_set_admin(p_email text, p_is_admin boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  perform public.set_admin_unchecked(p_email, p_is_admin);
end;
$$;

-- Makes the first admin. Not callable through the API: run it from the SQL
-- editor, or let the deploy workflow run it with the ADMIN_EMAIL secret.
create or replace function public.bootstrap_admin(p_email text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.set_admin_unchecked(p_email, true);
$$;

-- Decides who may sign in for the first time: only an email an admin has
-- registered for a salon, or made an admin. Everyone else is turned away
-- before an account is made or an email is sent. It takes effect once it is
-- chosen in the Supabase dashboard: Authentication, Hooks, "Before User
-- Created", type Postgres, function hook_allow_signup.
create or replace function public.hook_allow_signup(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if v_email <> '' and (
    exists (select 1 from public.licenses where lower(owner_email) = v_email)
    or exists (select 1 from public.pending_admins where email = v_email)
  ) then
    return '{}'::jsonb;
  end if;
  -- The app turns this message into words. See src/lib/signInProblem.ts.
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'not_registered'));
end;
$$;

-- Only the sign-in service may call it.
revoke all on function public.hook_allow_signup(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_allow_signup(jsonb) to supabase_auth_admin;

revoke all on function public.set_admin_unchecked(text, boolean) from public, anon, authenticated;
revoke all on function public.bootstrap_admin(text) from public, anon, authenticated;
revoke all on function public.my_account() from public, anon;
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_save_license(uuid, text, text, text, date, boolean, text) from public, anon;
revoke all on function public.admin_set_admin(text, boolean) from public, anon;
grant execute on function public.my_account() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_save_license(uuid, text, text, text, date, boolean, text) to authenticated;
grant execute on function public.admin_set_admin(text, boolean) to authenticated;

-- ------------------------------------------------- the public customer link

-- Customers open /q/<slug> without signing in. They reach the data only
-- through the two functions below, which expose first names, tokens and staff
-- names for today's queue, and nothing else. The link stops working while the
-- salon's licence is suspended or expired.

-- The business day right now for a salon whose day ends at `cutoff` ("HH:MM").
-- Salons are assumed to be on Indian time.
create or replace function public.salon_business_date(cutoff text)
returns date
language sql
stable
as $$
  select ((now() at time zone 'Asia/Kolkata') - (cutoff || ':00')::interval)::date;
$$;

-- Minutes a service takes: what timed visits show once there are 5 of them,
-- else the owner's figure, else null. Callers pass no samples for a service
-- whose owner has fixed its figure. Must match serviceTimes in src/lib/queue.ts.
create or replace function public.service_minutes(p_duration integer, p_learned integer, p_samples integer)
returns integer
language sql
immutable
as $$
  select nullif(coalesce(case when coalesce(p_samples, 0) >= 5 then p_learned end, p_duration), 0);
$$;

create or replace function public.public_queue(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'salon', jsonb_build_object(
      'name', s.name,
      'avgServiceMinutes', s.avg_service_minutes
    ),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name) order by st.sort_order)
      from public.staff st
      -- Staff marked away today are not offered and do not count as a chair.
      where st.salon_id = s.id and st.active
        and st.away_date is distinct from public.salon_business_date(s.day_cutoff_time)
    ), '[]'::jsonb),
    -- Prices go out only when the owner has switched that on.
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sv.id,
        'name', sv.name,
        'nameHi', sv.name_hi,
        'pricePaise', case when coalesce(s.show_prices_on_link, false) then sv.price_paise end
      ) order by sv.sort_order)
      from public.services sv
      where sv.salon_id = s.id and sv.active
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'token', q.token,
        'name', split_part(q.name, ' ', 1),
        'status', q.status,
        'preferredStaffId', q.preferred_staff_id,
        'staffId', q.staff_id,
        'joinedAt', q.joined_at,
        'startedAt', q.started_at,
        'finishedAt', q.finished_at,
        'missedAt', q.missed_at,
        -- What the wait estimate needs, without saying which services were picked.
        'serviceCount', picked.total,
        'knownMinutes', picked.known_minutes,
        'unmeasured', picked.unmeasured
      ) order by q.joined_at, q.token)
      from public.queue_entries q
      cross join lateral (
        select
          count(*)::int as total,
          coalesce(sum(public.service_minutes(
            sv.duration_minutes, sv.learned_minutes,
            case when coalesce(sv.fixed_duration, false) then 0 else sv.learned_samples end
          )), 0)::int
            as known_minutes,
          coalesce(bool_or(
            public.service_minutes(
            sv.duration_minutes, sv.learned_minutes,
            case when coalesce(sv.fixed_duration, false) then 0 else sv.learned_samples end
          ) is null
          ), false) as unmeasured
        from jsonb_array_elements_text(coalesce(q.service_ids, '[]'::jsonb)) as picked_id
        left join public.services sv on sv.id::text = picked_id and sv.salon_id = s.id
      ) picked
      where q.salon_id = s.id
        and q.business_date = public.salon_business_date(s.day_cutoff_time)
    ), '[]'::jsonb)
  )
  from public.salons s
  where s.public_slug = p_slug
    and exists (
      select 1 from public.licenses l
      where l.salon_id = s.id and public.license_usable(l.suspended, l.valid_until)
    );
$$;

-- Adds a customer from the public link. Tokens given here start at 501 so they
-- can never clash with tokens a counter phone hands out while it is offline.
-- The version before customers could pick services. Adding an argument makes
-- a second function, so the old one has to go first.
drop function if exists public.public_join_queue(text, text, text, uuid);

create or replace function public.public_join_queue(
  p_slug text,
  p_name text,
  p_phone text default null,
  p_preferred_staff_id uuid default null,
  p_service_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_salon public.salons%rowtype;
  v_date date;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_token integer;
  v_id uuid := gen_random_uuid();
  v_code text := replace(gen_random_uuid()::text, '-', '');
  v_services jsonb;
begin
  select * into v_salon from public.salons where public_slug = p_slug;
  if not found or not exists (
    select 1 from public.licenses l
    where l.salon_id = v_salon.id and public.license_usable(l.suspended, l.valid_until)
  ) then
    raise exception 'queue_not_found';
  end if;
  if v_name = '' or length(v_name) > 40 or length(coalesce(v_phone, '')) > 13 then
    raise exception 'invalid_input';
  end if;
  if p_preferred_staff_id is not null and not exists (
    select 1 from public.staff
    where id = p_preferred_staff_id and salon_id = v_salon.id and active
      and away_date is distinct from public.salon_business_date(v_salon.day_cutoff_time)
  ) then
    p_preferred_staff_id := null;
  end if;

  -- Keep only services this salon really offers, and no more than 10 of them.
  select jsonb_agg(picked.id) into v_services
  from (
    select sv.id
    from public.services sv
    where sv.salon_id = v_salon.id and sv.active and sv.id = any (coalesce(p_service_ids, '{}'))
    order by sv.sort_order
    limit 10
  ) picked;

  -- One join at a time per salon, so two customers cannot get the same token.
  perform pg_advisory_xact_lock(hashtext(v_salon.id::text));
  v_date := public.salon_business_date(v_salon.day_cutoff_time);

  -- A simple brake on someone filling the queue from the link.
  if (select count(*) from public.queue_entries
      where salon_id = v_salon.id and business_date = v_date and status = 'waiting') >= 40 then
    raise exception 'queue_full';
  end if;

  select coalesce(max(token) filter (where token > 500), 500) + 1 into v_token
  from public.queue_entries
  where salon_id = v_salon.id and business_date = v_date;

  insert into public.queue_entries
    (id, salon_id, business_date, token, name, phone, preferred_staff_id, service_ids, status, joined_at, leave_code)
  values
    (v_id, v_salon.id, v_date, v_token, v_name, v_phone, p_preferred_staff_id, v_services, 'waiting', now(), v_code);

  return jsonb_build_object('id', v_id, 'token', v_token, 'leaveCode', v_code);
end;
$$;

-- Lets a customer who joined from the link take themselves off the queue
-- while they are still waiting. The code is the one only their phone was
-- given, because public_queue shows every entry's id to anyone with the link.
create or replace function public.public_leave_queue(p_slug text, p_id uuid, p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_done boolean;
begin
  update public.queue_entries q
  set status = 'left', finished_at = now()
  from public.salons s
  where q.id = p_id
    and q.salon_id = s.id
    and s.public_slug = p_slug
    and q.status = 'waiting'
    and q.leave_code is not null
    and q.leave_code = p_code
  returning true into v_done;
  return coalesce(v_done, false);
end;
$$;

revoke all on function public.public_queue(text) from public;
revoke all on function public.public_join_queue(text, text, text, uuid, uuid[]) from public;
grant execute on function public.public_queue(text) to anon, authenticated;
grant execute on function public.public_join_queue(text, text, text, uuid, uuid[]) to anon, authenticated;
revoke all on function public.public_leave_queue(text, uuid, text) from public;
grant execute on function public.public_leave_queue(text, uuid, text) to anon, authenticated;
