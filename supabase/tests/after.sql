-- Disposable database only. Fixture tokens are deliberately predictable.
begin;
insert into football_private.publishers(league_id,active_season,token_hash,enabled)
values (668411840,2026,sha256(convert_to(repeat('c',64),'UTF8')),true),
       (4000000001,2026,sha256(convert_to(repeat('d',64),'UTF8')),true)
on conflict (league_id) do update set token_hash=excluded.token_hash, enabled=true;
set role anon;
do $$
declare
  first_row jsonb;
  second_row jsonb;
  bad jsonb;
  result jsonb;
  generation text := repeat('b',64);
  token text := repeat('d',64);
begin
  select snapshot into strict first_row from public.football_live_snapshots where league_id=668411840;
  second_row := first_row || '{"leagueId":4000000001}'::jsonb;
  begin
    perform 1 from football_private.publishers;
    raise exception 'publisher registry exposed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.football_live_snapshots set is_public=false;
    raise exception 'direct mutation allowed';
  exception when insufficient_privilege then null;
  end;
  foreach bad in array array[first_row, second_row || '{"season":2027}'::jsonb,
                              second_row || '{"leagueId":123}'::jsonb] loop
    begin
      perform public.publish_football_snapshot(bad,generation,token);
      raise exception 'scope check failed';
    exception when raise_exception then
      if sqlerrm <> 'Publisher not authorized' then raise; end if;
    end;
  end loop;
  result := public.publish_football_snapshot(second_row,generation,token);
  if result->>'action' <> 'published' then raise exception 'publish failed'; end if;
  result := public.publish_football_snapshot(second_row,generation,token);
  if result->>'action' <> 'unchanged' then raise exception 'retry failed'; end if;
  result := public.publish_football_snapshot(second_row || '{"fetchedAt":"2025-12-31"}',generation,token);
  if result->>'action' <> 'stale' then raise exception 'stale accepted'; end if;
  result := public.publish_football_snapshot(second_row || jsonb_build_object(
    'fetchedAt','2026-01-02','snapshotId',repeat('f',64)),generation,token);
  if result->>'action' <> 'published' then raise exception 'update failed'; end if;
  if (select count(*) from public.football_live_snapshots) <> 2 or
     (select snapshot from public.football_live_snapshots where league_id=668411840) <> first_row
    then raise exception 'league isolation failed'; end if;
  result := public.publish_football_snapshot(first_row,generation,repeat('c',64));
  if result->>'action' <> 'unchanged' then raise exception 'existing league lost'; end if;
end $$;
reset role;
update football_private.publishers set enabled=false where league_id=4000000001;
set role anon;
do $$
begin
  perform public.publish_football_snapshot(snapshot, generation_id, repeat('d',64))
    from public.football_live_snapshots where league_id=4000000001;
  raise exception 'disabled token accepted';
exception when raise_exception then
  if sqlerrm <> 'Publisher not authorized' then raise; end if;
end $$;
reset role;
rollback;
