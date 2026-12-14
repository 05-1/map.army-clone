// Countries in play on any map page: each held one tinted in its holder's colour, unheld ones outlined.
// Shapes come from countries.json (shipped with the site); the server only sends names and holders.
import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, LayerSpecification, Map as MlMap } from 'maplibre-gl';
import { loadCountries, type Country } from './countries';
import { inZone } from './submissions';
import type { Pos, TerritoryView } from './types';

const SRC = 'territory';
const NEUTRAL = '#8794a4';
const LAYERS = [
  { id: 'territory-fill', type: 'fill', source: SRC, filter: ['get', 'held'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.13 } },
  { id: 'territory-line', type: 'line', source: SRC, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'held'], 1.6, 1], 'line-opacity': 0.75,
    'line-dasharray': [3, 2] } },
] as unknown as LayerSpecification[];

type Shape = Country & { box: [number, number, number, number] };
let byName: Map<string, Shape> | null = null;
async function shapes(): Promise<Map<string, Shape>> {
  if (!byName) {
    byName = new Map((await loadCountries()).map((c) => {
      let w = 180, s = 90, e = -180, n = -90;
      for (const poly of c.geometry.coordinates) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      return [c.name, { ...c, box: [w, s, e, n] }];
    }));
  }
  return byName;
}

/** Draw the countries (null or empty removes them). Safe to call repeatedly; the newest call wins. */
let seq = 0;
export async function setTerritories(map: MlMap, list: readonly TerritoryView[] | null | undefined) {
  const n = ++seq;
  if (!list?.length) {
    for (const l of LAYERS) if (map.getLayer(l.id)) map.removeLayer(l.id);
    if (map.getSource(SRC)) map.removeSource(SRC);
    return;
  }
  let all: Map<string, Shape>;
  try {
    all = await shapes();
  } catch {
    return; // no country file: no overlay
  }
  if (n !== seq || !map.getStyle()) return;
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: list.flatMap((t) => {
      const c = all.get(t.name);
      return c ? [{ type: 'Feature' as const, geometry: c.geometry, properties: { name: t.name, held: !!t.holder, color: t.holder ? t.color ?? NEUTRAL : NEUTRAL } }] : [];
    }),
  };
  const src = map.getSource(SRC) as GeoJSONSource | undefined;
  if (src) return src.setData(fc);
  map.addSource(SRC, { type: 'geojson', data: fc });
  // Above the basemap and the terrain overlay, below every map object.
  const first = map.getStyle().layers.find((l) => l.id !== 'bg' && !l.id.startsWith('bm-') && !l.id.startsWith('terrain-'))?.id;
  for (const l of LAYERS) map.addLayer(l, first);
}

/**
 * Is this point on land, judged by the countries in play? null when unknown (no countries loaded yet, or the
 * file is still loading). The server applies the same rule with PostGIS.
 */
export function onLand(list: readonly TerritoryView[] | null | undefined, p: Pos): boolean | null {
  if (!list?.length || !byName) {
    if (list?.length) void shapes().catch(() => {});
    return null;
  }
  let unknown = false;
  const land = list.some((t) => {
    const c = byName!.get(t.name);
    if (!c) return (unknown = true), false;
    const [w, s, e, n] = c.box;
    return p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n && inZone(c.geometry, p);
  });
  // A country in play with no shape here (renamed on the server): only the server can tell.
  return land ? true : unknown ? null : false;
}
