alter table public.bestiario
  add column if not exists categoria_tipo text,
  add column if not exists faixa_nd text,
  add column if not exists bioma text,
  add column if not exists localizacao_faccao text;
