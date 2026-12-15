-- Run only against a disposable PostgreSQL database with the Stage 1 migration installed.
insert into public.football_live_snapshots
(league_id, season, week, revision, generation_id, source_at, is_public, snapshot)
select 668411840, 2026, 1, repeat('a',64), repeat('b',64), '2026-01-01', true,
 jsonb_build_object('schemaVersion',1,'leagueId',668411840,'season',2026,'week',1,
 'snapshotId',repeat('a',64),'fetchedAt','2026-01-01','matchups','[{}]'::jsonb,
 'lineups','{"season":2026,"week":1,"teams":{"1":[]}}'::jsonb);
