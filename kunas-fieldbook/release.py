"""Plan a patch by default. Publish only the digest tested by this run."""
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
IMAGE = 'ghcr.io/9vibes/kunas-fieldbook:'


def plan(root):
    manifest = (root / 'umbrel-app.yml').read_text()
    current, = re.findall(r'^version: "(\d+\.\d+\.\d+)"$', manifest, re.M)
    major, minor, patch = map(int, current.split('.'))
    version = f'{major}.{minor}.{patch + 1}'
    notes = 'Maintenance update for TrailSpotr.'
    request = root / 'next-release.txt'
    if request.exists():
        target, notes = request.read_text().strip().split('\n', 1)
        if target not in (version, f'{major}.{minor+1}.0'):
            raise ValueError('Expected next patch or minor version')
        version = target
    return current, version, notes


def publish(root, image, digest):
    old, new, notes = plan(root)
    if image != IMAGE + new or not re.fullmatch('sha256:[a-f0-9]{64}', digest):
        raise ValueError('Unexpected tag or digest')
    compose = root / 'docker-compose.yml'
    manifest = root / 'umbrel-app.yml'
    doc = root / 'README.md'
    previous = re.escape(IMAGE + old) + r'@sha256:[0-9a-f]{64}'
    pins = re.findall(previous, compose.read_text())
    if len(pins) != 2 or pins[0] != pins[1] or pins[0].endswith(digest):
        raise ValueError('Expected two matching old pins and a new image')
    config = manifest.read_text().replace(f'version: "{old}"', f'version: "{new}"')
    intro, tail = config.split('releaseNotes: >-\n')
    _, rest = tail.split('\ndependencies:', 1)
    body = '\n'.join('  '+line for line in notes.splitlines())
    manifest.write_text(intro+'releaseNotes: >-\n'+body+'\ndependencies:'+rest)
    compose.write_text(compose.read_text().replace(pins[0], image+'@'+digest))
    doc.write_text(doc.read_text().replace(IMAGE+old, image))
    (root / 'next-release.txt').unlink(missing_ok=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['plan']:
        print(IMAGE + plan(ROOT)[1])
    elif sys.argv[1:] == ['current']:
        print(IMAGE + plan(ROOT)[0])
    elif sys.argv[1:] == ['publish']:
        publish(ROOT, os.environ['IMAGE'], os.environ['DIGEST'])
    else:
        sys.exit('Expected plan or publish')
