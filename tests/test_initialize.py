"""Exercise clean releases without existing snapshots or ESPN credentials."""
import shutil
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import data_refresh as pipeline
from football_exporter import write_json
from football_weekly import build_weekly
from football_team_of_week import build_team_of_week
from release_decision import decide
import test_data_refresh as fixtures


class InitializationTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.ReleaseTests('test_unchanged_refresh_retains_exact_persisted_files')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.output = Path(self.fixture.tmp.name) / 'new' / 'data'
        self.config = pipeline.read_config(pipeline.SLUG)
        self.config['firstSeason'] = 2025
        self.config['leagueId'] = 4000000001
        revision = patch('data_refresh.git', return_value='a'*40)
        revision.start()
        self.addCleanup(revision.stop)

    def generate(self, slug, output, current_only):
        self.assertFalse(current_only)
        self.assertEqual(list(output.iterdir()), [])
        shutil.copytree(self.fixture.root, output, dirs_exist_ok=True)
        folder = output / slug
        shutil.copytree(folder/'2026', folder/'2025')
        for year in (2025, 2026):
            for path in (folder/str(year)).glob('*.json'):
                data = pipeline.read(path)
                if path.name == 'league.json':
                    data['league'].update(id=self.config['leagueId'], season=year)
                else:
                    data['season'] = year
                write_json(path, data)
        write_json(output/'site.json', {'seasons':[2026,2025], 'leaguePath':f'{slug}/2026/league.json'})
        build_team_of_week(output, slug)
        build_weekly(output, slug)

    def test_initial_import_then_normal_refresh_preserves_history(self):
        self.assertTrue(pipeline.refresh(self.output, self.generate, 'initialize'))
        pipeline.validate(self.output, require_metadata=True)
        folder = self.output / pipeline.SLUG
        historical = (folder/'2025/teams.json').read_bytes()
        self.assertEqual(pipeline.read(folder/'refresh.json')['mode'], 'initialize')
        self.assertTrue(pipeline.refresh(self.output, self.fixture.generate))
        self.assertEqual((folder/'2025/teams.json').read_bytes(), historical)
        pipeline.validate(self.output, require_metadata=True)
        self.assertEqual(decide('schedule','full','',self.output), 'full')
        self.assertEqual(decide('workflow_dispatch','redeploy','',self.output), 'build')

    def test_refuses_existing_data_before_collecting(self):
        generator = Mock()
        with self.assertRaisesRegex(ValueError, 'empty data'):
            pipeline.refresh(self.fixture.root, generator, 'initialize')
        generator.assert_not_called()

    def test_failed_history_not_promoted_and_retry_succeeds(self):
        self.output.mkdir(parents=True)
        def incomplete(slug, output, current_only):
            self.generate(slug, output, current_only)
            (output/slug/'2025/lineups/1.json').unlink()
            build_weekly(output, slug)
        with self.assertRaisesRegex(ValueError, 'Missing lineups'):
            pipeline.refresh(self.output, incomplete, 'initialize')
        self.assertEqual(list(self.output.iterdir()), [])
        self.assertTrue(pipeline.refresh(self.output, self.generate, 'initialize'))

    def test_only_manual_initialization_can_start_empty_site(self):
        for event in ('schedule','push'):
            self.assertEqual(decide(event,'full','',self.output), 'skip')
        for mode in ('full','live','auto','redeploy'):
            with self.assertRaises(ValueError):
                decide('workflow_dispatch',mode,'',self.output)
        self.assertEqual(decide('workflow_dispatch','initialize','',self.output), 'initialize')
        with self.assertRaises(ValueError):
            decide('workflow_dispatch','initialize','',self.fixture.root)

    def test_initialize_dispatch_publishes_as_full(self):
        result = self.output.parent.parent / 'outputs'
        with patch('sys.argv', ['data_refresh.py','refresh','--mode','initialize']), \
             patch.dict('os.environ', {'GITHUB_OUTPUT':str(result)}), \
             patch('data_refresh.refresh', return_value=True) as refresh:
            self.assertEqual(pipeline.main(), 0)
        refresh.assert_called_once_with(mode='initialize')
        self.assertEqual(result.read_text().splitlines(), ['changed=true','mode=full'])

    def test_unverified_initial_release_blocks_next_automatic_fetch(self):
        pipeline.refresh(self.output, self.generate, 'initialize')
        with patch('sys.argv', ['data_refresh.py','refresh','--mode','live']), \
             patch.dict('os.environ', {'GITHUB_ACTIONS':'true'}), \
             patch.object(pipeline, 'PUBLIC_DATA', self.output), \
             patch('data_refresh.public_check', side_effect=ValueError()) as verify, \
             patch('data_refresh.refresh') as refresh:
            self.assertEqual(pipeline.main(), 1)
        verify.assert_called_once_with(exact=True)
        refresh.assert_not_called()
