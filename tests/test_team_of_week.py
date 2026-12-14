import itertools
import json
import unittest
from pathlib import Path
from football_team_of_week import optimize, weekly_pool, completed, SLOTS, build_team_of_week, season_team_of_week


def player(i, position, points):
    return dict(playerId=i, name=f'Player {i}', position=position, points=points)


class TeamOfWeekTests(unittest.TestCase):
    def pool(self):
        return [player(i, p, i) for i, p in enumerate(['QB','RB','RB','WR','WR','TE','RB','D/ST','K'], 1)]

    def test_complete_optimal_flex_and_bench(self):
        pool = self.pool() + [dict(player(10, 'TE', 100), slot='BE')]
        result = optimize(pool)
        self.assertEqual(len(result['lineup']), 9)
        self.assertEqual(len({p['playerId'] for p in result['lineup']}), 9)
        self.assertEqual(result['totalPoints'], sum(p['points'] for p in pool) - 2)
        self.assertIn(10, [p['playerId'] for p in result['lineup']])
        self.assertEqual([p['slot'] for p in result['lineup']], list(SLOTS))
        # Exact brute force assignment oracle for a pool small enough to enumerate.
        best = max(sum(p['points'] for p in subset) for subset in itertools.combinations(pool, 9)
                   if optimize(list(subset)) is not None)
        self.assertEqual(result['totalPoints'], best)

    def test_multi_position_and_duplicates(self):
        pool = self.pool()
        pool[0]['eligiblePositions'] = ['QB', 'WR']
        self.assertEqual(optimize(pool + [pool[0]]), optimize(pool))
        self.assertIsNone(optimize(pool + [dict(pool[0], points=400)]))

    def test_zero_negative_ties_and_missing(self):
        pool = [dict(p, points=-1) for p in self.pool()]
        pool += [player(99, 'QB', -1)]
        result = optimize(pool)
        self.assertEqual(result['totalPoints'], -9)
        self.assertEqual(result, optimize(list(reversed(pool))))
        self.assertEqual(result['lineup'][0]['playerId'], 1)
        pool[0]['points'] = 0
        self.assertEqual(optimize(pool)['totalPoints'], -8)
        self.assertIsNone(optimize([p for p in pool if p['position'] != 'K']))
        self.assertIsNone(optimize([dict(p, points=None) for p in pool]))

    def test_completion(self):
        self.assertTrue(completed([{'status':'final'}, {'status':'bye'}]))
        for statuses in [[], ['bye'], ['live'], ['final','upcoming']]:
            self.assertFalse(completed([{'status':s} for s in statuses]))

    def test_committed_historical_pool_and_attribution(self):
        root = Path('frontend/public/data/pocky-football/2021')
        detail = json.loads((root/'lineups/1.json').read_text())
        scoring = json.loads((root/'player-scoring.json').read_text())
        league = json.loads((root/'league.json').read_text())
        pool = weekly_pool(detail, scoring, league['standings'], 2021, 1)
        ids = {p['playerId']:p for p in pool}
        self.assertTrue(any(p['teamId'] is None for p in pool))
        for team, roster in detail['teams'].items():
            for p in roster:
                self.assertEqual(ids[p['playerId']]['teamId'], int(team))
                self.assertEqual(ids[p['playerId']]['position'], p['position'])
                self.assertEqual(ids[p['playerId']]['points'], p['points'])
        result = optimize(pool)
        self.assertTrue(any(p.get('slot') == 'BE' for p in pool if p['playerId'] in {r['playerId'] for r in result['lineup']}))
        self.assertIsNone(weekly_pool(detail, scoring, league['standings'], 2021, 2))
        self.assertIsNone(weekly_pool(dict(detail, teams={}), scoring, league['standings'], 2021, 1))
        broken = json.loads(json.dumps(detail)); broken['teams']['1'][0]['points'] = None
        recovered = weekly_pool(broken, scoring, league['standings'], 2021, 1)
        self.assertIsNotNone(recovered)  # Reliable actual scoring can fill a missing lineup value.
        derived=json.loads((root/'team-of-week.json').read_text())
        self.assertEqual([{k: p[k] for k in result['lineup'][i]} for i,p in enumerate(derived['weeks']['1']['lineup'])], result['lineup'])


class CurrentTeamOfWeekTests(unittest.TestCase):
    def test_current_snapshot_lineups_match_completed_week_sources(self):
        data = Path('frontend/public/data')
        year = json.loads((data/'site.json').read_text())['seasons'][0]
        root = data/'pocky-football'/str(year)
        derived = season_team_of_week(root)
        self.assertEqual(derived, season_team_of_week(root))
        self.assertEqual(derived, json.loads((root/'team-of-week.json').read_text()))
        matchups = json.loads((root/'teams.json').read_text())['matchups']
        statuses = {}
        for match in matchups:
            statuses.setdefault(str(match['week']), set()).add(match['status'])
        self.assertEqual(set(derived['weeks']), {
            week for week, values in statuses.items() if 'final' in values and values <= {'final', 'bye'}
        })
        scoring = json.loads((root/'player-scoring.json').read_text())
        league = json.loads((root/'league.json').read_text())
        for week, result in derived['weeks'].items():
            if result['status'] == 'unavailable':
                self.assertNotIn('lineup', result)
                continue
            self.assertEqual([p['slot'] for p in result['lineup']], list(SLOTS))
            self.assertEqual(len({p['playerId'] for p in result['lineup']}), 9)
            self.assertEqual(round(sum(p['points'] for p in result['lineup']), 2), result['totalPoints'])
            detail = json.loads((root/f'lineups/{week}.json').read_text())
            pool = weekly_pool(detail, scoring, league['standings'], year, int(week))
            self.assertEqual(optimize(pool)['totalPoints'], result['totalPoints'])

    def test_bench_score_uses_weekly_fallback_and_keeps_explicit_zero(self):
        pool = TeamOfWeekTests().pool()
        rosters = {'1': pool + [dict(player(100, 'RB', None), slot='BE')]}
        detail = {'season': 2026, 'week': 1, 'teams': rosters}
        for points in (None, 0, 28):
            with self.subTest(points=points):
                scoring = {'season': 2026, 'players': [{'playerId': 100, 'pointsByWeek': {'1': points}}]}
                result = weekly_pool(detail, scoring, [{'teamId': 1}], 2026, 1)
                by_id = {p['playerId']: p for p in result}
                if points is None:
                    self.assertNotIn(100, by_id)
                    self.assertEqual(optimize(result)['totalPoints'], optimize(pool)['totalPoints'])
                else:
                    self.assertEqual(by_id[100]['points'], points)
                    self.assertEqual(by_id[100]['teamId'], 1)
                    lineup = optimize(result)['lineup']
                    self.assertEqual(100 in {p['playerId'] for p in lineup}, points == 28)

    def test_new_final_week_is_in_same_staged_persisted_generation(self):
        import shutil
        from tempfile import TemporaryDirectory
        from football_exporter import PUBLIC_DATA, write_json
        from data_refresh import refresh, read, META, SLUG
        with TemporaryDirectory() as temp:
            root = Path(temp)/'data'
            shutil.copytree(PUBLIC_DATA, root)
            (root/SLUG/META).unlink()
            year = read(root/'site.json')['seasons'][0]
            season = root/SLUG/str(year)
            final_teams = read(season/'teams.json')
            final_league = read(season/'league.json')
            final_home = read(season/'home.json')
            available = [int(week) for week, result in read(season/'team-of-week.json')['weeks'].items()
                         if result['status'] == 'available']
            if not available:
                self.skipTest('The snapshot has no published Team of the Week yet')
            latest = max(available)
            pending = json.loads(json.dumps(final_teams))
            for match in pending['matchups']:
                if match['week'] == latest and match['status'] == 'final':
                    match.update(status='upcoming', homeScore=None, awayScore=None, winnerTeamId=None)
            write_json(season/'teams.json', pending)
            pending_league = json.loads(json.dumps(final_league))
            for team in pending_league['standings']:
                played = [m for m in pending['matchups'] if m['status'] == 'final' and m['phase'] == 'regular'
                          and team['teamId'] in (m['homeTeamId'], m['awayTeamId'])]
                team.update(wins=sum(m['winnerTeamId'] == team['teamId'] for m in played),
                            ties=sum(m['winnerTeamId'] is None for m in played),
                            losses=sum(m['winnerTeamId'] not in (None, team['teamId']) for m in played))
            write_json(season/'league.json', pending_league)
            pending_home = json.loads(json.dumps(final_home))
            if latest == final_home['state']['lastCompletedWeek']:
                pending_home['state'].update(currentWeek=latest, lastCompletedWeek=latest-1)
            write_json(season/'home.json', pending_home)
            build_team_of_week(root, SLUG, [year])
            self.assertNotIn(str(latest), read(season/'team-of-week.json')['weeks'])
            def fetched(slug, output, current_only):
                self.assertTrue(current_only)
                for name, data in [('league',final_league),('teams',final_teams),('home',final_home)]:
                    write_json(output/slug/str(year)/(name+'.json'), data)
                build_team_of_week(output, slug, [year])
            self.assertTrue(refresh(root, fetched))
            derived = read(season/'team-of-week.json')
            self.assertEqual(derived['weeks'][str(latest)]['status'], 'available')
            metadata = read(root/SLUG/META)
            self.assertIn(f'{SLUG}/{year}/team-of-week.json', metadata['dataHashes'])
            self.assertFalse(refresh(root, fetched))
