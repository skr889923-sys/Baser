begin;

-- Floor-plan percentages are relative to the top-left corner. Corridors are
-- drafting aids; they never create a live route or certify accessibility.
alter table public.floors
  add column if not exists map_revision integer not null default 0,
  add column if not exists map_corridors jsonb not null default '[]'::jsonb;

create or replace function public.save_indoor_map(
  floor_key uuid, expected_revision integer, image_url text, placements jsonb, corridors jsonb
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  floor_row public.floors%rowtype;
  item jsonb;
  pair jsonb;
  a uuid;
  b uuid;
  seen text[] := '{}';
  key text;
begin
  if not public.has_profile_role(array['super_admin','university_admin','building_manager']) then
    raise exception using errcode='42501', message='map editor required';
  end if;
  select * into floor_row from public.floors where id=floor_key for update;
  if not found or floor_row.map_revision is distinct from expected_revision then
    raise exception using errcode='PT409', message='floor changed';
  end if;
  if jsonb_typeof(placements) is distinct from 'array' or jsonb_typeof(corridors) is distinct from 'array'
    or jsonb_array_length(placements)>1000 or jsonb_array_length(corridors)>2000
    or (image_url is not null and (length(image_url)>2048 or image_url !~ '^https://[^[:space:]]+$')) then
    raise exception using errcode='22023', message='invalid plan';
  end if;
  perform 1 from public.navigation_points where floor_id=floor_key order by id for update;
  for item in select value from jsonb_array_elements(placements) loop
    if not ((item->'x' = 'null'::jsonb and item->'y' = 'null'::jsonb) or
       (jsonb_typeof(item->'x')='number' and jsonb_typeof(item->'y')='number'
        and (item->>'x')::numeric between 0 and 100 and (item->>'y')::numeric between 0 and 100)) is true then
      raise exception using errcode='22023', message='invalid coordinates';
    end if;
    update public.navigation_points set indoor_x=(item->>'x')::double precision,
      indoor_y=(item->>'y')::double precision, updated_at=clock_timestamp()
    where id=(item->>'id')::uuid and floor_id=floor_key and building_id=floor_row.building_id
      and updated_at=(item->>'version')::timestamptz;
    if not found then raise exception using errcode='PT409', message='point changed'; end if;
  end loop;
  for pair in select value from jsonb_array_elements(corridors) loop
    a:=(pair->>0)::uuid; b:=(pair->>1)::uuid;
    key:=least(a,b)::text || ':' || greatest(a,b)::text;
    if jsonb_typeof(pair)<>'array' or jsonb_array_length(pair)<>2 or a is null or b is null or a=b or key=any(seen)
      or (select count(*) from public.navigation_points where floor_id=floor_key and building_id=floor_row.building_id
          and id in (a,b) and indoor_x between 0 and 100 and indoor_y between 0 and 100) <> 2 then
      raise exception using errcode='22023', message='invalid corridor';
    end if;
    seen:=array_append(seen,key);
  end loop;
  update public.floors set map_image_url=image_url, map_corridors=corridors, map_revision=map_revision+1
    where id=floor_key returning map_revision into expected_revision;
  if not found then raise exception using errcode='42501', message='floor update denied'; end if;
  return expected_revision;
end $$;
revoke all on function public.save_indoor_map(uuid,integer,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_indoor_map(uuid,integer,text,jsonb,jsonb) to authenticated;

-- One anonymous, terminal observation per guidance leg. Do not store a location,
-- route, device, account, transcript, or persistent cross-trip identifier.
create schema if not exists baser_metrics;
revoke all on schema baser_metrics from public,anon,authenticated;
grant usage on schema baser_metrics to anon,authenticated;
create table if not exists baser_metrics.outcomes (
  receipt uuid primary key,
  recorded_day date not null default (now() at time zone 'UTC')::date,
  mode text not null check (mode in ('indoor','campus')),
  outcome text not null check (outcome in ('arrived','cancelled','location','availability')),
  seconds integer not null check (seconds between 0 and 86400),
  steps integer not null check (steps between 1 and 10000)
);
create index if not exists outcomes_by_day on baser_metrics.outcomes(recorded_day);
alter table baser_metrics.outcomes enable row level security;
revoke all on baser_metrics.outcomes from public,anon,authenticated;
grant insert(receipt,mode,outcome,seconds,steps) on baser_metrics.outcomes to anon,authenticated;
grant select on baser_metrics.outcomes to authenticated;
drop policy if exists record_outcome on baser_metrics.outcomes;
create policy record_outcome on baser_metrics.outcomes for insert to anon,authenticated
  with check(recorded_day=(now() at time zone 'UTC')::date);
drop policy if exists read_outcomes on baser_metrics.outcomes;
create policy read_outcomes on baser_metrics.outcomes for select to authenticated
  using(public.has_profile_role(array['super_admin','university_admin','support_agent']));

create or replace function public.record_journey(
  attempt_id uuid, journey_mode text, result text, elapsed_seconds integer, step_count integer
) returns void language sql security invoker set search_path='' as $$
  insert into baser_metrics.outcomes(receipt,mode,outcome,seconds,steps)
    values(attempt_id,journey_mode,result,elapsed_seconds,step_count) on conflict do nothing;
$$;
revoke all on function public.record_journey(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.record_journey(uuid,text,text,integer,integer) to anon,authenticated;

create or replace function public.journey_summary(period_days integer)
returns table(day date, mode text, arrived bigint, cancelled bigint, location bigint,
  availability bigint, arrival_seconds bigint, steps bigint)
language plpgsql stable security invoker set search_path='' as $$
begin
  if not public.has_profile_role(array['super_admin','university_admin','support_agent']) then
    raise exception using errcode='42501',message='analytics role required';
  end if;
  if period_days is null or period_days not in (7,30,90) then raise exception 'invalid period'; end if;
  return query select o.recorded_day,o.mode,
    count(*) filter(where o.outcome='arrived'),count(*) filter(where o.outcome='cancelled'),
    count(*) filter(where o.outcome='location'),count(*) filter(where o.outcome='availability'),
    coalesce(sum(o.seconds) filter(where o.outcome='arrived'),0),sum(o.steps)
    from baser_metrics.outcomes o
    where o.recorded_day between (now() at time zone 'UTC')::date-(period_days-1) and (now() at time zone 'UTC')::date
    group by o.recorded_day,o.mode order by o.recorded_day,o.mode;
end $$;
revoke all on function public.journey_summary(integer) from public,anon,authenticated;
grant execute on function public.journey_summary(integer) to authenticated;
commit;
