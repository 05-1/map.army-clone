// Real-world presets stay consistent: every weapon a unit preset names exists, names are unique, and the
// numbers stay inside what the server accepts.
import { describe, expect, it } from 'vitest';
import { AIRFRAME_PRESETS, MISSILE_PRESETS } from '../app/lib/airPresets';
import { TEMPLATE_PRESETS, WEAPON_PRESETS } from '../app/lib/combatPresets';

describe('presets', () => {
  it('unit presets only name weapons that exist; names are unique', () => {
    const weapons = new Set(WEAPON_PRESETS.map((w) => w.name));
    expect(weapons.size).toBe(WEAPON_PRESETS.length);
    expect(new Set(TEMPLATE_PRESETS.map((t) => t.name)).size).toBe(TEMPLATE_PRESETS.length);
    for (const t of TEMPLATE_PRESETS) for (const w of t.weapons) expect(weapons, `${t.name}: ${w}`).toContain(w);
  });
  it('numbers within the server limits', () => {
    for (const w of WEAPON_PRESETS) {
      expect(w.anti_air ? w.accuracy! : 50).toBeLessThanOrEqual(100);
      expect(w.range_m).toBeGreaterThan(0);
    }
    for (const t of TEMPLATE_PRESETS) {
      expect(t.air_capacity ?? 0).toBeLessThanOrEqual(100);
      expect(t.aps ?? 0).toBeLessThanOrEqual(100);
      expect(t.sidc).toMatch(/^[A-Za-z0-9*-]{10,30}$/);
    }
    for (const a of AIRFRAME_PRESETS) expect(a.signature).toBeLessThanOrEqual(100);
    for (const m of MISSILE_PRESETS) expect(m.accuracy).toBeLessThanOrEqual(100);
  });
  it('ships and coastal batteries carry anti-ship missiles', () => {
    const ship = (n: string) => TEMPLATE_PRESETS.find((t) => t.name === n)!;
    expect(ship('Arleigh Burke-class destroyer').weapons).toContain('RGM-84 Harpoon');
    expect(ship('Bastion-P coastal battery').weapons).toEqual(['P-800 Oniks']);
  });
});
