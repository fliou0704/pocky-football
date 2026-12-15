"""One deployment target per process. Only non-secret settings belong in leagues.json."""
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "leagues.json"


def check_slug(slug):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        raise ValueError("League slug must use lowercase letters, numbers, and hyphens")
    return slug


def select_slug(configs, requested=None):
    if not requested and len(configs) == 1:
        requested = next(iter(configs))
    if not requested or requested not in configs:
        raise ValueError("Set FOOTBALL_LEAGUE to a configured league slug")
    return check_slug(requested)


def manager_identities(slug):
    path = ROOT / "leagues" / check_slug(slug) / "draft-manager-identities.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"managers": {}}


SLUG = select_slug(json.loads(CONFIG_PATH.read_text()), os.getenv("FOOTBALL_LEAGUE"))
