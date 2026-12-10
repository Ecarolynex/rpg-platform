-- Allow authenticated players to find and join an active campaign by invite code
-- even when RLS restricts direct SELECT on public.campanhas to existing members.

create or replace function public.buscar_campanha_por_codigo(
  p_codigo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_codigo text := upper(trim(coalesce(p_codigo, '')));
  v_campanha public.campanhas%rowtype;
begin
  if v_usuario_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  if v_codigo = '' then
    raise exception 'Informe o código da campanha.';
  end if;

  select c.*
    into v_campanha
  from public.campanhas c
  where upper(trim(c.codigo_convite)) = v_codigo
    and upper(trim(coalesce(c.status, 'ATIVA'))) not in (
      'INATIVA',
      'ENCERRADA',
      'ARQUIVADA',
      'EXCLUIDA',
      'CANCELADA'
    )
  limit 1;

  if not found then
    return null;
  end if;

  return to_jsonb(v_campanha);
end;
$$;

create or replace function public.entrar_na_campanha_por_codigo(
  p_codigo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_codigo text := upper(trim(coalesce(p_codigo, '')));
  v_campanha public.campanhas%rowtype;
  v_membro_id uuid;
  v_membro_status text;
begin
  if v_usuario_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  if v_codigo = '' then
    raise exception 'Informe o código da campanha.';
  end if;

  select c.*
    into v_campanha
  from public.campanhas c
  where upper(trim(c.codigo_convite)) = v_codigo
    and upper(trim(coalesce(c.status, 'ATIVA'))) not in (
      'INATIVA',
      'ENCERRADA',
      'ARQUIVADA',
      'EXCLUIDA',
      'CANCELADA'
    )
  limit 1;

  if not found then
    raise exception 'Campanha não encontrada ou não está ativa.';
  end if;

  select m.id, m.status
    into v_membro_id, v_membro_status
  from public.campanha_membros m
  where m.campanha_id = v_campanha.id
    and m.user_id = v_usuario_id
  limit 1;

  if v_membro_id is not null then
    if upper(coalesce(v_membro_status, '')) <> 'ATIVO' then
      update public.campanha_membros
         set status = 'ATIVO'
       where id = v_membro_id;
    end if;
  else
    insert into public.campanha_membros (
      campanha_id,
      user_id,
      papel,
      status
    )
    values (
      v_campanha.id,
      v_usuario_id,
      'JOGADOR',
      'ATIVO'
    );
  end if;

  return to_jsonb(v_campanha);
end;
$$;

revoke all on function public.buscar_campanha_por_codigo(text) from public, anon;
grant execute on function public.buscar_campanha_por_codigo(text) to authenticated;

revoke all on function public.entrar_na_campanha_por_codigo(text) from public, anon;
grant execute on function public.entrar_na_campanha_por_codigo(text) to authenticated;
