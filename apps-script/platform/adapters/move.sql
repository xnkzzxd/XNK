-- Phase V (T-3140): one coach's move from the SQL editor, the same on xnk-test (dry run) and xnk-prod (move night).
-- Needs cron.sql first (Vault xnk_cron_secret + xnk_engine_url) and Vault xnk_move_<coach> = {"exec", "secret"}.
-- Runbook: docs/platform/HubMove.md. Answers land in net._http_response (id = the number this returns).
create or replace function public.xnk_move_call(tenant text, route text, body jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  s text; base text;
begin
  if tenant !~ '^[a-z0-9-]{2,40}$' or route not in ('_cutover', '_import', '_files') then raise exception 'bad tenant or route'; end if;
  select decrypted_secret into s from vault.decrypted_secrets where name = 'xnk_cron_secret';
  select decrypted_secret into base from vault.decrypted_secrets where name = 'xnk_engine_url';
  if s is null or base is null then raise exception 'cron.sql first'; end if;
  return net.http_post(base || tenant || '/' || route, body, '{}'::jsonb,
    jsonb_build_object('Content-Type', 'application/json', 'x-xnk-cron', s), 150000);
end $$;
revoke execute on function public.xnk_move_call(text, text, jsonb) from public, anon, authenticated;

-- Examples (replace claudia; times in UTC):
--   dry run now (xnk-test):   select public.xnk_move_call('claudia', '_cutover', '{"start": true, "dry": true, "at": "2026-12-13T05:00:00Z", "site": "https://app.xnkcoach.id/claudia", "owner": "<coach Google account>"}');
--   move night (xnk-prod):    select public.xnk_move_call('claudia', '_cutover', '{"start": true, "at": "2026-12-20T16:00:00Z", "min": 30, "to": "https://app.xnkcoach.id/claudia/klien/", "site": "https://app.xnkcoach.id/claudia", "owner": "<coach Google account>"}');
--   run it every minute:      select cron.schedule('xnk-cutover-claudia', '* * * * *', $c$select public.xnk_move_call('claudia', '_cutover')$c$);
--   where it stands:          select value::jsonb -> 'step', value::jsonb -> 'done', value::jsonb -> 'error' from public.props where tenant_id = 'claudia' and key = 'XNK_CUTOVER';
--   stop the job when done:   select cron.unschedule('xnk-cutover-claudia');
