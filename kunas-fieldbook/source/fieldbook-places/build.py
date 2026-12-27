"""Build Fieldbook's offline place index from the public files in README.md."""
import gzip
import json
import math
from collections import defaultdict
from io import TextIOWrapper
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

import shapefile
from shapely.geometry import shape

source = Path(sys.argv[1])
tiles = defaultdict(lambda: [[], []])
scale = 10000
width = 4


def cells(west, south, east, north):
    for x in range(math.floor(west / width), math.floor(east / width) + 1):
        for y in range(math.floor(south / width), math.floor(north / width) + 1):
            yield f"{x},{y}"


def encode(ring):
    # Quantize to 0.0001 degree, then store successive offsets.
    result = []
    x = y = 0
    for lon, lat in ring.coords:
        a, b = round(lon * scale), round(lat * scale)
        result.extend([a - x, b - y])
        x, y = a, b
    return result


def boundaries(layer):
    with shapefile.Reader(str(source / (layer + ".zip"))) as reader:
        for feature in reader.iterShapeRecords():
            r = feature.record
            label = r.NAME
            if layer == "cousub":
                if r.LSAD not in ("44", "43", "49"):
                    continue
                if r.LSAD in ("44", "49"):
                    label += " Township"
            elif layer == "county":
                label = r.NAMELSAD
            label += ", " + r.STATE_NAME + ", United States"
            # Incorporated places precede townships, then statistical places,
            # then rural county boundaries. Skip statistical census divisions.
            priority = 3 if layer == "county" else 1 if layer == "cousub" else 2 if r.LSAD == "57" else 0
            geom = shape(feature.shape.__geo_interface__).simplify(0.0003)
            for poly in geom.geoms if geom.geom_type == "MultiPolygon" else [geom]:
                bounds = [round(v * scale) for v in poly.bounds]
                rings = [encode(r) for r in (poly.exterior, *poly.interiors)]
                data = [priority, label, bounds, rings]
                for key in cells(*poly.bounds):
                    tiles[key][0].append(data)


def names(filename, index):
    with (source / filename).open(encoding="utf-8") as f:
        rows = (line.split("\t") for line in f if not line.startswith("#"))
        return {fields[0]: fields[index] for fields in rows if len(fields) > index}


def populated_places():
    countries = names("countryInfo.txt", 4)
    regions = names("admin1CodesASCII.txt", 1)
    with ZipFile(source / "cities500.zip") as archive:
        for line in TextIOWrapper(archive.open("cities500.txt"), encoding="utf-8"):
            fields = line.split("\t")
            country = fields[8]
            if country == "US" or country not in countries or fields[7] in ("PPLX", "PPLH", "PPLQ"):
                continue
            lat, lon = map(float, fields[4:6])
            region = regions.get(country + "." + fields[10])
            label = ", ".join(dict.fromkeys(filter(None, [fields[1], region, countries[country]])))
            # Duplicate edge candidates to cover a 35 km search near tile edges.
            dx = 0.32 / max(0.02, math.cos(math.radians(abs(lat) + 0.32)))
            for key in cells(lon - dx, lat - 0.32, lon + dx, lat + 0.32):
                tiles[key][1].append([round(lon * scale), round(lat * scale), label])


def pack(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


for layer in ("place", "cousub", "county"):
    boundaries(layer)
    print(layer, len(tiles), flush=True)
populated_places()
index, body = {}, bytearray()
for key, (areas, towns) in sorted(tiles.items()):
    areas.sort(key=lambda a: a[0])
    payload = gzip.compress(pack([[a[1:] for a in areas], towns]), compresslevel=6, mtime=0)
    index[key] = [len(body), len(payload)]
    body.extend(payload)
header = pack(dict(width=width, scale=scale, index=index))
with Path(__file__).with_name("places.bin").open("wb") as f:
    f.write(struct.pack("<I", len(header)))
    f.write(header)
    f.write(body)
print(len(tiles), "tiles,", len(body), "compressed bytes")
