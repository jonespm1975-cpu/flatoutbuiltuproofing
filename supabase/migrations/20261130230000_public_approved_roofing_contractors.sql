-- Expose only approved contractor directory fields. Never expose applicant email or user_id.
create or replace function public.get_approved_roofing_contractors()
returns table (
  id uuid,
  company text,
  services text,
  coverage text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.id, r.company, r.services, r.coverage
  from public.roofing_partner_registrations as r
  where r.approved is true
  order by r.company asc;
$$;

revoke all on function public.get_approved_roofing_contractors() from public;
grant execute on function public.get_approved_roofing_contractors() to anon, authenticated;
