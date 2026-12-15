// Builds public/regions.json: every state / province of the world (Natural Earth 1:10m admin-1, public domain),
// simplified, with its country and a flag on the province that holds the country's capital.
//
//   1. Download (no key): ne_10m_admin_1_states_provinces.geojson and ne_10m_populated_places_simple.geojson
//      from https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
//   2. Simplify with shared borders kept (mapshaper, https://github.com/mbloch/mapshaper):
//      mapshaper admin1.geojson -filter-fields adm1_code,name,admin,adm0_a3,type_en -simplify 6% keep-shapes planar
//        -clean -o format=geojson precision=0.001 regions_s.geojson
//   3. node scripts/build-regions.mjs regions_s.geojson places.geojson public/regions.json
import { readFileSync, writeFileSync } from 'node:fs';

const [, , regionsPath, placesPath, outPath] = process.argv;
const regions = JSON.parse(readFileSync(regionsPath, 'utf8')).features;
const places = JSON.parse(readFileSync(placesPath, 'utf8')).features;

const inRing = (ring, [x, y]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const contains = (g, p) => polys(g).some((poly) => inRing(poly[0], p) && !poly.slice(1).some((h) => inRing(h, p)));
const dist2 = (g, [x, y]) => Math.min(...polys(g).flatMap((poly) => poly[0].map(([a, b]) => (a - x) ** 2 + (b - y) ** 2)));

// The capital of each country: its "Admin-0 capital" (else an alternative capital).
const capitals = new Map();
for (const f of places) {
  const p = f.properties;
  if (!p.featurecla?.startsWith('Admin-0 capital')) continue;
  if (capitals.has(p.adm0_a3) && p.featurecla !== 'Admin-0 capital') continue;
  capitals.set(p.adm0_a3, f.geometry.coordinates);
}

const out = [];
const capitalOf = new Map();
for (const f of regions) {
  if (!f.geometry) continue;
  const p = f.properties;
  out.push({ id: p.adm1_code, name: p.name || p.adm1_code, country: p.admin, a3: p.adm0_a3, kind: p.type_en || null, capital: false,
    geometry: f.geometry.type === 'Polygon' ? { type: 'MultiPolygon', coordinates: [f.geometry.coordinates] } : f.geometry });
}
for (const [a3, pt] of capitals) {
  const mine = out.filter((r) => r.a3 === a3);
  if (!mine.length) continue;
  // The province around the capital; for a capital on the coast that simplification left outside, the nearest one.
  const hit = mine.find((r) => contains(r.geometry, pt)) ?? mine.sort((a, b) => dist2(a.geometry, pt) - dist2(b.geometry, pt))[0];
  hit.capital = true;
  capitalOf.set(a3, hit.name);
}
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
writeFileSync(outPath, JSON.stringify(out));
console.log(`${out.length} regions, ${capitalOf.size} capitals flagged, ${(JSON.stringify(out).length / 1e6).toFixed(1)} MB`);
