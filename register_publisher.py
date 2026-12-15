"""Print registration SQL for the selected league without exposing its token."""
from getpass import getpass
from hashlib import sha256
import re
import sys

from football_exporter import read_config
from league_config import SLUG


def registration_sql(config, token):
    if not re.fullmatch('[a-f0-9]{64}', token):
        raise ValueError('Expected a random 64-character lowercase hexadecimal token')
    digest = sha256(token.encode('ascii')).hexdigest()
    return f"""insert into football_private.publishers (league_id, active_season, token_hash, enabled)
values ({config['leagueId']:d}, {config['season']:d}, decode('{digest}', 'hex'), true)
on conflict (league_id) do update set
  active_season = excluded.active_season, token_hash = excluded.token_hash, enabled = true;"""


if __name__ == '__main__':
    if not sys.stdin.isatty():
        raise SystemExit('Run interactively in a terminal')
    config = read_config(SLUG)
    print(f"Target {SLUG} / {config['leagueId']} / {config['season']}", file=sys.stderr)
    try:
        print(registration_sql(config, getpass('FOOTBALL_PUBLISH_TOKEN (hidden): ')))
    except ValueError as error:
        raise SystemExit(str(error)) from None
