# Fieldbook offline trailhead index

Fieldbook reads this index on the server. A saved location takes precedence. Otherwise, a trail starts in a U.S. incorporated place, township or town, census-designated place, or county, in that order. The boundaries are generalized, and labels can be approximate near a border. Outside the covered areas, a town center within 35 km is shown with “Near”. A trail without a matching place can still show its starting coordinates.

## Sources and credits

- [U.S. Census Bureau, 2024 Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html), 1:500,000. Fieldbook simplifies and quantizes place, county subdivision and county boundaries. These labels are for orientation.
- [GeoNames geographical database](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The index selects populated places outside the United States, joins country and administrative region names, rounds coordinates and groups entries geographically. The source database changes over time. Neither data provider endorses Fieldbook.

## Rebuild

The packaged index requires no download at runtime. To regenerate it, use Python 3 with pyshp 3.2 and Shapely 2.2. From the web project run the following in a shell with an empty temporary directory.

```sh
data=$(mktemp -d)
for part in place cousub county; do
  curl -fLsS "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_${part}_500k.zip" -o "$data/$part.zip"
done
for filename in cities500.zip admin1CodesASCII.txt countryInfo.txt; do
  curl -fLsS "https://download.geonames.org/export/dump/$filename" -o "$data/$filename"
done
python3 fieldbook-places/build.py "$data"
node fieldbook-places/check.mjs
```

The first four bytes of places.bin give the little-endian size of the JSON header. Its tile offsets are relative to the end of the header. Each gzip member contains the boundaries and town centers for one geographic tile. Only public geography is included.
