// The owner's territory admin: which countries are in play, who holds each at the start (or now), which held
// countries are spawn zones for their holder, and the capture settings. Every save calls an owner-only RPC.
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, type CombatSettings } from '../lib/combat';
import { loadCountries, type Country } from '../lib/countries';
import type { MapMeta, TerritoryView } from '../lib/types';
import type { Backend } from './backend';
import { useEd } from './store';
import { Field, IconButton } from './ui';

/** Bounding boxes of a country's parts, [west, south, east, north] each (overseas parts count separately). */
function boxes(c: Country): [number, number, number, number][] {
  return c.geometry.coordinates.map((poly) => {
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    return [w, s, e, n];
  });
}

export function TerritoryDialog({ backend, map, mapView, refresh, onClose }: { backend: Backend; map: MapMeta; mapView: MlMap | null; refresh(): Promise<void>; onClose(): void }) {
  const list = useEd((s) => s.territories);
  const allPlayers = useEd((s) => s.players);
  const players = allPlayers.filter((p) => !p.revoked);
  const combat = useEd((s) => s.combat);
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const base = { ...DEFAULT_SETTINGS, ...combat?.settings };
  const [s, setS] = useState<Pick<CombatSettings, 'capture_turns' | 'capture_bases' | 'sea_check'>>(base);
  useEffect(() => setS({ ...DEFAULT_SETTINGS, ...combat?.settings }), [combat?.settings]);
  useEffect(() => {
    loadCountries().then(setCountries, (e) => setError((e as Error).message));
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
  const have = useMemo(() => new Set((list ?? []).map((t) => t.name)), [list]);
  const add = (cs: Country[]) => run(() => backend.saveTerritories(map.id, cs.map((c) => ({ name: c.name, geometry: c.geometry }))));
  const inView = () => {
    if (!mapView || !countries) return [];
    const b = mapView.getBounds();
    return countries.filter((c) => boxes(c).some(([w, so, e, n]) => e >= b.getWest() && w <= b.getEast() && n >= b.getSouth() && so <= b.getNorth()));
  };
  const who = (id: string | null) => players.find((p) => p.id === id)?.name ?? 'nobody';
  const sideName = (side: string) => players.find((p) => p.id === side)?.name ?? `team ${side}`;
  const shown = (list ?? []).filter((t) => !filter || t.name.toLowerCase().includes(filter.toLowerCase()));
  const dirty = s.capture_turns !== base.capture_turns || s.capture_bases !== base.capture_bases || s.sea_check !== base.sea_check;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Territory" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog xwide">
        <header>
          <h2>Territory on "{map.name}"</h2>
          <IconButton icon="x" title="Close" onClick={onClose} />
        </header>
        <p className="tip">
          Every country you add is a region. At each push, after combat, a country goes to the side whose ground units are the only ones in it, once
          they have held it that way for the capture turns in a row; the player of that side with the most strength there takes it. Squadrons, ships
          and airbases never hold ground. Airbases in a country that changes hands are captured or destroyed, and squadrons on them fly to their own
          nearest base.
        </p>
        {error && <p className="note bad" role="alert">{error}</p>}
        <div className="row2 wrap">
          <button type="button" className="btn primary" disabled={busy || !countries || !mapView} onClick={() => { const v = inView().filter((c) => !have.has(c.name)); if (v.length) void add(v); else setError('Every country in view is in play already.'); }}>
            Add the countries in view
          </button>
          <select aria-label="Add a country" value={pick} disabled={!countries} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add one country…</option>
            {(countries ?? []).filter((c) => !have.has(c.name)).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          {pick && <button type="button" className="btn" disabled={busy} onClick={() => { const c = countries?.find((x) => x.name === pick); if (c) void add([c]).then(() => setPick('')); }}>Add {pick}</button>}
          {(list?.length ?? 0) > 0 && <button type="button" className="btn danger" disabled={busy} onClick={() => confirm('Take every country out of play? Holders are forgotten.') && void run(() => backend.saveTerritories(map.id, [], true))}>Remove all</button>}
        </div>
        <div className="setgrp">
          <h4>Rules</h4>
          <div className="row2 wrap">
            <Field label="Capture turns (held uncontested in a row)"><input type="number" min={1} max={20} value={s.capture_turns} onChange={(e) => setS({ ...s, capture_turns: Math.max(1, Math.min(20, Math.round(+e.target.value) || 1)) })} /></Field>
            <Field label="Airbases in a country that changes hands">
              <select value={s.capture_bases} onChange={(e) => setS({ ...s, capture_bases: e.target.value as 'capture' | 'destroy' })}>
                <option value="capture">are captured by the new holder</option>
                <option value="destroy">are destroyed</option>
              </select>
            </Field>
          </div>
          <label className="check"><input type="checkbox" checked={s.sea_check} onChange={(e) => setS({ ...s, sea_check: e.target.checked })} /> Ships stay at sea and ground units on land (judged by the countries in play)</label>
          <button type="button" className="btn primary" disabled={busy || !dirty} onClick={() => void run(() => backend.saveCombatSettings(map.id, s))}>Save from turn {combat?.turn ?? 1}</button>
        </div>
        {list === null ? <p className="empty">Loading…</p> : list.length === 0 ? (
          <p className="empty">No countries in play yet. Pan the map over the campaign area and press "Add the countries in view".</p>
        ) : (
          <>
            <Field label={`Countries in play (${list.length})`} wide><input placeholder="Filter by name" value={filter} onChange={(e) => setFilter(e.target.value)} /></Field>
            <table className="matrix">
              <thead><tr><th>Country</th><th>Held by</th><th>Spawn zone for its holder</th><th>Capture in progress</th><th /></tr></thead>
              <tbody>
                {shown.map((t: TerritoryView) => (
                  <tr key={t.id}>
                    <td><i className="chip" style={{ background: t.color ?? '#8794a4' }} aria-hidden /> {t.name} <small>{t.area_km2?.toLocaleString()} km²</small></td>
                    <td>
                      <select aria-label={`Holder of ${t.name}`} value={t.holder ?? ''} disabled={busy} onChange={(e) => void run(() => backend.setTerritory(t.id, { holder_player_id: e.target.value || null }))}>
                        <option value="">Nobody</option>
                        {allPlayers.filter((p) => !p.revoked || p.id === t.holder).map((p) => <option key={p.id} value={p.id}>{p.name}{p.team ? ` (${p.team})` : ''}{p.revoked ? ' (revoked)' : ''}</option>)}
                      </select>
                    </td>
                    <td><input type="checkbox" aria-label={`${t.name} is a spawn zone for its holder`} checked={t.spawn} disabled={busy} onChange={(e) => void run(() => backend.setTerritory(t.id, { spawn: e.target.checked }))} /></td>
                    <td>{t.pending_side ? `${sideName(t.pending_side)}: ${t.pending_turns} of ${base.capture_turns}` : <small>no</small>}</td>
                    <td><IconButton icon="trash" title={`Take ${t.name} out of play`} danger onClick={() => !busy && confirm(`Take ${t.name} out of play? Who holds it is forgotten.`) && void run(() => backend.setTerritory(t.id, { deleted: true }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="tip">Held by {[...new Set(list.map((t) => t.holder))].filter(Boolean).map((h) => `${who(h)}: ${list.filter((t) => t.holder === h).length}`).join(' · ') || 'nobody yet'}.</p>
          </>
        )}
      </div>
    </div>
  );
}
