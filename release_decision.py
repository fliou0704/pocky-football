"""Resolve workflow triggers before giving any step ESPN access."""
import os
import subprocess
import sys

from data_refresh import META, PUBLIC_DATA, ROOT, SLUG, read, read_config


def decide(event, requested, schedule, root=PUBLIC_DATA):
    saved = (root / SLUG / META).is_file()
    if event == 'workflow_dispatch' and requested == 'plan':
        return 'plan'
    if event == 'workflow_dispatch' and requested == 'initialize':
        if root.exists() and any(root.iterdir()):
            raise ValueError('Initialization requires empty data. Use redeploy to retry a saved release.')
        return 'initialize'
    if not saved:
        if event == 'workflow_dispatch':
            raise ValueError('No saved release. Run initialize on an empty site first.')
        return 'skip'
    if event == 'push' or requested == 'redeploy':
        return 'build'
    if schedule == '7,22,37,52 * * * *' or requested == 'auto':
        return 'auto'
    if requested not in ('full', 'live'):
        raise ValueError('Unknown release mode')
    return requested


def main():
    mode = decide(os.environ['EVENT'], os.environ['REQUESTED_MODE'], os.getenv('SCHEDULE'))
    config = read_config(SLUG)
    reference = read(ROOT / 'tests/reference-site.json')
    matches = mode != 'initialize' and reference == {
        'slug': SLUG, 'leagueId': config['leagueId'], 'season': config['season'],
        'firstSeason': config.get('firstSeason', config['season'])}
    if mode in ('auto', 'plan'):
        cmd = [sys.executable, 'data_refresh.py', 'plan']
        if mode == 'auto':
            subprocess.run(cmd, check=True)  # Planner writes due and mode itself.
        else:
            subprocess.run(cmd + ['--dry-run'], env={**os.environ, 'GITHUB_OUTPUT': ''}, check=True)
            mode = 'skip'
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        print(f'reference={str(matches).lower()}', file=output)
        if mode != 'auto':
            print(f"due={str(mode != 'skip').lower()}", file=output)
            print(f'mode={mode}', file=output)
    print(f'Release decision for {SLUG} = {mode}')


if __name__ == '__main__':
    main()
