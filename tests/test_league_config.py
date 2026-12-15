import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

from league_config import manager_identities, select_slug


class LeagueConfigTests(unittest.TestCase):
    def test_target_selection(self):
        self.assertEqual(select_slug({'other': {}}), 'other')
        configs = {'first': {}, 'other': {}}
        self.assertEqual(select_slug(configs, 'other'), 'other')
        for value in [None, '', 'unknown', '../first']:
            with self.assertRaises(ValueError):
                select_slug(configs, value)

    def test_manager_memberships_are_isolated(self):
        with TemporaryDirectory() as tmp, patch('league_config.ROOT', Path(tmp)):
            folder = Path(tmp) / 'leagues' / 'first'
            folder.mkdir(parents=True)
            (folder / 'draft-manager-identities.json').write_text('{"managers":{"a":{}}}')
            self.assertIn('a', manager_identities('first')['managers'])
            self.assertEqual(manager_identities('other'), {'managers': {}})
            with self.assertRaises(ValueError):
                manager_identities('../first')
