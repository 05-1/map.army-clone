// Territory and naval rules against the real setup.sql (PGlite + PostGIS): countries loaded by the owner,
// ships at sea and ground units on land, capture by uncontested presence over N turns, bases following the
// land with their squadrons relocated, held countries as spawn zones, rollback, and ships fighting.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveCombat, type CombatInputs } from '../app/lib/combat';

const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`;
const OWNER = U('0a'), A1 = U('a1'), A2 = U('a2');
const ANONS = new Set([A1, A2]);
const SETUP = readFileSync(resolve(__dirname, '../supabase/setup.sql'), 'utf8');

type Row = Record<string, any>;
let db: PGlite;
const id: Record<string, string> = {};

async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(uid ? { sub: uid, is_anonymous: ANONS.has(uid) } : {})]);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const q = async (sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows;
const J = (v: unknown) => JSON.stringify(v);
const pt = (lng: number, lat: number) => ({ type: 'Point', coordinates: [lng, lat] });
const uuid = () => crypto.randomUUID();
const rpc = (uid: string | null, fn: string, ...args: unknown[]) =>
  as(uid, async () => (await q(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`,
    args.map((a) => (a !== null && typeof a === 'object' && !Array.isArray(a) ? JSON.stringify(a) : a))))[0].r);
const save = (uid: string, player: string, changes: unknown[]) => rpc(uid, 'save_draft', player, J(changes));
const state = (uid: string, player: string) => rpc(uid, 'get_player_state', player) as Promise<Row>;
const turn = async () => (await q(`select * from public.turns where map_id = $1 and status in ('open','locked')`, [id.map]))[0];
const squad = async (sid: string) => (await q('select q.*, f.geometry from public.air_units q join public.features f on f.id = q.feature_id where q.feature_id = $1', [sid]))[0];

async function playTurn() {
  const t = await turn();
  if (t.status === 'open') await rpc(OWNER, 'lock_turn', t.id);
  for (const p of [id.p1, id.p2]) await rpc(OWNER, 'review_draft', t.id, p, J({ ready: true }));
  const inputs = (await rpc(OWNER, 'get_combat_inputs', t.id)) as CombatInputs;
  const data = { salt: 'air', salts: {}, edits: {} };
  const result = resolveCombat(inputs, data);
  await rpc(OWNER, 'save_combat_preview', t.id, J({ data, result }));
  await rpc(OWNER, 'push_turn', t.id);
  return { inputs, result };
}

beforeAll(async () => {
  db = new PGlite({ extensions: { postgis } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable
      as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values ('${OWNER}', 'owner@example.com', now()), ('${A1}', null, null), ('${A2}', null, null);
  `);
  await db.exec(SETUP);
  await rpc(OWNER, 'claim_owner');
  id.map = (await as(OWNER, () => q(`select * from public.create_map('Land and sea')`)))[0].id;
  id.layer = (await q('select id from public.layers where map_id = $1', [id.map]))[0].id;
  for (const [k, name, team, uid] of [['p1', 'Blue', 'Blue', A1], ['p2', 'Red', 'Red', A2]] as const) {
    const r = (await as(OWNER, () => q('select * from public.create_player($1, $2, $3)', [id.map, name, team])))[0];
    id[k] = r.id;
    expect((await rpc(uid, 'claim_invite', r.invite_token, null)).ok).toBe(true);
  }
});

const sq = (x0: number, y0: number, x1: number, y1: number) => ({ type: 'MultiPolygon', coordinates: [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]] });
const holder = async (name: string) => (await q('select holder_player_id h, pending_turns n from public.territories where name = $1', [name]))[0];
const mk = async (k: string, lng: number, lat: number, owner: string | null, sidc: string) => {
  id[k] = (await as(OWNER, () => q(`insert into public.features (map_id, layer_id, kind, geometry, props, owner_player_id) values ($1, $2, 'symbol', $3, $4, $5) returning id`,
    [id.map, id.layer, J(pt(lng, lat)), J({ name: k, sidc }), owner])))[0].id;
};
const move = (fid: string, lng: number, lat: number, extra: Record<string, unknown> = {}) => ({ op: 'update', feature_id: fid, payload: { geometry: pt(lng, lat), ...extra } });

describe('territory and naval', () => {
  it('the owner loads countries and sets holders; everyone sees them', async () => {
    expect(await rpc(OWNER, 'save_territories', id.map, J({ countries: [{ name: 'Westland', geometry: sq(0, 0, 2, 2) }, { name: 'Eastland', geometry: sq(3, 0, 5, 2) }] }))).toBe(2);
    expect(await rpc(OWNER, 'save_territories', id.map, J({ countries: [{ name: 'Westland', geometry: sq(0, 0, 2.2, 2) }] }))).toBe(1);   // reload keeps the rest
    const all = await rpc(OWNER, 'get_territories', id.map);
    expect(all.map((t: Row) => t.name)).toEqual(['Eastland', 'Westland']);
    id.west = all.find((t: Row) => t.name === 'Westland').id;
    id.east = all.find((t: Row) => t.name === 'Eastland').id;
    await rpc(OWNER, 'set_territory', id.east, J({ holder_player_id: id.p2 }));
    await expect(rpc(A1, 'set_territory', id.east, J({ holder_player_id: id.p1 }))).rejects.toThrow(/not authorised/);
    id.tankT = await rpc(OWNER, 'save_unit_template', id.map, J({ name: 'MBT', max_strength: 1000, armor: 20, sidc: 'SFGPUCA----F---', weapon_ids: [] }));
    id.gun = await rpc(OWNER, 'save_weapon', id.map, J({ name: 'Harpoon', attacks: 150, ap: 25, range_m: 120000, indirect: false }));
    id.shipT = await rpc(OWNER, 'save_unit_template', id.map, J({ name: 'Frigate', max_strength: 1500, armor: 10, category: 'naval', sidc: 'SFSPCLFF-------', weapon_ids: [id.gun] }));
    id.baseT = await rpc(OWNER, 'save_unit_template', id.map, J({ name: 'Air base', max_strength: 3000, armor: 10, sidc: 'SFGPIBA----H---', air_capacity: 2 }));
    id.af = await rpc(OWNER, 'save_airframe', id.map, J({ name: 'F-16', radius_m: 900000, speed_m: 4000000 }));
    await mk('blueTank', 1, 1, id.p1, 'SFGPUCA----F---');
    await mk('redTank', 4.5, 1.5, id.p2, 'SFGPUCA----F---');
    await mk('blueShip', 2.6, 1, id.p1, 'SFSPCLFF-------');
    await mk('redShip', 2.7, 1.2, id.p2, 'SFSPCLFF-------');
    await mk('redBase', 4, 1, id.p2, 'SFGPIBA----H---');
    await mk('blueBase', 0.5, 0.5, id.p1, 'SFGPIBA----H---');
    id.redSq = await rpc(OWNER, 'save_squadron', id.map, J({ name: 'Red sq', owner_player_id: id.p2, airframe_id: id.af, state: 'landed', base_feature_id: id.redBase, aircraft: 4 }));
    await rpc(OWNER, 'open_turn', id.map, J({}));
    const s = await rpc(A1, 'get_player_state', id.p1);
    expect(s.territories.find((t: Row) => t.name === 'Eastland')).toMatchObject({ holder: id.p2, holder_name: 'Red' });
    expect(s.territories[0].pending_turns).toBeUndefined();                       // owner-only detail
  });

  it('ships stay at sea, ground units on land', async () => {
    await expect(save(A1, id.p1, [move(id.blueTank, 2.5, 1)])).rejects.toThrow(/has to stay on land/);
    await expect(save(A1, id.p1, [move(id.blueShip, 1.5, 1)])).rejects.toThrow(/stay at sea/);
    expect((await save(A1, id.p1, [move(id.blueShip, 2.55, 1)])).count).toBe(1);
    await expect(save(A1, id.p1, [move(id.blueShip, -0.5, 1)])).rejects.toThrow(/cannot sail across land \(Westland\)/);
    expect((await save(A1, id.p1, [move(id.blueShip, 2.6, 2.5)])).count).toBe(1);   // along the coast and around: fine
    await rpc(OWNER, 'save_combat_settings', id.map, J({ sea_check: false }));
    expect((await save(A1, id.p1, [move(id.blueShip, 1.5, 1)])).count).toBe(1);  // the owner switched it off
    await rpc(OWNER, 'save_combat_settings', id.map, J({ sea_check: true }));
    await expect(rpc(OWNER, 'save_combat_settings', id.map, J({ capture_bases: 'burn' }))).rejects.toThrow(/captured or destroyed/);
  });

  it('ships fight in the same engine: a declared attack on an enemy ship starts an engagement', async () => {
    await save(A1, id.p1, [{ op: 'update', feature_id: id.blueShip, payload: { attacks: [{ slot: 0, target: id.redShip }] } }]);
    await save(A2, id.p2, []);
    const { result } = await playTurn();
    const eng = result.engagements.find((e) => e.units.some((u) => u.fid === id.blueShip));
    expect(eng?.units.map((u) => u.fid).sort()).toEqual([id.blueShip, id.redShip].sort());
    expect(result.units.find((u) => u.id === id.redShip)!.after).toBeLessThan(1500);
    expect(await holder('Westland')).toMatchObject({ h: id.p1 });                 // Blue's tank stood there alone
    expect((await state(A1, id.p1)).combat.report.territory[0]).toMatchObject({ name: 'Westland', to_name: 'Blue' });
  });

  it('capture takes the set number of uncontested turns; the base follows the land and its squadron relocates', async () => {
    await rpc(OWNER, 'save_combat_settings', id.map, J({ capture_turns: 2 }));
    await as(OWNER, () => q('delete from public.features where id = $1', [id.redTank]));      // Eastland's defenders are gone
    await save(A1, id.p1, [move(id.blueTank, 3.5, 1)]);
    await save(A2, id.p2, []);
    await playTurn();
    expect(await holder('Eastland')).toMatchObject({ h: id.p2, n: 1 });          // one turn of two
    await save(A1, id.p1, []);
    await save(A2, id.p2, []);
    await playTurn();
    expect(await holder('Eastland')).toMatchObject({ h: id.p1, n: 0 });
    const base = (await q('select owner_player_id from public.features where id = $1', [id.redBase]))[0];
    expect(base.owner_player_id).toBe(id.p1);                                     // captured
    const rsq = (await q('select base_feature_id, stranded from public.air_units where feature_id = $1', [id.redSq]))[0];
    expect(rsq).toMatchObject({ base_feature_id: null, stranded: true });       // Red has no other base
    const rep = (await state(A2, id.p2)).combat.report.territory;
    expect(rep.map((e: Row) => e.base ?? e.name)).toEqual(['Eastland', 'redBase']);
  });

  it('a held country marked as a spawn zone takes the holder\'s purchases', async () => {
    id.item = await rpc(OWNER, 'save_tech_item', id.map, J({ name: 'Tank', category: 'unit', spawn_cost: 1, research_cost: 0, buyable: true, placement: 'zone', template_id: id.tankT, sidc: 'SFGPUCA----F---' }));
    await rpc(OWNER, 'set_player_points', id.p1, 10, 0);
    const buy = (lng: number) => ({ op: 'create', feature_id: uuid(), payload: { kind: 'symbol', geometry: pt(lng, 1), purchase_id: id.item, props: { sidc: 'SFGPUCA----F---' } } });
    await expect(save(A1, id.p1, [buy(4.5)])).rejects.toThrow(/spawn zones/);
    await rpc(OWNER, 'set_territory', id.east, J({ spawn: true }));
    expect((await save(A1, id.p1, [buy(4.5)])).count).toBe(1);
    expect((await state(A1, id.p1)).spawn_zones.some((z: Row) => z.name === 'Eastland')).toBe(true);
    await expect(save(A2, id.p2, [buy(4.5)])).rejects.toThrow(/spawn zones|not researched/);
    await save(A1, id.p1, []);
  });

  it('rollback restores who held what; backups carry the countries', async () => {
    await rpc(OWNER, 'rollback_to', id.map, 1);
    expect(await holder('Eastland')).toMatchObject({ h: id.p2 });
    expect(await holder('Westland')).toMatchObject({ h: id.p1 });
    const backup = await rpc(OWNER, 'export_campaign', id.map);
    expect(backup.territories).toHaveLength(2);
    expect(backup.territories[0].geometry.type).toBe('MultiPolygon');
  });
});
