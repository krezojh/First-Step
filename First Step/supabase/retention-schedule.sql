-- Operator deployment step, run once in the target Supabase project.
-- Requires pg_cron; the job purges expired archives daily at 03:15 UTC.
create extension if not exists pg_cron;
select cron.schedule('first-step-purge-withdrawn-accounts', '15 3 * * *',
  'select public.purge_expired_accounts();');
