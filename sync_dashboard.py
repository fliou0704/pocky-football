"""Copy shared application files to a clean deployment checkout, without league data."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MANIFEST = '.dashboard-release.json'
FIXED = {
    '.github/workflows/pages.yml','.gitignore','.gitattributes','requirements.txt',
    'data_refresh.py','release_decision.py','league_config.py','generate.py',
    'register_publisher.py','tests/reference-site.json',
    'frontend/index.html','frontend/package.json','frontend/pnpm-lock.yaml',
    'frontend/pnpm-workspace.yaml','frontend/site-config.js','frontend/site-node.js',
    'frontend/vite.config.js','frontend/vitest.config.js',
}


def shared(name):
    p = Path(name)
    return (name in FIXED or
            (len(p.parts) == 1 and p.match('football_*.py')) or
            (p.parent == Path('tests') and p.suffix == '.py') or
            (name.startswith('frontend/src/') and p.suffix in {'.js','.jsx','.css'}))


def fingerprint(data):
    return hashlib.sha256(data.replace(b'\r\n', b'\n')).hexdigest()


def install(target):
    target = target.resolve()
    if target == ROOT or not (target/'leagues.json').is_file():
        raise ValueError('Select a separate deployment checkout with leagues.json')
    names = subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0')
    files = {n:(ROOT/n).read_bytes() for n in names if n and shared(n)}
    if FIXED - files.keys():
        raise ValueError('Missing tracked application files: ' + str(FIXED - files.keys()))
    manifest = target/MANIFEST
    previous = json.loads(manifest.read_text()) if manifest.exists() else {}
    current = {n:fingerprint(data) for n,data in sorted(files.items())}
    if previous.keys() - current.keys():
        raise ValueError('Review files retired by this release before removing them: ' +
                         str(previous.keys() - current.keys()))
    changes = []
    for name, data in files.items():
        path = target/name
        if path.resolve() != path or path.is_symlink():
            raise ValueError('Unexpected linked destination: '+name)
        if path.exists():
            actual = fingerprint(path.read_bytes())
            if actual == current[name]:
                continue
            if actual != previous.get(name):
                raise ValueError('Local application change needs review: '+name)
        changes.append((path,data))
    for path,data in changes:
        path.parent.mkdir(exist_ok=True,parents=True)
        path.write_bytes(data.replace(b'\r\n',b'\n'))
    manifest.write_text(json.dumps(current,indent=2)+'\n',encoding='utf-8',newline='\n')
    print(f'Updated {len(changes)} shared files. Review the deployment diff before publishing.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target',type=Path)
    install(parser.parse_args().target)
