-- Own-account Realtime subscriptions use id=eq.<signed-in account id>.
-- Existing users SELECT policies remain unchanged; no additional read grants.
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
  and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='users') then
  alter publication supabase_realtime add table public.users;
 end if;
end $$;
