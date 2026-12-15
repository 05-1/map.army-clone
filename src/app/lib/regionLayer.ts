// Regions in play on any map page: each owned region filled in its owner's colour (~35%), neutral ones unfilled;
// borders between different owners drawn thick and dark (the front lines), borders inside one owner's land thin.
// Shapes come from regions.json (shipped with the site, see scripts/build-regions.mjs); the server sends only
// codes and owners. Front lines are found from shared edges: the file keeps borders identical on both sides.
import type { Feature, FeatureCollection, MultiLineString } from 'geojson';
import type { GeoJSONSource, LayerSpecification, Map as MlMap } from 'maplibre-gl';
import { inZone } from './submissions';
import type { Pos, RegionView } from './types';

export interface RegionShape {
  id: string;
  name: string;
  country: string;
  a3: string;
  kind: string | null;
  capital: boolean;
  geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
}
type Shape = RegionShape & { box: [number, number, number, number] };

let file: Promise<Map<string, Shape>> | null = null;
let ready: Map<string, Shape> | null = null;
/** regions.json, about 2.5 MB, fetched once and only when needed. */
export function loadRegions(): Promise<Map<string, Shape>> {
  return (file ??= fetch(new URL('regions.json', document.baseURI)).then(async (r) => {
    if (!r.ok) throw new Error(`Could not load the region list (HTTP ${r.status})`);
    const all = (await r.json()) as RegionShape[];
    ready = new Map(all.map((x) => {
      let w = 180, s = 90, e = -180, n = -90;
      for (const poly of x.geometry.coordinates) for (const [lng, lat] of poly[0]) { w = Math.min(w, lng); e = Math.max(e, lng); s = Math.min(s, lat); n = Math.max(n, lat); }
      return [x.id, { ...x, box: [w, s, e, n] }];
    }));
    return ready;
  }).catch((e) => { file = null; throw e; }));
}

const SRC = 'regions';
const LINES = 'regions-lines';
const NEUTRAL = '#8794a4';
const LAYERS = [
  { id: 'regions-fill', type: 'fill', source: SRC, filter: ['get', 'owned'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.35 } },
  { id: 'regions-inner', type: 'line', source: LINES, filter: ['==', ['get', 'k'], 'inner'], paint: { 'line-color': '#ffffff', 'line-width': 0.5, 'line-opacity': 0.25 } },
  { id: 'regions-edge', type: 'line', source: LINES, filter: ['==', ['get', 'k'], 'edge'], paint: { 'line-color': '#ffffff', 'line-width': 0.8, 'line-opacity': 0.35 } },
  { id: 'regions-front-halo', type: 'line', source: LINES, filter: ['==', ['get', 'k'], 'front'],
    paint: { 'line-color': '#000000', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.5, 8, 5], 'line-opacity': 0.75 } },
  { id: 'regions-front', type: 'line', source: LINES, filter: ['==', ['get', 'k'], 'front'],
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 1, 8, 2], 'line-opacity': 0.9 } },
] as unknown as LayerSpecification[];

const ownerKey = (r: RegionView) => (r.owner ? `p:${r.owner}` : r.owner_team ? `t:${r.owner_team}` : 'none');

/** Lines between regions: 'front' between different owners (neutral counts as an owner), 'inner' within one owner, 'edge' at the coast or the edge of play. */
export function regionLines(list: readonly RegionView[], shapes: Map<string, Shape>): FeatureCollection<MultiLineString> {
  const seg = new Map<string, { a: Pos; b: Pos; owners: string[] }>();
  const k = (p: number[]) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  for (const r of list) {
    const s = shapes.get(r.code);
    if (!s) continue;
    const o = ownerKey(r);
    for (const poly of s.geometry.coordinates) for (const ring of poly) for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      const ka = k(a), kb = k(b);
      if (ka === kb) continue;
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const cur = seg.get(key);
      if (cur) cur.owners.push(o);
      else seg.set(key, { a: [a[0], a[1]], b: [b[0], b[1]], owners: [o] });
    }
  }
  const out: Record<'front' | 'inner' | 'edge', Pos[][]> = { front: [], inner: [], edge: [] };
  for (const v of seg.values()) {
    const kind = v.owners.length < 2 ? 'edge' : v.owners.every((x) => x === v.owners[0]) ? 'inner' : 'front';
    out[kind].push([v.a, v.b]);
  }
  return {
    type: 'FeatureCollection',
    features: (Object.keys(out) as (keyof typeof out)[]).map((kind): Feature<MultiLineString> => ({ type: 'Feature', properties: { k: kind }, geometry: { type: 'MultiLineString', coordinates: out[kind] } })),
  };
}

/** Draw the regions (null, empty or hidden removes them). Safe to call repeatedly; the newest call wins. */
let seq = 0;
export async function setRegions(map: MlMap, list: readonly RegionView[] | null | undefined, show = true) {
  const n = ++seq;
  const clear = () => {
    for (const l of [...LAYERS].reverse()) if (map.getLayer(l.id)) map.removeLayer(l.id);
    for (const s of [SRC, LINES]) if (map.getSource(s)) map.removeSource(s);
  };
  if (!list?.length || !show) return clear();
  let shapes: Map<string, Shape>;
  try {
    shapes = await loadRegions();
  } catch {
    return; // no region file: no overlay
  }
  if (n !== seq || !map.getStyle()) return;
  const fills: FeatureCollection = {
    type: 'FeatureCollection',
    features: list.flatMap((r) => {
      const s = shapes.get(r.code);
      return s ? [{ type: 'Feature' as const, geometry: s.geometry, properties: { code: r.code, owned: !!(r.owner || r.owner_team), color: r.color ?? NEUTRAL } }] : [];
    }),
  };
  const lines = regionLines(list, shapes);
  const a = map.getSource(SRC) as GeoJSONSource | undefined;
  const b = map.getSource(LINES) as GeoJSONSource | undefined;
  if (a && b) {
    a.setData(fills);
    b.setData(lines);
    return;
  }
  clear();
  map.addSource(SRC, { type: 'geojson', data: fills });
  map.addSource(LINES, { type: 'geojson', data: lines });
  // Above the basemap and the terrain overlay, below every map object.
  const first = map.getStyle().layers.find((l) => l.id !== 'bg' && !l.id.startsWith('bm-') && !l.id.startsWith('terrain-') && !l.id.startsWith('regions-'))?.id;
  for (const l of LAYERS) map.addLayer(l, first);
}

/** Owners shown on the map, for the legend: name and colour, with how many regions each holds. */
export function regionLegend(list: readonly RegionView[] | null | undefined): { name: string; color: string; n: number }[] {
  const m = new Map<string, { name: string; color: string; n: number }>();
  for (const r of list ?? []) {
    if (!r.owner && !r.owner_team) continue;
    const key = ownerKey(r);
    const cur = m.get(key) ?? { name: r.owner_name ?? '?', color: r.color ?? NEUTRAL, n: 0 };
    cur.n++;
    m.set(key, cur);
  }
  const neutral = (list ?? []).filter((r) => !r.owner && !r.owner_team).length;
  return [...m.values()].sort((x, y) => y.n - x.n).concat(neutral ? [{ name: 'Neutral', color: 'transparent', n: neutral }] : []);
}

/**
 * Is this point on land, judged by the regions in play? null when unknown (no regions, or the file is still
 * loading, or a region in play is missing from the file). The server applies the same rule with PostGIS.
 */
export function onLand(list: readonly RegionView[] | null | undefined, p: Pos): boolean | null {
  if (!list?.length) return null;
  if (!ready) {
    void loadRegions().catch(() => {});
    return null;
  }
  let unknown = false;
  const land = list.some((r) => {
    const s = ready!.get(r.code);
    if (!s) return (unknown = true), false;
    const [w, so, e, n] = s.box;
    return p[0] >= w && p[0] <= e && p[1] >= so && p[1] <= n && inZone(s.geometry as never, p);
  });
  return land ? true : unknown ? null : false;
}

/** The region in play at this point (for the facility-building preview). */
export function regionAt(list: readonly RegionView[] | null | undefined, p: Pos): RegionView | null {
  if (!list?.length || !ready) return null;
  return list.find((r) => {
    const s = ready!.get(r.code);
    if (!s) return false;
    const [w, so, e, n] = s.box;
    return p[0] >= w && p[0] <= e && p[1] >= so && p[1] <= n && inZone(s.geometry as never, p);
  }) ?? null;
}
