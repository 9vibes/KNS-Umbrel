import { PMTiles } from 'pmtiles';
import { leafletLayer } from 'protomaps-leaflet';

const world = new PMTiles('/maps/world.pmtiles');
let region;
function status(text) {
  const el = document.getElementById('protoStatus');
  if (el) el.textContent = text;
}
async function regional() {
  try {
    const response = await fetch('/maps/region.pmtiles', {method:'HEAD'});
    if (response.status === 204) return null;
    if (!response.ok) throw Error();
    const url = new PMTiles('/maps/region.pmtiles');
    const h = await url.getHeader();
    if (h.tileType !== 1 || h.maxZoom < 1) throw Error();
    status('Local · Regional map');
    return {url, maxDataZoom: h.maxZoom, minZoom: h.minZoom ? h.minZoom + 1 : 0,
      bounds: [[h.minLat,h.minLon],[h.maxLat,h.maxLon]], zIndex: 2};
  } catch {
    status('Regional map unavailable · World overview');
    return null;
  }
}
export function layer() {
  const group = L.layerGroup();
  let active = false;
  const draw = async () => {
    const local = await (region ??= regional());
    if (!active) return;
    group.clearLayers();
    const flavor = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    for (const config of [{url: world, maxDataZoom: 6, zIndex: 1}, local]) {
      if (!config) continue;
      const url = {async getZxy(...args) {
        try { return await config.url.getZxy(...args); }
        catch (err) {
          if (err.name !== 'AbortError') status('Local map data unavailable');
          throw err;
        }
      }};
      group.addLayer(leafletLayer({...config, url, flavor, maxZoom:21,
        attribution: '<a href="https://protomaps.com">Protomaps</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'}));
    }
  };
  const observer = new MutationObserver(draw);
  group.on('add', () => {
    active = true;
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    draw();
  });
  group.on('remove', () => { active = false; observer.disconnect(); group.clearLayers(); });
  return group;
}
