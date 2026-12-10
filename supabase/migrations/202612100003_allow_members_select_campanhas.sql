-- Ensure active campaign members (and creators) can SELECT their campaigns
-- without triggering infinite recursion between campanhas and campanha_membros RLS.

create or replace function public.eh_membro_da_campanha(p_campanha uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.campanha_membros m
    where m.campanha_id = p_campanha
      and m.user_id = auth.uid()
      and m.status = 'ATIVO'
  );
$$;

revoke all on function public.eh_membro_da_campanha(uuid) from public, anon;
grant execute on function public.eh_membro_da_campanha(uuid) to authenticated;

alter table public.campanhas enable row level security;

drop policy if exists "campanhas_select_membro_ativo" on public.campanhas;
create policy "campanhas_select_membro_ativo"
  on public.campanhas
  for select
  to authenticated
  using (
    created_by = auth.uid()
    or public.eh_membro_da_campanha(id)
  );
