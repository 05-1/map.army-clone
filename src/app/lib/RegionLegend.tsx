// The legend for the regions overlay: each owner's colour and how many regions they hold.
import { regionLegend } from './regionLayer';
import type { RegionView } from './types';

export function RegionLegend({ regions }: { regions: readonly RegionView[] | null | undefined }) {
  const rows = regionLegend(regions);
  if (!rows.length) return null;
  return (
    <div className="regionlegend" role="note" aria-label="Region owners">
      <strong>Regions</strong>
      {rows.map((r) => (
        <span key={r.name}><i className="chip" style={{ background: r.color, border: r.color === 'transparent' ? '1px solid #8794a4' : undefined }} aria-hidden /> {r.name} <small>{r.n}</small></span>
      ))}
      <small className="mute">Thick lines: front lines between owners</small>
    </div>
  );
}
