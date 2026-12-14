// Real-world starting points for the Combat window: weapons and unit templates, rounded from public
// figures and put on the game's scale. Everything is editable after; nothing is created until picked.
//
// Scale: a template is a battalion-sized unit (or a battery, a ship) of 1000 strength. Armor runs from
// 1 (infantry) to about 32 (the best main battle tanks); a weapon's AP is its penetration on that scale, its
// attacks the damage it deals per round against an unarmored target. Ranges are effective ranges in metres.
// Anti-air weapons: accuracy in %, damage per hit against aircraft (100 downs one 100-HP aircraft), shots
// per enemy squadron in range per turn.
import type { UnitTemplate, WeaponProfile } from './types';

export type WeaponPreset = Omit<WeaponProfile, 'id' | 'deleted_at'> & { group: string };

const direct = (group: string, name: string, attacks: number, ap: number, range_km: number): WeaponPreset =>
  ({ group, name, attacks, ap, range_m: range_km * 1000, indirect: false, anti_air: false, guidance: 'none', accuracy: 60, air_damage: 0, air_shots: 0 });
const indirect = (name: string, attacks: number, ap: number, range_km: number): WeaponPreset =>
  ({ ...direct('Artillery and rockets', name, attacks, ap, range_km), indirect: true });
const aa = (name: string, guidance: 'radar' | 'ir' | 'gun', range_km: number, accuracy: number, air_damage: number, air_shots: number): WeaponPreset =>
  ({ group: 'Air defence', name, attacks: 0, ap: 0, range_m: range_km * 1000, indirect: false, anti_air: true, guidance, accuracy, air_damage, air_shots });

export const WEAPON_PRESETS: WeaponPreset[] = [
  direct('Tank guns', '120mm L/44 tank gun (M256)', 100, 30, 3),
  direct('Tank guns', '120mm L/55 tank gun (Rh-120)', 105, 32, 3.5),
  direct('Tank guns', '125mm 2A46M tank gun', 100, 27, 3),
  direct('Tank guns', '125mm 2A82 tank gun', 108, 31, 3.5),
  direct('Anti-tank missiles', '9M119M Refleks (gun-launched)', 75, 30, 5),
  direct('Anti-tank missiles', 'BGM-71 TOW-2B', 80, 34, 3.75),
  direct('Anti-tank missiles', 'FGM-148 Javelin', 70, 35, 2.5),
  direct('Anti-tank missiles', 'Spike-LR2', 75, 35, 5.5),
  direct('Anti-tank missiles', '9M133 Kornet', 80, 36, 5.5),
  direct('Anti-tank missiles', '9M113 Konkurs', 65, 27, 4),
  direct('Autocannons and small arms', '25mm M242 Bushmaster', 55, 9, 2),
  direct('Autocannons and small arms', '30mm 2A42 autocannon', 60, 10, 2),
  direct('Autocannons and small arms', '40mm Bofors (CV90)', 65, 12, 2.5),
  direct('Autocannons and small arms', '12.7mm heavy machine gun', 35, 3, 1.5),
  direct('Autocannons and small arms', 'Rifles and machine guns', 40, 1, 0.6),
  indirect('120mm mortar', 60, 6, 7),
  indirect('155mm M284 (M109A7 Paladin)', 90, 12, 24),
  indirect('155mm M777 towed howitzer', 85, 12, 24),
  indirect('155mm PzH 2000', 95, 12, 30),
  indirect('152mm 2S19 Msta-S', 90, 12, 24.7),
  indirect('152mm 2A65 Msta-B towed', 85, 12, 24.7),
  indirect('122mm BM-21 Grad rockets', 100, 6, 20),
  indirect('300mm BM-30 Smerch rockets', 130, 12, 90),
  indirect('M31 GMLRS (HIMARS, M270)', 120, 15, 70),
  indirect('MGM-140 ATACMS', 150, 20, 300),
  indirect('9M723 Iskander-M', 170, 25, 500),
  indirect('5-inch Mk 45 naval gun', 90, 12, 24),
  indirect('130mm A-192M naval gun', 90, 12, 22),
  direct('Anti-ship missiles', 'RGM-84 Harpoon', 150, 25, 125),
  direct('Anti-ship missiles', 'Naval Strike Missile', 140, 25, 185),
  direct('Anti-ship missiles', 'Exocet MM40 Block 3', 140, 25, 200),
  direct('Anti-ship missiles', 'P-800 Oniks', 170, 30, 300),
  direct('Anti-ship missiles', '3M-54 Kalibr', 180, 30, 660),
  direct('Anti-ship missiles', 'YJ-18', 170, 30, 540),
  aa('MIM-104 Patriot PAC-3 MSE', 'radar', 120, 75, 120, 4),
  aa('MIM-104 Patriot PAC-2 GEM-T', 'radar', 160, 70, 130, 4),
  aa('S-400 48N6E3', 'radar', 250, 72, 130, 4),
  aa('S-400 40N6E', 'radar', 380, 65, 130, 2),
  aa('S-300PMU-2 48N6E2', 'radar', 200, 68, 130, 4),
  aa('Buk-M2 9M317', 'radar', 45, 68, 110, 4),
  aa('NASAMS AMRAAM', 'radar', 30, 72, 110, 3),
  aa('IRIS-T SLM', 'ir', 40, 75, 110, 4),
  aa('Pantsir-S1 57E6', 'radar', 20, 65, 100, 4),
  aa('Tor-M2 9M338', 'radar', 16, 70, 100, 4),
  aa('FIM-92 Stinger', 'ir', 8, 55, 100, 2),
  aa('9K338 Igla-S', 'ir', 6, 50, 100, 2),
  aa('35mm Oerlikon (Gepard)', 'gun', 4, 45, 40, 6),
  aa('23mm ZSU-23-4 Shilka', 'gun', 2.5, 35, 30, 6),
  aa('30mm 2A38 (Pantsir, Tunguska)', 'gun', 4, 40, 35, 6),
  aa('RIM-162 ESSM', 'radar', 50, 72, 110, 4),
  aa('RIM-66 SM-2 Block IIIC', 'radar', 170, 72, 130, 6),
  aa('RIM-174 SM-6', 'radar', 240, 75, 130, 4),
  aa('Phalanx CIWS', 'gun', 3.6, 45, 40, 6),
  aa('Aster 30', 'radar', 120, 75, 130, 4),
  aa('9M96 Redut', 'radar', 120, 72, 120, 4),
  aa('HHQ-9', 'radar', 200, 70, 130, 4),
];

export type TemplatePreset = Omit<UnitTemplate, 'id' | 'deleted_at' | 'weapon_ids' | 'asset_id'> & { group: string; weapons: string[] };

const SIDC = {
  armour: 'SFGPUCA----F---', ifv: 'SFGPUCII---F---', infantry: 'SFGPUCI----F---', artillery: 'SFGPUCF----F---', rockets: 'SFGPUCFR---F---',
  airDefence: 'SFGPUCD----F---', radar: 'SFGPUUMR---F---', airbase: 'SFGPIBA----H---', carrier: 'SFSPCLCV-------', destroyer: 'SFSPCLDD-------', frigate: 'SFSPCLFF-------',
};
const t = (group: string, name: string, o: Partial<TemplatePreset> & { weapons: string[] }): TemplatePreset =>
  ({ group, name, max_strength: 1000, armor: 10, category: 'ground', sidc: SIDC.armour, air_capacity: 0, aps: 0, sensor_m: 0, ...o });

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  t('Armour', 'M1A2 SEPv3 Abrams battalion', { armor: 30, aps: 25, weapons: ['120mm L/44 tank gun (M256)', '12.7mm heavy machine gun'] }),
  t('Armour', 'Leopard 2A6 battalion', { armor: 30, weapons: ['120mm L/55 tank gun (Rh-120)', 'Rifles and machine guns'] }),
  t('Armour', 'T-90M battalion', { armor: 27, weapons: ['125mm 2A46M tank gun', '9M119M Refleks (gun-launched)'] }),
  t('Armour', 'T-72B3 battalion', { armor: 22, weapons: ['125mm 2A46M tank gun', '9M119M Refleks (gun-launched)'] }),
  t('Armour', 'T-14 Armata battalion', { armor: 32, aps: 30, weapons: ['125mm 2A82 tank gun', '9M119M Refleks (gun-launched)'] }),
  t('Mechanised infantry', 'M2A3 Bradley battalion', { armor: 12, sidc: SIDC.ifv, weapons: ['25mm M242 Bushmaster', 'BGM-71 TOW-2B'] }),
  t('Mechanised infantry', 'CV90 battalion', { armor: 13, sidc: SIDC.ifv, weapons: ['40mm Bofors (CV90)', 'Spike-LR2'] }),
  t('Mechanised infantry', 'BMP-2 battalion', { armor: 8, sidc: SIDC.ifv, weapons: ['30mm 2A42 autocannon', '9M113 Konkurs'] }),
  t('Mechanised infantry', 'Stryker battalion', { armor: 7, sidc: SIDC.ifv, weapons: ['12.7mm heavy machine gun', 'FGM-148 Javelin'] }),
  t('Mechanised infantry', 'BTR-82A battalion', { armor: 6, sidc: SIDC.ifv, weapons: ['30mm 2A42 autocannon', 'Rifles and machine guns'] }),
  t('Infantry', 'Infantry battalion (Javelin)', { armor: 1, sidc: SIDC.infantry, weapons: ['Rifles and machine guns', 'FGM-148 Javelin', '120mm mortar'] }),
  t('Infantry', 'Motor rifle battalion (Kornet)', { armor: 1, sidc: SIDC.infantry, weapons: ['Rifles and machine guns', '9M133 Kornet', '120mm mortar'] }),
  t('Artillery', 'M109A7 Paladin battalion', { armor: 8, sidc: SIDC.artillery, weapons: ['155mm M284 (M109A7 Paladin)', '12.7mm heavy machine gun'] }),
  t('Artillery', 'M777 battalion', { armor: 2, sidc: SIDC.artillery, weapons: ['155mm M777 towed howitzer'] }),
  t('Artillery', 'PzH 2000 battalion', { armor: 10, sidc: SIDC.artillery, weapons: ['155mm PzH 2000'] }),
  t('Artillery', '2S19 Msta-S battalion', { armor: 8, sidc: SIDC.artillery, weapons: ['152mm 2S19 Msta-S', '12.7mm heavy machine gun'] }),
  t('Artillery', '2A65 Msta-B battalion', { armor: 2, sidc: SIDC.artillery, weapons: ['152mm 2A65 Msta-B towed'] }),
  t('Rockets and missiles', 'M142 HIMARS battalion', { armor: 4, sidc: SIDC.rockets, weapons: ['M31 GMLRS (HIMARS, M270)', 'MGM-140 ATACMS'] }),
  t('Rockets and missiles', 'BM-21 Grad battalion', { armor: 3, sidc: SIDC.rockets, weapons: ['122mm BM-21 Grad rockets'] }),
  t('Rockets and missiles', 'BM-30 Smerch battalion', { armor: 3, sidc: SIDC.rockets, weapons: ['300mm BM-30 Smerch rockets'] }),
  t('Rockets and missiles', 'Iskander-M brigade', { armor: 3, sidc: SIDC.rockets, weapons: ['9M723 Iskander-M'] }),
  t('Air defence', 'Patriot battery', { max_strength: 600, armor: 4, sidc: SIDC.airDefence, sensor_m: 170000, weapons: ['MIM-104 Patriot PAC-3 MSE', 'MIM-104 Patriot PAC-2 GEM-T'] }),
  t('Air defence', 'S-400 battalion', { max_strength: 600, armor: 4, sidc: SIDC.airDefence, sensor_m: 600000, weapons: ['S-400 48N6E3', 'S-400 40N6E'] }),
  t('Air defence', 'S-300PMU-2 battalion', { max_strength: 600, armor: 4, sidc: SIDC.airDefence, sensor_m: 300000, weapons: ['S-300PMU-2 48N6E2'] }),
  t('Air defence', 'Buk-M2 battery', { max_strength: 600, armor: 5, sidc: SIDC.airDefence, sensor_m: 120000, weapons: ['Buk-M2 9M317'] }),
  t('Air defence', 'NASAMS battery', { max_strength: 500, armor: 3, sidc: SIDC.airDefence, sensor_m: 75000, weapons: ['NASAMS AMRAAM'] }),
  t('Air defence', 'IRIS-T SLM battery', { max_strength: 500, armor: 3, sidc: SIDC.airDefence, sensor_m: 250000, weapons: ['IRIS-T SLM'] }),
  t('Air defence', 'Pantsir-S1 battery', { max_strength: 500, armor: 5, sidc: SIDC.airDefence, sensor_m: 36000, weapons: ['Pantsir-S1 57E6', '30mm 2A38 (Pantsir, Tunguska)'] }),
  t('Air defence', 'Tor-M2 battery', { max_strength: 500, armor: 6, sidc: SIDC.airDefence, sensor_m: 32000, weapons: ['Tor-M2 9M338'] }),
  t('Air defence', 'Gepard battery', { max_strength: 400, armor: 10, sidc: SIDC.airDefence, sensor_m: 15000, weapons: ['35mm Oerlikon (Gepard)'] }),
  t('Air defence', 'ZSU-23-4 Shilka battery', { max_strength: 400, armor: 6, sidc: SIDC.airDefence, sensor_m: 20000, weapons: ['23mm ZSU-23-4 Shilka'] }),
  t('Air defence', 'Stinger platoon', { max_strength: 300, armor: 1, sidc: SIDC.airDefence, weapons: ['FIM-92 Stinger'] }),
  t('Air defence', 'Igla-S platoon', { max_strength: 300, armor: 1, sidc: SIDC.airDefence, weapons: ['9K338 Igla-S'] }),
  t('Radars', 'Early-warning radar (AN/TPS-77)', { max_strength: 300, armor: 2, sidc: SIDC.radar, sensor_m: 470000, weapons: [] }),
  t('Radars', 'Early-warning radar (Nebo-M)', { max_strength: 300, armor: 2, sidc: SIDC.radar, sensor_m: 600000, weapons: [] }),
  t('Bases', 'Air base', { max_strength: 3000, armor: 10, sidc: SIDC.airbase, air_capacity: 4, weapons: [] }),
  t('Bases', 'Forward strip', { max_strength: 800, armor: 2, sidc: SIDC.airbase, air_capacity: 1, weapons: [] }),
  t('Naval', 'Nimitz-class carrier', { category: 'naval', max_strength: 5000, armor: 20, sidc: SIDC.carrier, air_capacity: 4, sensor_m: 400000, weapons: ['RIM-162 ESSM', 'Phalanx CIWS'] }),
  t('Naval', 'Gerald R. Ford-class carrier', { category: 'naval', max_strength: 5000, armor: 20, sidc: SIDC.carrier, air_capacity: 5, sensor_m: 400000, weapons: ['RIM-162 ESSM', 'Phalanx CIWS'] }),
  t('Naval', 'Admiral Kuznetsov carrier', { category: 'naval', max_strength: 4000, armor: 18, sidc: SIDC.carrier, air_capacity: 2, sensor_m: 250000, weapons: ['Tor-M2 9M338', '30mm 2A38 (Pantsir, Tunguska)'] }),
  t('Naval', 'Arleigh Burke-class destroyer', { category: 'naval', max_strength: 2000, armor: 12, sidc: SIDC.destroyer, sensor_m: 320000,
    weapons: ['RIM-66 SM-2 Block IIIC', 'RIM-174 SM-6', 'RIM-162 ESSM', 'RGM-84 Harpoon', '5-inch Mk 45 naval gun', 'Phalanx CIWS'] }),
  t('Naval', 'Type 055 destroyer', { category: 'naval', max_strength: 2400, armor: 12, sidc: SIDC.destroyer, sensor_m: 350000, weapons: ['HHQ-9', 'YJ-18'] }),
  t('Naval', 'FREMM frigate', { category: 'naval', max_strength: 1500, armor: 10, sidc: SIDC.frigate, sensor_m: 250000, weapons: ['Aster 30', 'Exocet MM40 Block 3'] }),
  t('Naval', 'Admiral Gorshkov frigate', { category: 'naval', max_strength: 1500, armor: 10, sidc: SIDC.frigate, sensor_m: 250000,
    weapons: ['9M96 Redut', 'P-800 Oniks', '3M-54 Kalibr', '130mm A-192M naval gun'] }),
  t('Naval', 'Constellation-class frigate', { category: 'naval', max_strength: 1400, armor: 9, sidc: SIDC.frigate, sensor_m: 250000,
    weapons: ['RIM-162 ESSM', 'Naval Strike Missile'] }),
  t('Coastal defence', 'Bastion-P coastal battery', { max_strength: 600, armor: 4, sidc: SIDC.rockets, sensor_m: 450000, weapons: ['P-800 Oniks'] }),
  t('Coastal defence', 'NSM coastal battery', { max_strength: 500, armor: 3, sidc: SIDC.rockets, weapons: ['Naval Strike Missile'] }),
];
