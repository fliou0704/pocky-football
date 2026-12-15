"""A playoff round is one meeting, even when it spans two weekly scores."""
import unittest
from football_seasons import add_scoring_weeks


class PlayoffPeriods(unittest.TestCase):
    def setUp(self):
        self.round = dict(week=16, status='final', homeTeamId=1, awayTeamId=2,
                          homeScore=220, awayScore=210, winnerTeamId=1)
        self.data = {'matchups':[self.round], 'teams':{'1':{'weeks':[{'week':16}]}}}
        self.schedule = [{'matchupPeriodId':16,
                          'home':{'teamId':1, 'pointsByScoringPeriod':{'17':130,'18':90}},
                          'away':{'teamId':2, 'pointsByScoringPeriod':{'17':100,'18':110}}}]

    def test_round_winner_is_independent_of_last_week(self):
        add_scoring_weeks(self.data, {'16':[18,17]}, self.schedule)
        self.assertEqual(self.data['teams']['1']['weeks'][0]['scoringWeeks'], [17,18])
        self.assertEqual([(m['week'],m['winnerTeamId'],m['homeScore']) for m in self.data['weeklyMatchups']],
                         [(17,1,130),(18,2,90)])
        self.assertEqual(self.round['winnerTeamId'], 1)
        self.assertEqual(self.round['homeScore'], 220)

    def test_disagreement_blocks_export(self):
        self.round['homeScore'] = 221
        with self.assertRaisesRegex(ValueError,'round total'):
            add_scoring_weeks(self.data, {16:[17,18]}, self.schedule)

    def test_single_week_format_preserves_original_contract(self):
        add_scoring_weeks(self.data, {16:[16]}, self.schedule)
        self.assertNotIn('weeklyMatchups', self.data)
        self.assertNotIn('scoringWeeks', self.round)
