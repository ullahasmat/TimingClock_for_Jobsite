-- ===========================================================================
-- Let HR actually remove someone.
--
-- `employees` had RLS enabled with select/insert/update policies but no DELETE
-- policy, so `delete from employees` matched zero rows and returned no error —
-- the removal looked like it worked and the person reappeared on reload.
--
-- Additive only — safe to run against a database with existing data.
-- ===========================================================================

-- HR can remove anyone in their own org except themselves. Blocking self-removal
-- here as well as in the UI keeps an org from losing its last HR account.
create policy "employees_delete_hr_only"
  on public.employees for delete
  using (
    org_id = public.current_org_id()
    and public.is_hr()
    and id <> public.current_employee_id()
  );

-- Deleting the employees row leaves the login in auth.users behind: the person can
-- still sign in (landing in a broken, profile-less state) and their email stays
-- taken. Only the service role can touch auth.users, so the remove-employee edge
-- function deletes the auth user and lets this cascade clean up the profile.
--
-- The FK already cascades (employees.user_id references auth.users on delete
-- cascade), as do punches, punch_corrections and employee_rate_history off
-- employees. Audit pointers (invitations.invited_by, punches.edited_by,
-- punch_corrections.reviewed_by) are on delete set null, so history survives the
-- person leaving.
