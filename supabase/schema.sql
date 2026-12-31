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

-- ------------------------------------------------------ row-level security

-- An owner sees and changes only their own salon and its rows. Nothing is
-- readable with the publishable key alone.

create or replace function public.owns_salon(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.salons where id = sid and owner_id = auth.uid());
$$;

alter table public.salons enable row level security;
drop policy if exists owner_all on public.salons;
create policy owner_all on public.salons
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

do $$
declare
  t text;
begin
  foreach t in array array['staff', 'services', 'bills', 'day_closes', 'queue_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using (public.owns_salon(salon_id)) with check (public.owns_salon(salon_id))', t);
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

-- ------------------------------------------------- the public customer link

-- Customers open /q/<slug> without signing in. They reach the data only
-- through the two functions below, which expose first names, tokens and staff
-- names for today's queue, and nothing else.

-- The business day right now for a salon whose day ends at `cutoff` ("HH:MM").
-- Salons are assumed to be on Indian time.
create or replace function public.salon_business_date(cutoff text)
returns date
language sql
stable
as $$
  select ((now() at time zone 'Asia/Kolkata') - (cutoff || ':00')::interval)::date;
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
      where st.salon_id = s.id and st.active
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
        'finishedAt', q.finished_at
      ) order by q.joined_at, q.token)
      from public.queue_entries q
      where q.salon_id = s.id
        and q.business_date = public.salon_business_date(s.day_cutoff_time)
    ), '[]'::jsonb)
  )
  from public.salons s
  where s.public_slug = p_slug;
$$;

-- Adds a customer from the public link. Tokens given here start at 501 so they
-- can never clash with tokens a counter phone hands out while it is offline.
create or replace function public.public_join_queue(
  p_slug text,
  p_name text,
  p_phone text default null,
  p_preferred_staff_id uuid default null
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
begin
  select * into v_salon from public.salons where public_slug = p_slug;
  if not found then
    raise exception 'queue_not_found';
  end if;
  if v_name = '' or length(v_name) > 40 or length(coalesce(v_phone, '')) > 13 then
    raise exception 'invalid_input';
  end if;
  if p_preferred_staff_id is not null and not exists (
    select 1 from public.staff
    where id = p_preferred_staff_id and salon_id = v_salon.id and active
  ) then
    p_preferred_staff_id := null;
  end if;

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
    (id, salon_id, business_date, token, name, phone, preferred_staff_id, status, joined_at)
  values
    (v_id, v_salon.id, v_date, v_token, v_name, v_phone, p_preferred_staff_id, 'waiting', now());

  return jsonb_build_object('id', v_id, 'token', v_token);
end;
$$;

revoke all on function public.public_queue(text) from public;
revoke all on function public.public_join_queue(text, text, text, uuid) from public;
grant execute on function public.public_queue(text) to anon, authenticated;
grant execute on function public.public_join_queue(text, text, text, uuid) to anon, authenticated;
