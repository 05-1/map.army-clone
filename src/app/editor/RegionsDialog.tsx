// The owner's region admin: generate regions (states and provinces) for the campaign area, who owns each country at
// the start (a player, a team, or nobody), each country's capital, the first-capture SP bonus, a manual owner for any
// region, surrenders and the units they flagged, the points ledger, and the rules. Every save is an owner-only RPC.
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, type CombatSettings } from '../lib/combat';
import { loadRegions, type RegionShape } from '../lib/regionLayer';
import type { MapMeta, RegionView } from '../lib/types';
import type { Backend } from './backend';
import { useEd } from './store';
import { Field, IconButton } from './ui';

type Shapes = Awaited<ReturnType<typeof loadRegions>>;
/** "p:<player id>", "t:<team>" or "" for nobody. */
const ownerValue = (r: Pick<RegionView, 'owner' | 'owner_team'>) => (r.owner ? `p:${r.owner}` : r.owner_team ? `t:${r.owner_team}` : '');
const ownerBody = (v: string) => (v.startsWith('p:') ? { owner_player_id: v.slice(2), owner_team: null } : v.startsWith('t:') ? { owner_player_id: null, owner_team: v.slice(2) } : { owner_player_id: null, owner_team: null });

export function RegionsDialog({ backend, map, mapView, refresh, onClose }: { backend: Backend; map: MapMeta; mapView: MlMap | null; refresh(): Promise<void>; onClose(): void }) {
  const admin = useEd((s) => s.regions);
  const allPlayers = useEd((s) => s.players);
  const combat = useEd((s) => s.combat);
  const [shapes, setShapes] = useState<Shapes | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pick, setPick] = useState('');
  const [country, setCountry] = useState('');
  const [filter, setFilter] = useState('');
  const base = { ...DEFAULT_SETTINGS, ...combat?.settings };
  const [s, setS] = useState<Pick<CombatSettings, 'region_bonus_sp' | 'build_in_owned_regions' | 'sea_check'>>(base);
  useEffect(() => setS({ ...DEFAULT_SETTINGS, ...combat?.settings }), [combat?.settings]);
  useEffect(() => {
    loadRegions().then(setShapes, (e) => setError((e as Error).message));
    void refresh().catch(() => {});
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input, select') && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await refresh();
      backend.ping(map);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const players = allPlayers.filter((p) => !p.revoked);
  const teams = [...new Set(players.map((p) => p.team).filter((x): x is string => !!x))];
  const regions = admin?.regions ?? [];
  const inPlay = useMemo(() => new Set(regions.map((r) => r.a3)), [regions]);
  // Countries in regions.json, by code.
  const world = useMemo(() => {
    const m = new Map<string, { a3: string; name: string; regions: RegionShape[] }>();
    for (const r of shapes?.values() ?? []) {
      const c = m.get(r.a3) ?? { a3: r.a3, name: r.country, regions: [] };
      c.regions.push(r);
      m.set(r.a3, c);
    }
    return m;
  }, [shapes]);
  const add = (a3s: string[]) => run(() => backend.saveRegions(map.id, a3s.flatMap((a3) => (world.get(a3)?.regions ?? []).map((r) => ({
    code: r.id, name: r.name, country: r.country, a3: r.a3, capital: r.capital, geometry: r.geometry })))));
  const inView = () => {
    if (!mapView || !shapes) return [];
    const b = mapView.getBounds();
    const hit = new Set<string>();
    for (const r of shapes.values()) {
      const [w, so, e, n] = (r as RegionShape & { box: [number, number, number, number] }).box;
      if (e >= b.getWest() && w <= b.getEast() && n >= b.getSouth() && so <= b.getNorth()) hit.add(r.a3);
    }
    return [...hit].filter((a3) => !inPlay.has(a3));
  };
  const ownerOptions = (current: string) => (
    <>
      <option value="">Nobody (neutral)</option>
      {allPlayers.filter((p) => !p.revoked || `p:${p.id}` === current).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}{p.team ? ` (${p.team})` : ''}{p.revoked ? ' (revoked)' : ''}</option>)}
      {teams.map((t) => <option key={t} value={`t:${t}`}>Team {t}</option>)}
    </>
  );
  const name = (id: string | null) => allPlayers.find((p) => p.id === id)?.name ?? '?';
  const countries = admin?.countries ?? [];
  const regionsOf = (a3: string) => regions.filter((r) => r.a3 === a3);
  const countryOwner = (a3: string) => {
    const vals = [...new Set(regionsOf(a3).map(ownerValue))];
    return vals.length === 1 ? vals[0] : '__mixed';
  };
  const shown = regions.filter((r) => (!country || r.a3 === country) && (!filter || r.name.toLowerCase().includes(filter.toLowerCase())));
  const dirty = s.region_bonus_sp !== base.region_bonus_sp || s.build_in_owned_regions !== base.build_in_owned_regions || s.sea_check !== base.sea_check;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Regions" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog xwide">
        <header>
          <h2>Regions on "{map.name}"</h2>
          <IconButton icon="x" title="Close" onClick={onClose} />
        </header>
        <p className="tip">
          States and provinces (Natural Earth) change hands at each push, after movement and combat: a region goes to a player whose side has a ground unit in it
          while no unit of any other side (ground, air or naval) is in it. Teammates never take each other's regions; leaving a region does not give it up; two
          hostile sides inside: nothing changes. The first capture of a region ever pays its SP bonus. Taking a country's capital makes it surrender: its regions
          still held by its side go to the captor, front lines stay, and its side's units there are flagged here for you.
        </p>
        {error && <p className="note bad" role="alert">{error}</p>}
        <div className="row2 wrap">
          <button type="button" className="btn primary" disabled={busy || !shapes || !mapView} onClick={() => { const v = inView(); if (v.length) void add(v); else setError('Every country in view is in play already.'); }}>
            Generate regions for the countries in view
          </button>
          <select aria-label="Add a country" value={pick} disabled={!shapes} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add a country…</option>
            {[...world.values()].filter((c) => !inPlay.has(c.a3)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.a3} value={c.a3}>{c.name} ({c.regions.length})</option>)}
          </select>
          {pick && <button type="button" className="btn" disabled={busy} onClick={() => void add([pick]).then(() => setPick(''))}>Add {world.get(pick)?.name}</button>}
          {regions.length > 0 && <button type="button" className="btn danger" disabled={busy} onClick={() => confirm('Take every region out of play? Owners, capitals and bonuses are forgotten.') && void run(() => backend.saveRegions(map.id, [], true))}>Remove all</button>}
        </div>
        <div className="setgrp">
          <h4>Rules</h4>
          <div className="row2 wrap">
            <Field label="First-capture bonus, default (SP)"><input type="number" min={0} value={s.region_bonus_sp} onChange={(e) => setS({ ...s, region_bonus_sp: Math.max(0, Math.round(+e.target.value) || 0) })} /></Field>
          </div>
          <label className="check"><input type="checkbox" checked={s.build_in_owned_regions} onChange={(e) => setS({ ...s, build_in_owned_regions: e.target.checked })} /> Facilities (buildings) only in regions their buyer or their team owns</label>
          <label className="check"><input type="checkbox" checked={s.sea_check} onChange={(e) => setS({ ...s, sea_check: e.target.checked })} /> Ships stay at sea and ground units on land</label>
          <button type="button" className="btn primary" disabled={busy || !dirty} onClick={() => void run(() => backend.saveCombatSettings(map.id, s))}>Save from turn {combat?.turn ?? 1}</button>
        </div>
        {admin === null ? <p className="empty">Loading…</p> : countries.length === 0 ? (
          <p className="empty">No regions in play yet. Pan the map over the campaign area and press "Generate regions for the countries in view".</p>
        ) : (
          <>
            <h4>Countries ({countries.length}) · {regions.length} regions</h4>
            <table className="matrix">
              <thead><tr><th>Country</th><th>Owned at the start (all its regions)</th><th>Capital</th><th>Surrender</th><th /></tr></thead>
              <tbody>
                {countries.map((c) => {
                  const cur = countryOwner(c.a3);
                  const cap = regionsOf(c.a3).find((r) => r.capital);
                  return (
                    <tr key={c.a3}>
                      <td><button type="button" className="linkish" onClick={() => setCountry(c.a3)}>{c.name}</button> <small>{regionsOf(c.a3).length} regions</small></td>
                      <td>
                        <select aria-label={`Owner of ${c.name}`} value={cur} disabled={busy} onChange={(e) => void run(() => backend.setCountry(map.id, c.a3, ownerBody(e.target.value)))}>
                          {cur === '__mixed' && <option value="__mixed" disabled>Mixed (front lines)</option>}
                          {ownerOptions(cur)}
                        </select>
                      </td>
                      <td>
                        <select aria-label={`Capital of ${c.name}`} value={cap?.code ?? ''} disabled={busy} onChange={(e) => void run(() => backend.setCountry(map.id, c.a3, { capital: e.target.value }))}>
                          {!cap && <option value="">None</option>}
                          {regionsOf(c.a3).map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
                        </select>
                      </td>
                      <td>
                        {c.surrendered_turn ? (
                          <span>
                            Turn {c.surrendered_turn}, to {name(c.surrendered_to)}
                            {c.flagged.length > 0 && <> · <button type="button" className="btn sm" onClick={() => useEd.getState().select(c.flagged)}>Select its {c.flagged.length} unit{c.flagged.length === 1 ? '' : 's'}</button></>}
                            {' '}<button type="button" className="btn sm" disabled={busy} title="Its capital can make it surrender again" onClick={() => void run(() => backend.setCountry(map.id, c.a3, { clear_surrender: true }))}>Clear</button>
                          </span>
                        ) : <small>no</small>}
                      </td>
                      <td><IconButton icon="trash" title={`Take ${c.name} out of play`} danger onClick={() => !busy && confirm(`Take ${c.name} out of play? Its regions and their owners are forgotten.`) && void run(() => backend.setCountry(map.id, c.a3, { deleted: true }))} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <h4>Regions</h4>
            <div className="row2 wrap">
              <Field label="Country">
                <select value={country} onChange={(e) => setCountry(e.target.value)}>
                  <option value="">All countries</option>
                  {countries.map((c) => <option key={c.a3} value={c.a3}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Name"><input placeholder="Filter by name" value={filter} onChange={(e) => setFilter(e.target.value)} /></Field>
            </div>
            <table className="matrix">
              <thead><tr><th>Region</th><th>Owner (override)</th><th>First-capture bonus (SP)</th><th>Captured before</th></tr></thead>
              <tbody>
                {shown.slice(0, 300).map((r) => (
                  <tr key={r.id}>
                    <td><i className="chip" style={{ background: r.color ?? 'transparent', border: '1px solid #8794a4' }} aria-hidden /> {r.name}{r.capital ? ' ★' : ''} <small>{countries.find((c) => c.a3 === r.a3)?.name}</small></td>
                    <td><select aria-label={`Owner of ${r.name}`} value={ownerValue(r)} disabled={busy} onChange={(e) => void run(() => backend.setRegion(r.id, ownerBody(e.target.value)))}>{ownerOptions(ownerValue(r))}</select></td>
                    <td><input type="number" min={0} aria-label={`Bonus for ${r.name}`} placeholder={`${s.region_bonus_sp} (default)`} key={`${r.id}:${r.bonus_sp}`} defaultValue={r.bonus_sp ?? ''} disabled={busy}
                      onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Math.round(+e.target.value) || 0); if (v !== (r.bonus_sp ?? null)) void run(() => backend.setRegion(r.id, { bonus_sp: v })); }} /></td>
                    <td><input type="checkbox" aria-label={`${r.name} was captured before (no bonus)`} checked={!!r.ever_captured} disabled={busy} onChange={(e) => void run(() => backend.setRegion(r.id, { ever_captured: e.target.checked }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 300 && <p className="tip">Showing 300 of {shown.length}: pick a country or filter by name.</p>}
            <h4>Points ledger</h4>
            {(admin.ledger ?? []).length === 0 ? <p className="empty">No bonuses paid yet.</p> : (
              <ul className="changes">
                {admin.ledger.map((l, i) => <li key={i} className={l.rolled_back ? 'off' : ''}><div className="row"><span>Turn {l.turn}: {l.player_name} +{l.spawn} SP · {l.note}{l.rolled_back ? ' (rolled back)' : ''}</span></div></li>)}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
