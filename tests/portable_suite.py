"""Offline tests independent of any installed league snapshots."""
import unittest


def load_tests(loader, tests, pattern):
    modules = (
        'test_playoff_periods', 'test_initialize', 'test_league_config', 'test_live_publication_workflow',
        'test_football_activity', 'test_football_history', 'test_football_home',
        'test_football_schedule', 'test_football_player_games', 'test_football_record_book',
        'test_football_draft_analysis', 'test_draft_v3', 'test_scoring_preservation',
    )
    return unittest.TestSuite(loader.loadTestsFromName(module) for module in modules)
