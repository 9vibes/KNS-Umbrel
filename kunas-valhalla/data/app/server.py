"""Local Valhalla service. Only Umbrel settings can trigger region changes."""
import gzip
import html
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import valhalla

ROOT = Path(os.getenv('GRAPH_ROOT', '/maps')).resolve()
ACTIVE = ROOT / 'active.json'
REGIONS = sorted(set(os.getenv('REGIONS', 'monaco').replace(',', ' ').split()))
ELEVATION = os.getenv('ELEVATION', 'true').lower() == 'true'
DAYS = int(os.getenv('UPDATE_DAYS', '7'))
SOURCE = 'https://download.geofabrik.de/'
TARGET = dict(regions=REGIONS, elevation=ELEVATION, engine='3.9.3')
state = dict(ready=False, phase='Starting', requested=TARGET, active=None, error='')
actor = None


def fetch(url):
    return urlopen(Request(url, headers={'User-Agent': 'KUNAS-Valhalla/1.0 (regional map sync)'}), timeout=120)


def cells(geometry):
    def points(items):
        if isinstance(items[0], (int, float)):
            yield items[:2]
        else:
            for item in items:
                yield from points(item)
    xs, ys = zip(*points(geometry['coordinates']))
    for lat in range(math.floor(min(ys)), math.ceil(max(ys))):
        for lon in range(math.floor(min(xs)), math.ceil(max(xs))):
            yield (f"{'N' if lat >= 0 else 'S'}{abs(lat):02}",
                   f"{'E' if lon >= 0 else 'W'}{abs(lon):03}")


def terrain(keys):
    missing = 0
    for i, (y, x) in enumerate(sorted(keys), 1):
        state['phase'] = f'Terrain {i} / {len(keys)}'
        file = ROOT / 'terrain' / y / f'{y}{x}.hgt'
        if file.exists():
            continue
        file.parent.mkdir(parents=True, exist_ok=True)
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{y}/{file.name}.gz'
        try:
            with fetch(url) as resp, gzip.GzipFile(fileobj=resp) as data:
                raw = data.read(3601**2 * 2 + 1)
        except HTTPError as exc:
            if exc.code not in (403, 404):
                raise
            missing += 1  # Ocean or unavailable terrain
            continue
        if len(raw) != 3601**2 * 2:
            raise ValueError('Invalid terrain size: ' + file.name)
        temp = file.with_suffix('.part')
        temp.write_bytes(raw)
        temp.replace(file)
    if keys and missing == len(keys):
        raise ValueError('No elevation tiles available; check Skadi or disable ELEVATION')
    return missing


def config(folder, elevation):
    cfg = valhalla.get_config(tile_dir=folder, tile_extract='')
    cfg['additional_data']['elevation'] = str(ROOT / 'terrain') if elevation else ''
    cfg['mjolnir']['admin'] = str(folder.parent / 'admins.sqlite')
    return cfg


def build(slot):
    state.update(phase='Checking Geofabrik regions', error='')
    with fetch(SOURCE + 'index-v1.json') as response:
        entries = {f['properties']['id']: f for f in json.load(response)['features']}
    if not REGIONS or len(REGIONS) > 12 or not set(REGIONS) <= entries.keys():
        raise ValueError('Use 1–12 Geofabrik region IDs. Unknown: ' + ', '.join(set(REGIONS)-entries.keys()))
    keys = set()
    if ELEVATION:
        for name in REGIONS:
            keys.update(cells(entries[name]['geometry']))
        if len(keys) > 256:
            raise ValueError('Over 256 terrain cells. Select smaller regions or disable ELEVATION.')
    work = ROOT / slot
    if work.exists():
        shutil.rmtree(work)
    folder = work / 'tiles'
    folder.mkdir(parents=True)
    pbfs = []
    for i, name in enumerate(REGIONS):
        state['phase'] = 'Downloading ' + name
        url = entries[name]['properties']['urls']['pbf']
        if not url.startswith(SOURCE) or not url.endswith('.osm.pbf'):
            raise ValueError('Unexpected extract URL')
        path = work / f'{i}.osm.pbf'
        with fetch(url) as response, path.open('wb') as out:
            length = int(response.headers.get('Content-Length', 0))
            if shutil.disk_usage(ROOT).free < length * 6 + 2**30:
                raise ValueError('Insufficient free space for ' + name)
            shutil.copyfileobj(response, out, 1024**2)
        if not path.stat().st_size or (length and path.stat().st_size != length):
            raise ValueError('Incomplete extract: ' + name)
        pbfs.append(path)
    missing = terrain(keys)
    cfg = work / 'config.json'
    cfg.write_text(json.dumps(config(folder, ELEVATION)))
    for tool, args in [('valhalla_build_admins', []), ('valhalla_build_tiles', ['-j', '2'])]:
        state['phase'] = tool
        subprocess.run([Path(valhalla.__file__).parent / "bin" / tool, '-c', cfg, *args, *pbfs], cwd=work, check=True)
    if not any(folder.rglob('*.gph')):
        raise RuntimeError('No routing tiles built')
    subprocess.run([sys.executable, '-c', 'import valhalla,sys; valhalla.Actor(sys.argv[1]).status()', str(cfg)], check=True)
    for p in pbfs:
        p.unlink()
    record = dict(**TARGET, slot=slot, built=int(time.time()), missing_terrain=missing)
    temp = ROOT / 'active.tmp'
    temp.write_text(json.dumps(record))
    temp.replace(ACTIVE)
    os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve())])


def update():
    current = state['active']
    if current and all(current.get(k) == v for k,v in TARGET.items()):
        if DAYS <= 0:
            return
        time.sleep(max(0, current['built'] + DAYS * 86400 - time.time()))
    while True:
        try:
            build('b' if current and current['slot'] == 'a' else 'a')
        except Exception as exc:
            state.update(phase='Retry in one hour', error=str(exc)[:350])
            print('Map update failed:', exc, flush=True)
            time.sleep(3600)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def send(self, data, code=200, page=False):
        body = (data if page else json.dumps(data)).encode()
        self.send_response(code)
        self.send_header('Content-Type', ('text/html' if page else 'application/json') + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/status':
            return self.send(state)
        if self.path != '/':
            return self.send({}, 404)
        page = Path(__file__).with_name('index.html').read_text()
        active = state['active'] or {}
        fields = {'phase': state['phase'], 'error': state['error'],
                  'regions': ', '.join(active.get('regions', [])) or 'Not yet built',
                  'requested': ', '.join(REGIONS), 'ready': 'Online' if actor else 'Not ready',
                  'date': time.strftime('%d %b %Y · %H:%M UTC', time.gmtime(active['built'])) if active else 'Pending',
                  'terrain': ('Enabled · %s unavailable cells' % active['missing_terrain']) if active.get('elevation') else 'Off',
                  'interval': f'Every {DAYS} days' if DAYS > 0 else 'Manual'}
        for key, value in fields.items():
            page = page.replace('{{'+key+'}}', html.escape(value))
        self.send(page, page=True)

    def do_POST(self):
        action = self.path.partition('?')[0]
        if action not in ('/route', '/height'):
            return self.send({}, 404)
        if not actor:
            return self.send({'error': 'Building routing graph'}, 503)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 8 * 1024**2:
                return self.send({}, 413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict) or data.get('format','json') != 'json':
                raise ValueError('Expected a JSON object and JSON output')
            result = actor.route(data) if action == '/route' else actor.height(data)
        except valhalla.ValhallaError as exc:
            return self.send({'error': exc.message, 'error_code': exc.code}, exc.http_code or 400)
        except (ValueError, RuntimeError, TypeError) as exc:
            return self.send({'error': str(exc)[:250]}, 400)
        self.send(result)


if __name__ == '__main__':
    ROOT.mkdir(exist_ok=True, parents=True)
    if ACTIVE.exists():
        meta = json.loads(ACTIVE.read_text())
        if meta.get('slot') in ('a', 'b') and meta.get('engine') == TARGET['engine']:
            tiles = ROOT / meta['slot'] / 'tiles'
            if any(tiles.rglob('*.gph')):
                actor = valhalla.Actor(config(tiles, meta['elevation']))
                state.update(ready=True, active=meta, phase='Serving')
    server = HTTPServer((os.getenv('BIND','0.0.0.0'), int(os.getenv('PORT','8002'))), Handler)
    threading.Thread(target=update, daemon=True).start()
    server.serve_forever()
