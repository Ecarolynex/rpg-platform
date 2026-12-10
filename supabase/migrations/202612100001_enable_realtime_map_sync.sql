-- Ensure map tables broadcast full row data on Supabase Realtime postgres_changes.
alter table public.mapa_marcadores replica identity full;
alter table public.mapas replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.mapa_marcadores;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.mapas;
exception when duplicate_object then null;
end $$;
