-- Ensure active campaign members (and creators) can SELECT their campaigns.
alter table public.campanhas enable row level security;

drop policy if exists "campanhas_select_membro_ativo" on public.campanhas;
create policy "campanhas_select_membro_ativo"
  on public.campanhas
  for select
  to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1
      from public.campanha_membros membro
      where membro.campanha_id = campanhas.id
        and membro.user_id = auth.uid()
        and membro.status = 'ATIVO'
    )
  );
