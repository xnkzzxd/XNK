-- Phase V (T-3121): timed jobs for the new engine. Apps Script ran each coach's time-driven triggers; here one
-- pg_cron job every 5 minutes posts .../xnk-engine/<tenant>/_tick for every coach that has triggers, and the engine
-- runs the ones that are due (adapters/cron.js: runReminderTick hourly, runWarmTick 15 min, runPushTick 10 min,
-- daily / weekly emails at their WIB hour).
-- Secrets: the cron secret is made here, inside the database, and kept in Supabase Vault; the edge function reads it
-- from Vault too, so it never appears in code, chat or logs. The engine URL is not secret but also lives in Vault so
-- this file is the same for every project.
-- Run once per project (needs pg_cron, pg_net, vault). Set the URL first:
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/xnk-engine/', 'xnk_engine_url');
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'xnk_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'xnk_cron_secret');
  end if;
end $$;

create or replace function public.xnk_cron_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s text; base text; n integer := 0; t record;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'xnk_cron_secret';
  select decrypted_secret into base from vault.decrypted_secrets where name = 'xnk_engine_url';
  if s is null or base is null then return 0; end if;
  -- coaches with triggers, or with Web Push on (the tick also sends waiting pushes, T-3122)
  for t in select st.tenant_id from public.tenant_state st
           where jsonb_array_length(st.triggers) > 0
              or exists (select 1 from public.props p where p.tenant_id = st.tenant_id and p.key = 'PUSH_VAPID_PUBLIC' and p.value <> '')
           order by st.tenant_id loop
    perform net.http_post(base || t.tenant_id || '/_tick', '{}'::jsonb, '{}'::jsonb,
      jsonb_build_object('Content-Type', 'application/json', 'x-xnk-cron', s), 120000);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.xnk_cron_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'xnk-tick') then perform cron.unschedule('xnk-tick'); end if;
  perform cron.schedule('xnk-tick', '*/5 * * * *', 'select public.xnk_cron_tick()');
end $$;
