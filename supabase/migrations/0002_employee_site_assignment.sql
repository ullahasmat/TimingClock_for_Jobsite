-- ===========================================================================
-- Assign each employee (via their invitation) to a home job site.
--
-- Additive only — does not touch 0001's reset block, so it's safe to run
-- against a database that already has data.
-- ===========================================================================

alter table public.employees
  add column if not exists site_id uuid references public.locations (id) on delete set null;

alter table public.invitations
  add column if not exists site_id uuid references public.locations (id) on delete set null;

create index if not exists employees_site_id_idx on public.employees (site_id);

-- Re-create the signup trigger function so the invite-acceptance path also
-- copies site_id onto the new employees row. Everything else is unchanged
-- from 0001.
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
    select * into invite
      from public.invitations
     where lower(email) = lower(new.email)
       and accepted_at is null
     order by created_at desc
     limit 1;
  end if;

  if invite.id is not null then
    insert into public.employees (user_id, org_id, name, department, role, hourly_rate, site_id)
    values (
      new.id,
      invite.org_id,
      coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), invite.name, new.email),
      coalesce(nullif(btrim(new.raw_user_meta_data ->> 'department'), ''), invite.department),
      invite.role,
      invite.hourly_rate,
      invite.site_id
    )
    on conflict (user_id) do nothing;

    update public.invitations
       set accepted_at = now(),
           email = coalesce(email, new.email)
     where id = invite.id;

    return new;
  end if;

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
