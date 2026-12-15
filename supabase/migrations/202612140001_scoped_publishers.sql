-- Forward migration. Keep the original league publisher working during cutover. Existing snapshots remain readable.
begin;
create schema football_private;
revoke all on schema football_private from public, anon, authenticated, service_role;
create table football_private.publishers (
  league_id bigint primary key check (league_id > 0),
  active_season integer not null check (active_season between 2000 and 2200),
  token_hash bytea unique check (octet_length(token_hash) = 32),
  enabled boolean not null default false,
  check (not enabled or token_hash is not null)
);
alter table football_private.publishers enable row level security;
alter table public.football_live_snapshots enable row level security;
revoke all on football_private.publishers from public, anon, authenticated, service_role;
insert into football_private.publishers (league_id, active_season)
  select league_id, max(season) from public.football_live_snapshots group by league_id;

alter table public.football_live_snapshots
  drop constraint football_live_snapshots_league_id_check,
  drop constraint football_live_snapshots_season_check,
  add check (season between 2000 and 2200),
  add foreign key (league_id) references football_private.publishers(league_id);
revoke insert, update, delete, truncate on public.football_live_snapshots
  from public, anon, authenticated, service_role;
-- Retain the original ID-restricted RPC for the old deployment during rollout.
-- Only service_role may call it. Never grant that role to additional sites.
alter function public.publish_football_snapshot(jsonb,text) security definer;
revoke all on function public.publish_football_snapshot(jsonb,text) from public, anon, authenticated;
grant execute on function public.publish_football_snapshot(jsonb,text) to service_role;

create function public.publish_football_snapshot(p_snapshot jsonb, p_generation text, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_league bigint;
  v_old public.football_live_snapshots%rowtype;
  v_source timestamptz;
  v_week integer;
  v_season integer;
begin
  -- Look up the authorizing league before parsing any snapshot fields.
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Publisher not authorized';
  end if;
  select league_id, active_season into v_league, v_season
    from football_private.publishers
    where token_hash = sha256(convert_to(p_token,'UTF8')) and enabled
    for share;
  if not found or p_snapshot->>'leagueId' is distinct from v_league::text
               or p_snapshot->>'season' is distinct from v_season::text then
    raise exception 'Publisher not authorized';
  end if;

  if p_snapshot is null or not (p_snapshot ?& array['schemaVersion','leagueId','season','week','snapshotId','fetchedAt','matchups','lineups'])
     or (p_snapshot->>'schemaVersion')::integer is distinct from 1
     or jsonb_typeof(p_snapshot->'leagueId') is distinct from 'number'
     or jsonb_typeof(p_snapshot->'season') is distinct from 'number'
     or jsonb_typeof(p_snapshot->'week') is distinct from 'number'
     or p_snapshot->'lineups'->'season' is distinct from p_snapshot->'season'
     or p_snapshot->'lineups'->'week' is distinct from p_snapshot->'week'
     or p_snapshot->'lineups'->'teams' = '{}'::jsonb
     or coalesce(p_snapshot->>'snapshotId','') !~ '^[a-f0-9]{64}$'
     or coalesce(p_generation,'') !~ '^[a-f0-9]{64}$'
     or jsonb_typeof(p_snapshot->'matchups') is distinct from 'array'
     or jsonb_array_length(p_snapshot->'matchups') = 0
     or jsonb_typeof(p_snapshot->'lineups'->'teams') is distinct from 'object' then
    raise exception 'Invalid football snapshot';
  end if;
  v_source := (p_snapshot->>'fetchedAt')::timestamptz;
  v_week := (p_snapshot->>'week')::integer;
  if v_source is null or v_source > now() + interval '5 minutes' then
    raise exception 'Invalid source timestamp';
  end if;
  if v_league <= 2147483647 then
    perform pg_advisory_xact_lock(v_league::integer, v_season);
  else
    perform pg_advisory_xact_lock(hashtextextended('football:' || v_league || ':' || v_season, 0));
  end if;
  select * into v_old from public.football_live_snapshots
    where league_id=v_league and season=v_season for update;
  if found then
    if v_week < v_old.week or v_source < v_old.source_at then
      return jsonb_build_object('action','stale');
    end if;
    if v_old.revision = p_snapshot->>'snapshotId' then
      if v_old.snapshot <> p_snapshot then raise exception 'Revision conflict'; end if;
      return jsonb_build_object('action','unchanged');
    end if;
    if v_source <= v_old.source_at then return jsonb_build_object('action','stale'); end if;
  end if;
  insert into public.football_live_snapshots
    (league_id,season,week,revision,generation_id,source_at,is_public,snapshot)
    values (v_league,v_season,v_week,p_snapshot->>'snapshotId',p_generation,v_source,true,p_snapshot)
    on conflict (league_id,season) do update set
      week=excluded.week, revision=excluded.revision,generation_id=excluded.generation_id,
      source_at=excluded.source_at,published_at=now(),is_public=true,snapshot=excluded.snapshot;
  return jsonb_build_object('action','published');
end;
$$;
revoke all on function public.publish_football_snapshot(jsonb,text,text)
  from public, anon, authenticated, service_role;
-- Publishable API key plus a separate server-only capability for one league.
grant execute on function public.publish_football_snapshot(jsonb,text,text) to anon;
notify pgrst, 'reload schema';
commit;
