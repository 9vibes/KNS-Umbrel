# Fieldbook terrain

Missing elevations use a local copy of the NOAA ETOPO1 ice surface relief grid. The grid spacing is one arc minute, roughly 1.85 km north to south. Interpolation gives an approximate profile and can miss short climbs. The optional **Improve detail** action retrieves zoom 12 Mapzen Terrarium tiles on Amazon S3 via Umbrel after confirmation. The provider sees requested tile areas and the server IP. The browser keeps the source GPX intact. See [provider credits](../static/ui/terrain-credits.txt).

For a source checkout run the following from the web directory. The store image already includes the resulting data.

```sh
curl -fL --retry 3 https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO1/data/ice_surface/cell_registered/binary/etopo1_ice_c_i2.zip -o /tmp/etopo1_ice_c_i2.zip
echo 'dcad80619f91773d0ba9c159f6d7b504664a42f0222c059689ea8efc207dd25d  /tmp/etopo1_ice_c_i2.zip' | shasum -a 256 -c - &&
python3 fieldbook-terrain/pack.py /tmp/etopo1_ice_c_i2.zip fieldbook-terrain/relief.bin
```

Adapted from Amante, C. and B. W. Eakins (2009), ETOPO1 1 Arc-Minute Global Relief Model, Procedures, Data Sources and Analysis. NOAA National Centers for Environmental Information. [Dataset](https://doi.org/10.7289/V5C8276M) accessed 2026-12-27. Fieldbook packs two-degree tiles with a one-cell overlap and masks depths below −500 m. No NOAA endorsement is implied.
