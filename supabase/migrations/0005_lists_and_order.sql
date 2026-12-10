-- Lists of savings, and a manual order shared by the household.
-- Safe on a live database: only adds; no data is changed or removed. Re-runnable.

create table if not exists public.saving_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household_id() references public.households (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  sort_index integer,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- target of the composite foreign key below
  unique (id, household_id)
);
create index if not exists saving_lists_household_idx on public.saving_lists (household_id);

alter table public.saving_lists enable row level security;
revoke all on public.saving_lists from anon, authenticated;
grant select, insert, update, delete on public.saving_lists to authenticated;

drop policy if exists saving_lists_select on public.saving_lists;
drop policy if exists saving_lists_insert on public.saving_lists;
drop policy if exists saving_lists_update on public.saving_lists;
drop policy if exists saving_lists_delete on public.saving_lists;
create policy saving_lists_select on public.saving_lists
  for select to authenticated
  using (household_id = public.my_household_id());
create policy saving_lists_insert on public.saving_lists
  for insert to authenticated
  with check (household_id = public.my_household_id());
create policy saving_lists_update on public.saving_lists
  for update to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy saving_lists_delete on public.saving_lists
  for delete to authenticated
  using (household_id = public.my_household_id());

alter table public.savings
  add column if not exists list_id uuid,
  add column if not exists sort_index integer;

-- Composite: a saving can only point to a list of its own household.
-- Deleting a list keeps its savings and only clears list_id.
alter table public.savings drop constraint if exists savings_list_fk;
alter table public.savings
  add constraint savings_list_fk foreign key (list_id, household_id)
  references public.saving_lists (id, household_id) on delete set null (list_id);
create index if not exists savings_list_idx on public.savings (list_id);

-- A saving that changes list goes to the end of the new one (also when its list is deleted).
create or replace function public.reset_sort_on_list_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.list_id is distinct from old.list_id then new.sort_index := null; end if;
  return new;
end;
$$;
drop trigger if exists savings_reset_sort on public.savings;
create trigger savings_reset_sort
  before update on public.savings
  for each row execute function public.reset_sort_on_list_change();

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

-- Moves a saving into a list (null = no list), before another saving (null = at the end).
-- Security invoker: row level security applies. One lock per household, so two phones
-- reordering at once can't interleave.
create or replace function public.place_saving(p_saving_id uuid, p_list_id uuid, p_before_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_hid uuid := public.my_household_id();
begin
  if v_hid is null then raise exception 'NOT_IN_HOUSEHOLD'; end if;
  perform pg_advisory_xact_lock(hashtextextended('order:' || v_hid::text, 0));

  if p_list_id is not null
     and not exists (select 1 from public.saving_lists where id = p_list_id and household_id = v_hid) then
    raise exception 'LIST_NOT_FOUND';
  end if;
  update public.savings set list_id = p_list_id where id = p_saving_id and household_id = v_hid;
  if not found then raise exception 'NOT_FOUND'; end if;

  with others as (
    select id, row_number() over (order by sort_index nulls last, created_at, id) as rn
      from public.savings
     where household_id = v_hid and list_id is not distinct from p_list_id and id <> p_saving_id
  ),
  target as (
    select coalesce((select rn from others where id = p_before_id), (select count(*) + 1 from others)) as slot
  ),
  placed as (
    select o.id, case when o.rn >= t.slot then o.rn + 1 else o.rn end as idx from others o cross join target t
    union all
    select p_saving_id, t.slot from target t
  )
  update public.savings s set sort_index = p.idx
    from placed p
   where s.id = p.id and s.sort_index is distinct from p.idx;
end;
$$;

-- Swaps a list with its neighbour above or below.
create or replace function public.move_list(p_list_id uuid, p_up boolean)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_hid uuid := public.my_household_id();
  v_from bigint;
  v_to bigint;
begin
  if v_hid is null then raise exception 'NOT_IN_HOUSEHOLD'; end if;
  perform pg_advisory_xact_lock(hashtextextended('order:' || v_hid::text, 0));

  select rn into v_from
    from (
      select id, row_number() over (order by sort_index nulls last, created_at, id) as rn
        from public.saving_lists where household_id = v_hid
    ) o
   where o.id = p_list_id;
  if v_from is null then raise exception 'LIST_NOT_FOUND'; end if;
  v_to := case when p_up then v_from - 1 else v_from + 1 end;
  if v_to < 1 or v_to > (select count(*) from public.saving_lists where household_id = v_hid) then return; end if;

  update public.saving_lists l
     set sort_index = case o.rn when v_from then v_to when v_to then v_from else o.rn end
    from (
      select id, row_number() over (order by sort_index nulls last, created_at, id) as rn
        from public.saving_lists where household_id = v_hid
    ) o
   where l.id = o.id;
end;
$$;

revoke execute on function public.place_saving(uuid, uuid, uuid), public.move_list(uuid, boolean) from public, anon;
grant execute on function public.place_saving(uuid, uuid, uuid), public.move_list(uuid, boolean) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'saving_lists'
  ) then
    alter publication supabase_realtime add table public.saving_lists;
  end if;
end;
$$;
