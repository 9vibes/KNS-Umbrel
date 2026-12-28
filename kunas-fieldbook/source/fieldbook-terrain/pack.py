"""Tile NOAA ETOPO1 cell-centered relief for private offline trail profiles."""
from array import array
import struct
import sys
import zipfile
import zlib

# Each tile holds two degrees, plus a one-sample halo for interpolation.
width, height, side = 21600, 10800, 120
count = (width // side) * (height // side)
with zipfile.ZipFile(sys.argv[1]) as src, open(sys.argv[2], "wb") as out:
    with src.open("etopo1_ice_c_i2.bin") as data:
        raw = data.read()
    assert len(raw) == 2 * width * height
    out.seek(4 * (count + 1))
    starts = []
    for top in range(0, height, side):
        rows = []
        for row in range(top - 1, top + side + 1):
            pos = 2 * width * max(0, min(height - 1, row))
            # Do not package deep-ocean bathymetry as usable trail heights.
            values = array("h", raw[pos:pos + 2 * width])
            if sys.byteorder != "little":
                values.byteswap()
            land = array("h", (v if v >= -500 else -32768 for v in values))
            if sys.byteorder != "little":
                land.byteswap()
            line = land.tobytes()
            rows.append(line[-2:] + line + line[:2])
        for x in range(0, 2 * width, 2 * side):
            tile = b"".join(row[x:x + 2 * (side + 2)] for row in rows)
            starts.append(out.tell())
            out.write(zlib.compress(tile, 6))
    starts.append(out.tell())
    out.seek(0)
    out.write(struct.pack("<%dI" % (count + 1), *starts))
