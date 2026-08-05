-- ===========================================================================
-- Timeclock — complete schema, in one file.
--
-- Supersedes the old 0001–0004. Run this once against a Supabase project.
--
-- ⚠️  DESTRUCTIVE. The reset block below drops every Timeclock table and every
--     row in them. It is written to be re-runnable from scratch, not to preserve
--     anything. If you have data you care about, export it first.
--
-- Multi-tenant: many independent businesses ("organizations"), each with its own
-- people, job sites, and punches. Two roles:
--   employee — clocks in/out, sees only their own timecard
--   hr       — administers people, timesheets, job sites; does not clock in
--
-- The security property that everything else rests on: a user can never choose
-- their own organization or role. Both come from either an invitation row that
-- only HR of that org could have created, or from a brand-new organization. Neither
-- is ever read from client-supplied signup metadata.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 0. Reset
-- ---------------------------------------------------------------------------

drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.punch_corrections cascade;
drop table if exists public.punches cascade;
drop table if exists public.invitations cascade;
drop table if exists public.locations cascade;
drop table if exists public.employees cascade;
drop table if exists public.organizations cascade;

drop function if exists public.handle_new_user() cascade;
drop function if exists public.is_manager() cascade;
drop function if exists public.is_hr() cascade;
drop function if exists public.current_org_id() cascade;
drop function if exists public.current_employee_id() cascade;
drop function if exists public.set_punch_org() cascade;
drop function if exists public.set_correction_org() cascade;
drop function if exists public.generate_invite_code() cascade;
drop function if exists public.check_invite_code(text) cascade;
drop function if exists public.review_punch_correction(uuid, boolean, text) cascade;

-- Login accounts live in auth.users, which the drops above do NOT touch. Any existing
-- account would survive with no profile row and be locked out of the app — and it
-- can't sign up again, because the email is taken. Clearing them gives a true clean
-- slate. DELETE THIS LINE if anything else shares this Supabase project.
delete from auth.users;


-- ---------------------------------------------------------------------------
-- 1. Extensions
-- ---------------------------------------------------------------------------

-- Supabase pre-installs pgcrypto into the `extensions` schema; this is a no-op there.
create extension if not exists "pgcrypto";


-- ---------------------------------------------------------------------------
-- 2. Invitation codes
-- ---------------------------------------------------------------------------

-- Defined before the tables because invitations.code defaults to it.
--
-- Cryptographically random (pgcrypto's gen_random_bytes, not random()), from an
-- alphabet with no 0/O/1/I/L so a code read aloud or copied off a note can't be
-- mistyped. search_path must include `extensions`: that's where Supabase keeps
-- pgcrypto, and a public-only path can't see gen_random_bytes.
create or replace function public.generate_invite_code()
returns text
language sql
volatile
set search_path = public, extensions
as $$
  select string_agg(
    substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (get_byte(bytes, idx) % 31) + 1, 1),
    ''
  )
  from (select gen_random_bytes(10) as bytes) s,
       generate_series(0, 9) as idx;
$$;


-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete cascade,
  name text not null,
  department text,
  hourly_rate numeric(10, 2) not null default 0,
  role text not null default 'employee' check (role in ('employee', 'hr')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index employees_org_id_idx on public.employees (org_id);

-- Job sites. A punch is attributed to the nearest active site it falls inside.
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  address text,
  lat double precision not null,
  lng double precision not null,
  radius_m integer not null default 150 check (radius_m > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index locations_org_id_idx on public.locations (org_id);

-- HR issues a code; the employee types it at signup. This row is what makes org
-- membership unforgeable — the signup trigger reads role and org from here.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default public.generate_invite_code(),
  email text,
  name text,
  department text,
  role text not null default 'employee' check (role in ('employee', 'hr')),
  hourly_rate numeric(10, 2) not null default 0,
  -- set null, not the default no-action: these audit pointers must never be the reason a
  -- person can't be deleted. Deleting an auth user cascades to their employees row, and a
  -- restricting reference here would abort that whole chain — which in practice means the
  -- HR account, the one that creates invitations and edits punches, can never be removed.
  -- The invitation itself survives; only the record of who sent it is lost.
  invited_by uuid references public.employees (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create unique index invitations_code_idx on public.invitations (upper(code));
create unique index invitations_pending_email_idx
  on public.invitations (org_id, lower(email))
  where accepted_at is null and email is not null;

create table public.punches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  break_minutes integer not null default 0,
  in_lat double precision,
  in_lng double precision,
  in_address text,
  in_location_id uuid references public.locations (id) on delete set null,
  in_offsite boolean not null default false,
  out_lat double precision,
  out_lng double precision,
  out_address text,
  out_location_id uuid references public.locations (id) on delete set null,
  out_offsite boolean not null default false,
  edited_by uuid references public.employees (id) on delete set null,
  edit_reason text,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create index punches_employee_id_idx on public.punches (employee_id);
create index punches_clock_in_idx on public.punches (clock_in);
create index punches_org_id_idx on public.punches (org_id);

-- An employee asks for a punch to be fixed and says why; HR approves or declines
-- and says why. A null punch_id means "I never clocked in at all".
create table public.punch_corrections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  punch_id uuid references public.punches (id) on delete cascade,

  requested_clock_in timestamptz,
  requested_clock_out timestamptz,
  requested_break_minutes integer check (requested_break_minutes is null or requested_break_minutes >= 0),

  reason text not null check (btrim(reason) <> ''),

  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  review_note text,
  reviewed_by uuid references public.employees (id) on delete set null,
  reviewed_at timestamptz,

  created_at timestamptz not null default now(),

  constraint punch_corrections_new_punch_needs_start
    check (punch_id is not null or requested_clock_in is not null)
);

create index punch_corrections_org_status_idx on public.punch_corrections (org_id, status);
create index punch_corrections_employee_idx on public.punch_corrections (employee_id);


-- ---------------------------------------------------------------------------
-- 4. Helper functions
--
-- All security definer, which is what lets them read `employees` with RLS bypassed —
-- and also what keeps the policies below from recursing infinitely through the very
-- table they protect.
-- ---------------------------------------------------------------------------

create or replace function public.is_hr()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.employees
    where user_id = auth.uid() and role = 'hr'
  );
$$;

create or replace function public.current_employee_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from public.employees where user_id = auth.uid();
$$;

create or replace function public.current_org_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select org_id from public.employees where user_id = auth.uid();
$$;

-- Lets the signup form validate a code before calling signUp, so a typo produces a
-- clear message instead of the opaque "Database error saving new user" that GoTrue
-- returns when a trigger raises. Readable by anon on purpose — you must already hold
-- a valid code, and seeing which business you're joining is the point. Returns nothing
-- at all for an unknown code, so it can't be used to enumerate businesses.
create or replace function public.check_invite_code(code text)
returns table (org_name text, invited_role text, invitee_name text)
language sql
security definer
set search_path = public
stable
as $$
  select o.name, i.role, i.name
    from public.invitations i
    join public.organizations o on o.id = i.org_id
   where upper(i.code) = upper(btrim(check_invite_code.code))
     and i.accepted_at is null
   limit 1;
$$;

revoke all on function public.check_invite_code(text) from public;
grant execute on function public.check_invite_code(text) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- 5. Derived org_id
--
-- org_id on punches and corrections is denormalized so the policies stay simple.
-- These triggers derive it from the employee rather than trusting the client. RLS
-- WITH CHECK runs after BEFORE-triggers, so the value checked is the one set here.
-- ---------------------------------------------------------------------------

create or replace function public.set_punch_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select org_id into new.org_id from public.employees where id = new.employee_id;
  return new;
end;
$$;

create trigger punches_set_org
  before insert or update of employee_id on public.punches
  for each row execute function public.set_punch_org();

create or replace function public.set_correction_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select org_id into new.org_id from public.employees where id = new.employee_id;
  return new;
end;
$$;

create trigger punch_corrections_set_org
  before insert on public.punch_corrections
  for each row execute function public.set_correction_org();


-- ---------------------------------------------------------------------------
-- 6. Signup
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.invitations%rowtype;
  supplied_code text;
  target_org_id uuid;
  new_org_name text;
begin
  supplied_code := nullif(btrim(new.raw_user_meta_data ->> 'invite_code'), '');

  -- Path 1: an invitation code. The code is a bearer secret, but it only ever grants
  -- what HR already wrote on the invitation row — the org, the role, and the pay rate.
  if supplied_code is not null then
    select * into invite
      from public.invitations
     where upper(code) = upper(supplied_code)
       and accepted_at is null
     limit 1;

    if not found then
      raise exception 'That invitation code is not valid or has already been used';
    end if;
  else
    -- Path 2: an invitation addressed to this email.
    select * into invite
      from public.invitations
     where lower(email) = lower(new.email)
       and accepted_at is null
     order by created_at desc
     limit 1;
  end if;

  if invite.id is not null then
    insert into public.employees (user_id, org_id, name, department, role, hourly_rate)
    values (
      new.id,
      invite.org_id,
      coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), invite.name, new.email),
      coalesce(nullif(btrim(new.raw_user_meta_data ->> 'department'), ''), invite.department),
      invite.role,
      invite.hourly_rate
    )
    on conflict (user_id) do nothing;

    update public.invitations
       set accepted_at = now(),
           email = coalesce(email, new.email)
     where id = invite.id;

    return new;
  end if;

  -- Path 3: starting a brand-new business, and the signer is its HR.
  --
  -- This requires an explicit business name. Falling back to naming the org after the
  -- signer would mean an employee who mistyped or forgot their code lands in a private
  -- business of their own instead of being told the code was wrong — a silent failure
  -- that looks like success. Joining a team must go through a code, always.
  new_org_name := nullif(btrim(new.raw_user_meta_data ->> 'org_name'), '');
  if new_org_name is null then
    raise exception
      'An invitation code is required to join a team. To start a new business instead, enter a business name.';
  end if;

  insert into public.organizations (name) values (new_org_name) returning id into target_org_id;

  insert into public.employees (user_id, org_id, name, department, role)
  values (
    new.id,
    target_org_id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), new.email),
    nullif(btrim(new.raw_user_meta_data ->> 'department'), ''),
    'hr'
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ---------------------------------------------------------------------------
-- 7. Correction review
--
-- One function rather than client-side writes, so that editing the punch and closing
-- the request can't come apart half-done, and so an employee can never mark their own
-- request approved (punch_corrections has no UPDATE policy at all).
-- ---------------------------------------------------------------------------

create or replace function public.review_punch_correction(
  request_id uuid,
  approve boolean,
  note text
)
returns public.punch_corrections
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.punch_corrections%rowtype;
  reviewer_id uuid;
  target_punch_id uuid;
  trimmed_note text := btrim(coalesce(note, ''));
begin
  if not public.is_hr() then
    raise exception 'Only HR can review correction requests';
  end if;

  if trimmed_note = '' then
    raise exception 'A reason for the decision is required';
  end if;

  select * into req
    from public.punch_corrections
   where id = request_id
     and org_id = public.current_org_id();

  if not found then
    raise exception 'Correction request not found';
  end if;

  if req.status <> 'pending' then
    raise exception 'This request has already been %', req.status;
  end if;

  reviewer_id := public.current_employee_id();

  if approve then
    if req.punch_id is null then
      insert into public.punches (
        employee_id, clock_in, clock_out, break_minutes,
        edited_by, edit_reason, edited_at
      )
      values (
        req.employee_id,
        req.requested_clock_in,
        req.requested_clock_out,
        coalesce(req.requested_break_minutes, 0),
        reviewer_id,
        'Correction approved: ' || trimmed_note,
        now()
      )
      returning id into target_punch_id;
    else
      update public.punches
         set clock_in = coalesce(req.requested_clock_in, clock_in),
             clock_out = coalesce(req.requested_clock_out, clock_out),
             break_minutes = coalesce(req.requested_break_minutes, break_minutes),
             edited_by = reviewer_id,
             edit_reason = 'Correction approved: ' || trimmed_note,
             edited_at = now()
       where id = req.punch_id;
      target_punch_id := req.punch_id;
    end if;
  end if;

  update public.punch_corrections
     set status = case when approve then 'approved' else 'declined' end,
         review_note = trimmed_note,
         reviewed_by = reviewer_id,
         reviewed_at = now(),
         punch_id = coalesce(punch_id, target_punch_id)
   where id = req.id
  returning * into req;

  return req;
end;
$$;

revoke all on function public.review_punch_correction(uuid, boolean, text) from public;
grant execute on function public.review_punch_correction(uuid, boolean, text) to authenticated;


-- ---------------------------------------------------------------------------
-- 8. Row Level Security
--
-- Every policy is scoped to the caller's organization. Two businesses sharing this
-- database can never see each other's rows.
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.employees enable row level security;
alter table public.locations enable row level security;
alter table public.invitations enable row level security;
alter table public.punches enable row level security;
alter table public.punch_corrections enable row level security;

-- Organizations. No INSERT policy on purpose: new businesses are created only by the
-- signup trigger, which runs as owner.
create policy "organizations_select_own"
  on public.organizations for select
  using (id = public.current_org_id());

create policy "organizations_update_hr"
  on public.organizations for update
  using (id = public.current_org_id() and public.is_hr())
  with check (id = public.current_org_id() and public.is_hr());

-- Employees: your own profile, or all of them if you're HR.
create policy "employees_select_own_or_hr"
  on public.employees for select
  using (org_id = public.current_org_id() and (user_id = auth.uid() or public.is_hr()));

create policy "employees_update_hr_only"
  on public.employees for update
  using (org_id = public.current_org_id() and public.is_hr())
  with check (org_id = public.current_org_id() and public.is_hr());

create policy "employees_insert_hr_only"
  on public.employees for insert
  with check (org_id = public.current_org_id() and public.is_hr());

-- Locations: everyone in the org reads them (the clock needs them); HR edits.
create policy "locations_select_org"
  on public.locations for select
  using (org_id = public.current_org_id());

create policy "locations_write_hr"
  on public.locations for all
  using (org_id = public.current_org_id() and public.is_hr())
  with check (org_id = public.current_org_id() and public.is_hr());

-- Invitations: HR only, and only within their own org.
create policy "invitations_select_hr"
  on public.invitations for select
  using (org_id = public.current_org_id() and public.is_hr());

create policy "invitations_insert_hr"
  on public.invitations for insert
  with check (org_id = public.current_org_id() and public.is_hr());

create policy "invitations_delete_hr"
  on public.invitations for delete
  using (org_id = public.current_org_id() and public.is_hr());

-- Punches: your own, or the whole org if you're HR.
create policy "punches_select_own_or_hr"
  on public.punches for select
  using (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  );

create policy "punches_insert_own_or_hr"
  on public.punches for insert
  with check (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  );

create policy "punches_update_own_or_hr"
  on public.punches for update
  using (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  )
  with check (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  );

-- Correction requests.
create policy "corrections_select_own_or_hr"
  on public.punch_corrections for select
  using (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  );

-- Raise a request only for yourself, and only as pending. The review columns are
-- pinned to null here so a crafted insert can't arrive pre-approved.
create policy "corrections_insert_own"
  on public.punch_corrections for insert
  with check (
    employee_id = public.current_employee_id()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and review_note is null
  );

-- Withdraw your own while it's still pending; HR can clear any.
create policy "corrections_delete_own_pending"
  on public.punch_corrections for delete
  using (
    org_id = public.current_org_id()
    and (
      (employee_id = public.current_employee_id() and status = 'pending')
      or public.is_hr()
    )
  );

-- Deliberately no UPDATE policy on punch_corrections. Approving and declining happen
-- only through review_punch_correction(), which runs as owner and checks HR status
-- itself — so no client can move a request's status directly.
