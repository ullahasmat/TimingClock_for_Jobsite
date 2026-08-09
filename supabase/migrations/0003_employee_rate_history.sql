-- ===========================================================================
-- Track hourly-rate changes over time so HR can see what an employee's rate
-- was in the past, not just what it is now.
--
-- Additive only — safe to run against a database with existing data.
-- ===========================================================================

create table public.employee_rate_history (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  hourly_rate numeric(10, 2) not null,
  changed_by uuid references public.employees (id) on delete set null,
  changed_at timestamptz not null default now()
);

create index employee_rate_history_employee_id_idx on public.employee_rate_history (employee_id, changed_at desc);
create index employee_rate_history_org_id_idx on public.employee_rate_history (org_id);

alter table public.employee_rate_history enable row level security;

create policy "employee_rate_history_select_hr"
  on public.employee_rate_history for select
  using (org_id = public.current_org_id() and public.is_hr());

-- One row per rate: the initial rate on hire (insert), and one every time HR
-- changes it (update). changed_by is null for the initial row when it's set
-- by the signup trigger rather than an authenticated HR session.
create or replace function public.log_employee_rate_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.employee_rate_history (org_id, employee_id, hourly_rate, changed_by)
    values (new.org_id, new.id, new.hourly_rate, public.current_employee_id());
  elsif tg_op = 'UPDATE' and new.hourly_rate is distinct from old.hourly_rate then
    insert into public.employee_rate_history (org_id, employee_id, hourly_rate, changed_by)
    values (new.org_id, new.id, new.hourly_rate, public.current_employee_id());
  end if;
  return new;
end;
$$;

create trigger employees_log_rate_change
  after insert or update of hourly_rate on public.employees
  for each row execute function public.log_employee_rate_change();

-- Backfill one history row for every employee who already exists, dated to
-- their signup, so the log isn't empty for people hired before this migration.
insert into public.employee_rate_history (org_id, employee_id, hourly_rate, changed_at)
select org_id, id, hourly_rate, created_at
from public.employees
where not exists (
  select 1 from public.employee_rate_history where employee_id = employees.id
);
