-- ===========================================================================
-- Pay marks — HR ticks off a week as paid, and the employee sees the same tick
-- on their own timecard for that week.
--
-- One row per employee per week; the row's existence *is* the mark, so
-- unmarking is a delete. Weeks are Monday-start dates, matching startOfWeek()
-- in src/lib/time.js.
--
-- Additive only — safe to run against a database with existing data.
-- ===========================================================================

create table public.pay_marks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  week_start date not null,
  marked_by uuid references public.employees (id) on delete set null,
  marked_at timestamptz not null default now(),
  unique (employee_id, week_start)
);

create index pay_marks_org_week_idx on public.pay_marks (org_id, week_start);

alter table public.pay_marks enable row level security;

-- The employee sees their own marks; HR sees every mark in the org. Same read
-- shape as employees/punches, so neither side can look across orgs.
create policy "pay_marks_select_own_or_hr"
  on public.pay_marks for select
  using (
    org_id = public.current_org_id()
    and (employee_id = public.current_employee_id() or public.is_hr())
  );

-- Marking and unmarking is HR-only. Employees can read the tick, never set it.
create policy "pay_marks_insert_hr"
  on public.pay_marks for insert
  with check (org_id = public.current_org_id() and public.is_hr());

create policy "pay_marks_delete_hr"
  on public.pay_marks for delete
  using (org_id = public.current_org_id() and public.is_hr());

-- org_id and marked_by come from the session, not the client payload, so a
-- crafted insert can't attribute a mark to another org or another person.
create or replace function public.set_pay_mark_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.org_id := public.current_org_id();
  new.marked_by := public.current_employee_id();
  return new;
end;
$$;

create trigger pay_marks_set_org
  before insert on public.pay_marks
  for each row execute function public.set_pay_mark_org();
