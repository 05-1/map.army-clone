// Regions against the real setup.sql (PGlite + PostGIS): states and provinces put in play, starting ownership by
// country (player, team, neutral), capture by a ground unit with no enemy unit of any type inside, first-capture
// SP bonus in the points ledger, capital loss and surrender with front lines kept, the owner's push preview and
// overrides, can_build_in, ships at sea, rollback and backups.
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
  for (const [k, name, team, uid] of [['p1', 'Blue', 'Blue', A1], ['p2', 'Red', 'Red', A2], ['p3', 'Blue two', 'Blue', null]] as const) {
    const r = (await as(OWNER, () => q('select * from public.create_player($1, $2, $3)', [id.map, name, team])))[0];
    id[k] = r.id;
    if (uid) expect((await rpc(uid, 'claim_invite', r.invite_token, null)).ok).toBe(true);
  }
});

const box = (x0: number, y0: number, x1: number, y1: number) => ({ type: 'MultiPolygon', coordinates: [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]] });
const reg = (code: string, a3: string, country: string, x: number, y: number, capital = false) => ({ code, name: code, country, a3, capital, geometry: box(x, y, x + 1, y + 1) });
const R = async (code: string) => (await q(`select r.*, p.name owner_name from public.regions r left join public.players p on p.id = r.owner_player_id where code = $1`, [code]))[0];
const sp = async (pid: string) => (await q('select spawn_points from public.players where id = $1', [pid]))[0].spawn_points;
const mk = async (k: string, lng: number, lat: number, owner: string | null, sidc = 'SFGPUCA----F---') => {
  id[k] = (await as(OWNER, () => q(`insert into public.features (map_id, layer_id, kind, geometry, props, owner_player_id) values ($1, $2, 'symbol', $3, $4, $5) returning id`,
    [id.map, id.layer, J(pt(lng, lat)), J({ name: k, sidc }), owner])))[0].id;
};
const move = (fid: string, lng: number, lat: number) => ({ op: 'update', feature_id: fid, payload: { geometry: pt(lng, lat) } });
const draftOf = async (pid: string, uid: string, changes: unknown[]) => { await save(uid, pid, changes); };
/** Lock the turn and mark every draft ready, as the owner does before reviewing; returns the turn. */
const ready = async () => {
  const t = await turn();
  if (t.status === 'open') await rpc(OWNER, 'lock_turn', t.id);
  for (const p of [id.p1, id.p2]) await rpc(OWNER, 'review_draft', t.id, p, J({ ready: true }));
  return t;
};

describe('regions', () => {
  it('the owner puts regions in play and assigns countries to a team, a player or nobody', async () => {
    expect(await rpc(OWNER, 'save_regions', id.map, J({ regions: [
      reg('A1', 'AAA', 'Aland', 0, 0, true), reg('A2', 'AAA', 'Aland', 1, 0), reg('A3', 'AAA', 'Aland', 2, 0),
      reg('B1', 'BBB', 'Bland', 0, 1, true), reg('B2', 'BBB', 'Bland', 1, 1),
      reg('C1', 'CCC', 'Cland', 3, 0), reg('C2', 'CCC', 'Cland', 4, 0, true),
    ] }))).toBe(7);
    await rpc(OWNER, 'set_country', id.map, 'AAA', J({ owner_team: 'Red' }));
    await rpc(OWNER, 'set_country', id.map, 'BBB', J({ owner_player_id: id.p1 }));
    await rpc(OWNER, 'set_country', id.map, 'BBB', J({ capital: 'B2' }));                  // capital override
    expect((await R('B2')).capital).toBe(true);
    expect((await R('B1')).capital).toBe(false);
    await expect(rpc(OWNER, 'set_country', id.map, 'BBB', J({ capital: 'A1' }))).rejects.toThrow(/one of that country's regions/);
    await rpc(OWNER, 'set_region', (await R('A3')).id, J({ bonus_sp: 25 }));
    await expect(rpc(A1, 'set_region', (await R('A3')).id, J({ owner_player_id: id.p1 }))).rejects.toThrow(/not authorised/);
    id.tankT = await rpc(OWNER, 'save_unit_template', id.map, J({ name: 'MBT', max_strength: 1000, armor: 20, sidc: 'SFGPUCA----F---' }));
    id.shipT = await rpc(OWNER, 'save_unit_template', id.map, J({ name: 'Frigate', max_strength: 1500, armor: 10, category: 'naval', sidc: 'SFSPCLFF-------' }));
    await mk('blueTank', 0.5, 1.5, id.p1);
    await mk('redTank', 0.5, 0.5, id.p2);
    await mk('redTank2', 1.5, 0.5, id.p2);
    await mk('blue2Tank', 1.5, 1.5, id.p3);
    await mk('blueShip', 1.5, -0.5, id.p1, 'SFSPCLFF-------');
    await rpc(OWNER, 'open_turn', id.map, J({}));
    const s = await state(A1, id.p1);
    expect(s.regions).toHaveLength(7);
    expect(s.regions.find((r: Row) => r.code === 'A1')).toMatchObject({ owner: null, owner_team: 'Red', owner_name: 'Red', capital: true });
    expect(s.regions.find((r: Row) => r.code === 'B1')).toMatchObject({ owner: id.p1, owner_name: 'Blue' });
    expect(s.regions[0].ever_captured).toBeUndefined();                          // owner-only detail
  });

  it('a neutral region falls to one ground unit and pays its first-capture bonus once', async () => {
    const before = await sp(id.p1);
    await draftOf(id.p1, A1, [move(id.blueTank, 3.5, 0.5)]);
    await save(A2, id.p2, []);
    const t = await ready();
    const pre = await rpc(OWNER, 'get_capture_preview', t.id);
    expect(pre.flips).toEqual([expect.objectContaining({ name: 'C1', to: id.p1, bonus: 10 })]);
    await playTurn();
    expect(await R('C1')).toMatchObject({ owner_name: 'Blue', ever_captured: true });
    expect(await sp(id.p1)).toBe(before + 10);
    expect((await state(A1, id.p1)).ledger[0]).toMatchObject({ spawn: 10, note: 'First capture of C1' });
    // Leaving does not give it up.
    await draftOf(id.p1, A1, [move(id.blueTank, 0.5, 1.5)]);
    await save(A2, id.p2, []);
    await playTurn();
    expect(await R('C1')).toMatchObject({ owner_name: 'Blue' });
  });

  it('teammates do not capture from each other; any enemy unit inside blocks; recapture pays nothing', async () => {
    await draftOf(id.p1, A1, [move(id.blueTank, 1.5, 0.6)]);                     // into A2, where Red's second tank stands
    await save(A2, id.p2, []);
    const pre = await rpc(OWNER, 'get_capture_preview', (await ready()).id);
    expect(pre.flips.map((f: Row) => f.name)).not.toContain('A2');              // contested
    expect(pre.flips.map((f: Row) => f.name)).not.toContain('B2');              // Blue two stands in Blue's region: teammates
    await playTurn();
    expect(await R('A2')).toMatchObject({ owner_team: 'Red' });
    // Into A3 (bonus 25): taken; then Red takes it back: no bonus the second time.
    await draftOf(id.p1, A1, [move(id.blueTank, 2.5, 0.5)]);
    await save(A2, id.p2, []);
    await playTurn();
    expect(await R('A3')).toMatchObject({ owner_name: 'Blue' });
    const redBefore = await sp(id.p2);
    await draftOf(id.p1, A1, [move(id.blueTank, 3.5, 0.5)]);
    await save(A2, id.p2, [move(id.redTank2, 2.5, 0.5)]);
    await playTurn();
    expect(await R('A3')).toMatchObject({ owner_name: 'Red' });
    expect(await sp(id.p2)).toBe(redBefore);
  });

  it('facilities only in regions you or your team hold', async () => {
    id.depot = await rpc(OWNER, 'save_tech_item', id.map, J({ name: 'Depot', category: 'building', spawn_cost: 1, research_cost: 0, buyable: true, placement: 'anywhere', sidc: 'SFGPIB-----H---' }));
    await rpc(OWNER, 'set_player_points', id.p1, 50, 0);
    const build = (lng: number, lat: number) => ({ op: 'create', feature_id: uuid(), payload: { kind: 'symbol', geometry: pt(lng, lat), purchase_id: id.depot, props: { sidc: 'SFGPIB-----H---' } } });
    await expect(save(A1, id.p1, [build(0.5, 0.5)])).rejects.toThrow(/only be built in a region you/);   // Red's A1
    expect((await save(A1, id.p1, [build(0.5, 1.5)])).count).toBe(1);            // Blue's B1
    expect((await save(A1, id.p1, [build(3.5, 0.5)])).count).toBe(1);            // C1, captured
    expect((await q(`select private.can_build_in((select id from public.regions where code = 'A1'), $1) ok`, [id.p2]))[0].ok).toBe(true);   // team-owned
    await save(A1, id.p1, []);
  });

  it('taking a capital: the country surrenders, front lines are kept, its side\'s units are flagged; the owner can override', async () => {
    await rpc(OWNER, 'set_region', (await R('A2')).id, J({ owner_player_id: id.p3 }));   // Blue two already holds A2
    await rpc(OWNER, 'set_region', (await R('A3')).id, J({ owner_team: 'Red' }));
    await as(OWNER, () => q('delete from public.features where id = $1', [id.redTank]));       // A1 is undefended
    await draftOf(id.p1, A1, [move(id.blueTank, 0.5, 0.5)]);
    await save(A2, id.p2, []);
    const t = await ready();
    let pre = await rpc(OWNER, 'get_capture_preview', t.id);
    expect(pre.surrenders[0]).toMatchObject({ a3: 'AAA', to: id.p1, regions: [expect.objectContaining({ name: 'A3' })], flagged: [id.redTank2] });
    await rpc(OWNER, 'set_capture_overrides', t.id, J({ bonus: { [(await R('A1')).id]: 3 } }));
    pre = await rpc(OWNER, 'get_capture_preview', t.id);
    expect(pre.flips.find((f: Row) => f.name === 'A1').bonus).toBe(3);
    const before = await sp(id.p1);
    await playTurn();
    expect(await R('A1')).toMatchObject({ owner_name: 'Blue' });
    expect(await R('A3')).toMatchObject({ owner_name: 'Blue', ever_captured: true });   // surrendered to Blue (it was captured earlier)
    expect(await R('A2')).toMatchObject({ owner_name: 'Blue two' });                     // front line kept
    expect(await sp(id.p1)).toBe(before + 3);
    const c = (await rpc(OWNER, 'get_regions', id.map)).countries.find((x: Row) => x.a3 === 'AAA');
    expect(c).toMatchObject({ surrendered_to: id.p1, flagged: [id.redTank2] });
    const rep = (await state(A2, id.p2)).combat.report.regions;
    expect(rep.surrenders[0]).toMatchObject({ country: 'Aland', capital: 'A1', to_name: 'Blue' });
    const snap = (await q(`select payload -> 'capture_log' l from public.snapshots order by turn_number desc limit 1`))[0].l;
    expect(snap.surrenders).toHaveLength(1);
  });

  it('a skipped flip stays put; ships stay at sea; rollback restores owners and marks the ledger', async () => {
    await draftOf(id.p1, A1, [move(id.blueTank, 1.5, 1.5)]);                   // into B2? Blue's own: nothing
    await expect(save(A1, id.p1, [move(id.blueShip, 1.5, 0.5)])).rejects.toThrow(/stay at sea/);
    await save(A1, id.p1, [move(id.blueTank, 4.5, 0.5)]);                      // C2: Cland's capital
    await save(A2, id.p2, []);
    const t = await ready();
    await rpc(OWNER, 'set_capture_overrides', t.id, J({ regions: { [(await R('C2')).id]: 'skip' } }));
    const pre = await rpc(OWNER, 'get_capture_preview', t.id);
    expect(pre.flips.find((f: Row) => f.name === 'C2')).toMatchObject({ skipped: true });
    expect(pre.flips.find((f: Row) => f.name === 'A3')).toMatchObject({ to: id.p2, bonus: 0 });   // Red's tank alone in A3 takes it back
    expect(pre.surrenders).toEqual([]);
    await playTurn();
    expect((await R('C2')).owner_player_id).toBeNull();
    await rpc(OWNER, 'rollback_to', id.map, 1);
    expect(await R('C1')).toMatchObject({ owner_name: 'Blue', ever_captured: true });
    expect(await R('A1')).toMatchObject({ owner_team: 'Red', owner_player_id: null });
    expect((await q(`select count(*)::int n from public.points_ledger where rolled_back`))[0].n).toBeGreaterThan(0);
    const backup = await rpc(OWNER, 'export_campaign', id.map);
    expect(backup.regions).toHaveLength(7);
    expect(backup.region_countries).toHaveLength(3);
  });
});
