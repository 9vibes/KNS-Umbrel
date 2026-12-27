"""Live smoke test. Start the app with the default Monaco region first."""
import json
import sys
import time
from urllib.request import urlopen
from urllib.error import HTTPError

base = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8002'

def call(path, body=None):
    with urlopen(base + path, None if body is None else json.dumps(body).encode(), timeout=15) as r:
        return json.load(r)

for _ in range(180):
    state = call('/status')
    if state['ready'] or state['error']:
        break
    time.sleep(1)
print(state)
assert state['ready'] and not state['error']
points = [{'lat': 43.7384, 'lon': 7.4246}, {'lat': 43.731, 'lon': 7.421}]
for mode in ('pedestrian', 'bicycle', 'auto'):
    trip = call('/route', {'locations': points, 'costing': mode})['trip']
    assert trip['summary']['length'] > 0
    heights = call('/height', {'encoded_polyline': trip['legs'][0]['shape']})['height']
    assert len(heights) > 1 and any(h is not None and h > 0 for h in heights)
    print(mode, trip['summary']['length'], 'km;', len(heights), 'heights')
for path, code in [('/route', 400), ('/config', 404)]:
    try:
        call(path, {})
        raise AssertionError('Unexpected success')
    except HTTPError as e:
        assert e.code == code, e.code
print('PASS')
