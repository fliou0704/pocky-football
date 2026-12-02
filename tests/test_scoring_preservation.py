import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from football_player_games import generate_player_games
from football_player_scoring import normalize_player_scoring, preserve_observed_weeks

class PreservationTests(unittest.TestCase):
    def test_sparse_week_preserved_but_correction_wins(self):
        old={'players':[{'playerId':4241474,'pointsByWeek':{'7':8.5,'8':2},'nflTeamsByWeek':{'7':'SF'}}]}
        new={'players':[{'playerId':4241474,'pointsByWeek':{'8':3},'nflTeamsByWeek':{}}],'coverage':{}}
        preserve_observed_weeks(new,old)
        self.assertEqual(new['players'][0]['pointsByWeek'],{'7':8.5,'8':3})
        self.assertEqual(new['coverage']['retainedObservedWeeks'][0]['source'],'previous-validated-snapshot')
    def test_missing_player_not_silently_restored(self):
        new={'players':[],'coverage':{}}
        preserve_observed_weeks(new,{'players':[{'playerId':1,'pointsByWeek':{'1':2}}]})
        self.assertEqual(new['players'],[])

    def test_playercard_without_actual_stats_retains_verified_row_on_healthy_feed(self):
        def playercard(player_id, stats):
            return {'id': player_id, 'player': {'fullName': str(player_id), 'stats': stats}}

        actual = {'seasonId': 2026, 'statSourceId': 0, 'statSplitTypeId': 1,
                  'scoringPeriodId': 1, 'appliedTotal': 0, 'proTeamId': 25}
        baseline = normalize_player_scoring(
            {'players': [playercard(pid, [actual]) for pid in range(1, 21)]}, 2026, {1})
        corrected = {**actual, 'appliedTotal': 2.5}
        projection = {**actual, 'statSourceId': 1, 'appliedTotal': 20}
        candidate = normalize_player_scoring({'players': [playercard(1, [projection]),
            *[playercard(pid, [corrected]) for pid in range(2, 21)]]}, 2026, {1})
        self.assertNotIn(1, {row['playerId'] for row in candidate['players']})

        preserve_observed_weeks(candidate, baseline)
        rows = {row['playerId']: row for row in candidate['players']}
        self.assertEqual(rows[1], baseline['players'][0])
        self.assertEqual(rows[2]['pointsByWeek'], {'1': 2.5})
        self.assertEqual(candidate['coverage']['playersWithWeeklyScores'], 19)
        self.assertEqual(candidate['coverage']['retainedObservedWeeks'], [
            {'playerId': 1, 'week': 1, 'source': 'previous-validated-snapshot'}])

    def test_fresh_players_in_other_weeks_cannot_mask_missing_week(self):
        old = {'players': [
            {'playerId': pid, 'pointsByWeek': {'1': 4, '2': 5}} for pid in range(1, 21)]}
        new = {'players': [
            {'playerId': pid, 'pointsByWeek': {'2': 5, '3': 6}} for pid in range(2, 30)],
            'coverage': {}}
        preserve_observed_weeks(new, old)
        self.assertEqual(len(new['players']), 28)
        self.assertNotIn('retainedObservedWeeks', new['coverage'])

    def test_game_records_are_restored_only_for_retained_scores_and_fresh_games_win(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder/'league.json').write_text(json.dumps({'league': {'complete': True}}))
            (folder/'player-games.json').write_text(json.dumps({
                'schemaVersion': 2, 'season': 2026,
                'players': {'1': {'1': {'points': 3}, '2': {'points': 4}, '3': {'points': 9}},
                            '2': {'1': {'points': 6}}}}))
            fresh = {'schemaVersion': 2, 'season': 2026, 'coverage': {},
                     'players': {'1': {'2': {'points': 5}}}}
            retained = [{'playerId': 1, 'week': week} for week in (1, 2)]
            with (patch('football_player_games.normalize_games', return_value=fresh),
                  patch('football_player_games.normalize_nfl_schedule', return_value=[]),
                  patch('football_player_games.enrich_schedule_status'),
                  patch('football_player_games.enrich_participation'),
                  patch('football_player_metadata.universe', return_value=({1, 2}, [], []))):
                data = generate_player_games(None, folder, 2026, {}, {'settings': {}},
                                             retained_score_weeks=retained)
            self.assertEqual(data['players'], {'1': {'1': {'points': 3}, '2': {'points': 5}}})
