-- Money market funds: estimated value growth from a yearly rate the user enters.
-- Safe on a live database: only adds; no data is changed or removed. Re-runnable.

alter table public.savings
  add column if not exists est_annual_pct numeric(4, 2),
  add column if not exists est_from date;

alter table public.savings drop constraint if exists savings_est_pct_range;
alter table public.savings drop constraint if exists savings_est_both_or_none;
alter table public.savings
  add constraint savings_est_pct_range check (est_annual_pct is null or (est_annual_pct > 0 and est_annual_pct <= 20)),
  add constraint savings_est_both_or_none check ((est_annual_pct is null) = (est_from is null));

-- The view lists s.*, so it must be recreated to expose the new columns.
drop view if exists public.savings_with_balance;
create view public.savings_with_balance
with (security_invoker = true) as
select
  s.*,
  coalesce((
    select sum(case when t.kind::text in ('withdrawal', 'loss') then -t.amount_agorot else t.amount_agorot end)
      from public.transactions t
     where t.saving_id = s.id
  ), 0)::bigint as balance_agorot,
  coalesce((
    select sum(case when t.kind::text = 'loss' then -t.amount_agorot else t.amount_agorot end)
      from public.transactions t
     where t.saving_id = s.id and t.kind::text in ('gain', 'loss')
  ), 0)::bigint as gains_agorot
from public.savings s;

grant select on public.savings_with_balance to authenticated;

-- Records an estimated gain. p_from and p_balance are what the suggestion was computed from:
-- if a revaluation, deposit or the same tap on another phone got there first, they no longer
-- match and nothing is written. The gain itself becomes the next starting point.
create or replace function public.apply_estimate(
  p_saving_id uuid,
  p_from date,
  p_balance bigint,
  p_amount bigint,
  p_on date,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_est_from date;
  v_last_reval date;
  v_balance bigint;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select est_from into v_est_from
    from public.savings
   where id = p_saving_id and household_id = public.my_household_id()
   for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  select
    max(occurred_on) filter (where kind::text in ('gain', 'loss')),
    coalesce(sum(case when kind::text in ('withdrawal', 'loss') then -amount_agorot else amount_agorot end), 0)
    into v_last_reval, v_balance
    from public.transactions
   where saving_id = p_saving_id;

  if v_est_from is null
     or greatest(v_est_from, v_last_reval) is distinct from p_from
     or v_balance is distinct from p_balance then
    raise exception 'ESTIMATE_STALE';
  end if;
  if p_on is null or p_on <= p_from then raise exception 'INVALID_DATE'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;

  insert into public.transactions (saving_id, kind, amount_agorot, occurred_on, note, created_by)
  values (p_saving_id, 'gain', p_amount, p_on, nullif(trim(coalesce(p_note, '')), ''), v_uid);
end;
$$;

revoke execute on function public.apply_estimate(uuid, date, bigint, bigint, date, text) from public, anon;
grant execute on function public.apply_estimate(uuid, date, bigint, bigint, date, text) to authenticated;
