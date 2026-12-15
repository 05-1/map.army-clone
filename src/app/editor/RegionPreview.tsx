// Turn panel: what the push will do to regions, computed on the ready drafts and the combat preview. The owner can
// skip a flip, give a region to someone else, change a first-capture bonus, or call off a surrender. The push applies
// exactly this, recomputed on the units as they stand after combat.
import { useCallback, useEffect, useState } from 'react';
import type { CaptureOverrides, CapturePlan, Turn } from '../lib/types';
import type { Backend } from './backend';
import { useEd } from './store';

export function RegionPreview({ backend, turn }: { backend: Backend; turn: Turn }) {
  const players = useEd((s) => s.players);
  const hasRegions = useEd((s) => (s.regions?.regions.length ?? 0) > 0);
  const drafts = useEd((s) => s.bundle?.drafts);
  const [plan, setPlan] = useState<CapturePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setPlan(await backend.getCapturePreview(turn.id));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [backend, turn.id]);
  useEffect(() => {
    if (hasRegions) void load();
  }, [hasRegions, load, drafts]);
  if (!hasRegions) return null;
  const ov: CaptureOverrides = plan?.overrides ?? {};
  const save = async (next: CaptureOverrides) => {
    setBusy(true);
    try {
      await backend.setCaptureOverrides(turn.id, next);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const name = (id: string | null) => (id ? players.find((p) => p.id === id)?.name ?? '?' : 'nobody');
  const setFlip = (region: string, v: string) => {
    const regions = { ...(ov.regions ?? {}) };
    if (v === 'auto') delete regions[region];
    else regions[region] = v === 'skip' ? 'skip' : { owner_player_id: v === 'none' ? null : v };
    void save({ ...ov, regions });
  };
  const setBonus = (region: string, v: number | null) => {
    const bonus = { ...(ov.bonus ?? {}) };
    if (v == null) delete bonus[region];
    else bonus[region] = v;
    void save({ ...ov, bonus });
  };
  const flipValue = (region: string) => {
    const o = ov.regions?.[region];
    return !o ? 'auto' : o === 'skip' ? 'skip' : o.owner_player_id ?? 'none';
  };
  return (
    <section className="section capture">
      <header><h3>Regions at push</h3><button type="button" className="btn sm" disabled={busy} onClick={() => void load()}>Refresh</button></header>
      <p className="tip">On the drafts marked ready{turn.status === 'locked' ? ' and the combat preview' : ''}. Changes here apply at push.</p>
      {error && <p className="note bad">{error}</p>}
      {plan?.combat_stale && <p className="note warn">The combat preview is out of date; resolve combat again for exact results.</p>}
      {plan && plan.flips.length === 0 && <p className="empty">No region changes hands.</p>}
      {plan && plan.flips.length > 0 && (
        <table className="matrix">
          <thead><tr><th>Region</th><th>Goes to</th><th>Bonus (SP)</th></tr></thead>
          <tbody>
            {plan.flips.map((f) => (
              <tr key={f.region} className={f.skipped ? 'off' : ''}>
                <td>{f.name}{f.capital ? ' ★ capital' : ''}<br /><small>from {f.from ? name(f.from) : f.from_team ? `team ${f.from_team}` : 'nobody'}</small></td>
                <td>
                  <select aria-label={`Who takes ${f.name}`} value={flipValue(f.region)} disabled={busy} onChange={(e) => setFlip(f.region, e.target.value)}>
                    <option value="auto">{f.computed_to ? `${name(f.computed_to)} (by occupation)` : 'as computed'}</option>
                    <option value="skip">Nobody: no change</option>
                    {players.filter((p) => !p.revoked).map((p) => <option key={p.id} value={p.id}>Give to {p.name}</option>)}
                    <option value="none">Make it neutral</option>
                  </select>
                </td>
                <td>
                  <input type="number" min={0} aria-label={`Bonus for ${f.name}`} key={`${f.region}:${f.bonus}`} defaultValue={f.bonus} disabled={busy || !!f.skipped}
                    onBlur={(e) => { const v = Math.max(0, Math.round(+e.target.value) || 0); if (v !== f.bonus) setBonus(f.region, v); }} />
                  {ov.bonus?.[f.region] != null && <button type="button" className="ib" title="Back to the computed bonus" onClick={() => setBonus(f.region, null)}>↺</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {plan?.surrenders.map((s) => (
        <div key={s.a3} className={`sqcard${s.skipped ? ' off' : ''}`}>
          <strong>{s.country} surrenders to {name(s.to)}</strong>
          <small>Capital {s.capital} taken. {s.regions.length} more region{s.regions.length === 1 ? '' : 's'} go to {name(s.to)}{s.regions.length ? `: ${s.regions.map((r) => r.name).join(', ')}` : ''}. Regions others hold stay theirs.</small>
          {s.flagged.length > 0 && (
            <small>{s.flagged.length} unit{s.flagged.length === 1 ? '' : 's'} of the surrendered side are in the country; they stay and are flagged for you.{' '}
              <button type="button" className="btn sm" onClick={() => useEd.getState().select(s.flagged)}>Select them</button></small>
          )}
          <label className="check">
            <input type="checkbox" checked={!s.skipped} disabled={busy}
              onChange={(e) => { const surrenders = { ...(ov.surrenders ?? {}) }; if (e.target.checked) delete surrenders[s.a3]; else surrenders[s.a3] = 'skip'; void save({ ...ov, surrenders }); }} />
            Apply the surrender
          </label>
        </div>
      ))}
    </section>
  );
}
