-- Phase V (T-3187, D108): monthly restore drill. Run once, on xnk-test ONLY (production refuses the route anyway).
-- Needs cron.sql first (xnk_cron_secret + xnk_engine_url in Vault) and, per coach to drill, Vault
-- xnk_move_<coach> = {"exec": "...", "secret": "..."} (the same entry the coach's production move uses).
-- Days 1–3 of every month, every 10 minutes: the engine starts the drill from 09:00 WIB, continues a staged copy on
-- the next calls and does nothing once this month's drill is done (adapters/drill.js).
create or replace function public.xnk_cron_drill() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s text; base text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'xnk_cron_secret';
  select decrypted_secret into base from vault.decrypted_secrets where name = 'xnk_engine_url';
  if s is null or base is null then return 0; end if;
  perform net.http_post(base || '_drill', '{}'::jsonb, '{}'::jsonb,
    jsonb_build_object('Content-Type', 'application/json', 'x-xnk-cron', s), 150000);
  return 1;
end $$;
revoke execute on function public.xnk_cron_drill() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'xnk-drill') then perform cron.unschedule('xnk-drill'); end if;
  perform cron.schedule('xnk-drill', '*/10 * 1-3 * *', 'select public.xnk_cron_drill()');
end $$;
