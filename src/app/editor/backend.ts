// Everything the owner pages ask of Supabase. Map content (layers and objects) is written through
// admin-only row level security; every setting and every turn operation goes through an RPC that
// checks the caller server-side. Nothing here is trusted by the database.
import { asBasemap } from '../lib/basemaps';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Diff } from '../lib/diff';
import { ASSET_BUCKET, liveChannelName, publicAssetUrl, supabase } from '../lib/supabase';
import type { CombatInputs, CombatResult, PreviewData } from '../lib/combat';
import type { CombatAdmin, UnitTemplate, WeaponProfile } from '../lib/types';
import type { Allocation, Asset, Change, Economy, Feature, Layer, MapMeta, Player, ShareLink, SnapshotPayload, SpawnZone, TechItem, Turn, TurnBundle } from '../lib/types';
import type { PreparedUpload } from '../lib/upload';

export interface RegionAdmin {
  regions: import('../lib/types').RegionView[];
  countries: { a3: string; name: string; surrendered_turn: number | null; surrendered_to: string | null; flagged: string[] }[];
  ledger: { turn: number; player: string; player_name: string | null; spawn: number; note: string | null; rolled_back: boolean }[];
}

export interface NewLink {
  mode: 'live' | 'snapshot';
  visibleLayers: string[] | null;
  expiresAt: string | null;
  label: string;
  /** Squadrons viewers see: none, all, or "team:<team>". */
  airPicture: string;
}

export interface NewPlayer {
  name: string;
  team: string;
  color: string | null;
  visibleLayers: string[] | null;
  targetLayerId: string | null;
}

export type MapPatch = Partial<Pick<MapMeta, 'name' | 'basemap' | 'center' | 'zoom' | 'palette_assets' | 'palette_symbols' | 'archived'>>;
export type PlayerPatch = Partial<Pick<Player, 'name' | 'team' | 'color' | 'visible_layers' | 'target_layer_id' | 'revoked'>>;
export type TurnPatch = Partial<Pick<Turn, 'deadline' | 'default_radius_m' | 'conflict_m' | 'carry_allocations'>>;
export type LinkPatch = Partial<Pick<ShareLink, 'revoked' | 'expires_at' | 'label' | 'visible_layers' | 'air_picture'>>;
export interface DraftReview {
  rejected?: string[];
  owner_changes?: Change[] | null;
  owner_note?: string;
  ready?: boolean;
  clear?: boolean;
}
export interface Who {
  uid: string | null;
  email: string | null;
  anonymous: boolean;
  is_admin: boolean;
  role: 'owner' | 'admin' | null;
  claimed: boolean;
}
export interface AdminList {
  admins: { uid: string; email: string | null; role: 'owner' | 'admin'; added_at: string; me: boolean }[];
  invites: string[];
}
export interface Diagnostics {
  schema_version: number;
  last_keepalive: string | null;
  pg_net: boolean;
  server_time: string;
  maps: number;
  players: number;
  snapshots: number;
}
export interface Activity {
  id: number;
  at: string;
  actor: string;
  kind: string;
  detail: string | null;
}
export interface CampaignBackup {
  format: 'tacmap-campaign';
  version: number;
  exported_at: string;
  map: { id: string; name: string };
  assets: Asset[];
  /** Image files as data URLs, keyed by storage path, so a backup can be restored into a new project. */
  files?: Record<string, string>;
  [k: string]: unknown;
}

const MAP_COLS = 'id, name, basemap, center, zoom, live_channel, palette_assets, palette_symbols, archived';
const FEATURE_COLS = 'id, layer_id, kind, geometry, props, style, asset_id, z, owner_player_id';
const PLAYER_COLS = 'id, map_id, name, team, color, invite_token, visible_layers, target_layer_id, revoked, claimed_at, created_at, pin_set, pin_locked_until, last_seen_at';
const ASSET_COLS = 'id, name, path, mime, width, height, deleted_at';
const LINK_COLS = 'id, map_id, token, mode, visible_layers, expires_at, revoked, label, created_at, air_picture';
const WATCH_POLL_MS = 45_000;

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export class Backend {
  private channels = new Map<string, RealtimeChannel>();
  private listeners = new Set<() => void>();
  constructor(private sb: SupabaseClient) {}

  private async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    return must(await this.sb.rpc(fn, args)) as T;
  }

  /** The map's broadcast channel: we send "changed" pings on it and hear players' "draft" pings. */
  private live(map: MapMeta): RealtimeChannel | null {
    if (!map.live_channel) return null;
    let ch = this.channels.get(map.live_channel);
    if (!ch) {
      ch = this.sb.channel(liveChannelName(map.live_channel), { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'draft' }, () => this.listeners.forEach((fn) => fn())).subscribe();
      this.channels.set(map.live_channel, ch);
    }
    return ch;
  }
  /** Tell viewers and players that something changed. Carries no data; they re-read through their own RPC. */
  ping(map: MapMeta) {
    void this.live(map)?.send({ type: 'broadcast', event: 'changed', payload: {} });
  }
  /** Calls back when a player saved or readied a draft (ping), and on a slow timer as a safety net. */
  watchDrafts(map: MapMeta, onChange: () => void) {
    this.listeners.add(onChange);
    this.live(map);
    const timer = window.setInterval(onChange, WATCH_POLL_MS);
    const onVisible = () => !document.hidden && onChange();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      this.listeners.delete(onChange);
    };
  }
  dispose() {
    for (const ch of this.channels.values()) void this.sb.removeChannel(ch);
    this.channels.clear();
    this.listeners.clear();
  }

  // ---- account ----
  whoami = () => this.rpc<Who>('whoami');
  claimOwner = () => this.rpc<boolean>('claim_owner');
  acceptAdminInvite = () => this.rpc<boolean>('accept_admin_invite');
  listAdmins = () => this.rpc<AdminList>('list_admins');
  inviteAdmin = (email: string) => this.rpc<'added' | 'invited'>('invite_admin', { p_email: email });
  cancelAdminInvite = (email: string) => this.rpc<void>('cancel_admin_invite', { p_email: email });
  removeAdmin = (uid: string) => this.rpc<void>('remove_admin', { p_uid: uid });
  transferOwnership = (uid: string) => this.rpc<void>('transfer_ownership', { p_uid: uid });
  diagnostics = () => this.rpc<Diagnostics>('diagnostics');
  listActivity = (mapId: string | null, limit = 150) => this.rpc<Activity[]>('list_activity', { p_map_id: mapId, p_limit: limit });

  // ---- maps ----
  async listMaps() {
    const rows = must(await this.sb.from('maps').select(MAP_COLS).order('updated_at', { ascending: false })) as MapMeta[];
    return rows.map((m) => ({ ...m, basemap: asBasemap(m.basemap) }));
  }
  createMap = (name: string) => this.rpc<MapMeta>('create_map', { p_name: name });
  updateMap = (id: string, patch: MapPatch) => this.rpc<MapMeta>('update_map', { p_map_id: id, p_patch: patch });
  async loadMap(id: string) {
    const [layers, features] = await Promise.all([
      this.sb.from('layers').select('id, name, visible, locked, z').eq('map_id', id).order('z'),
      this.sb.from('features').select(FEATURE_COLS).eq('map_id', id).order('z').limit(20000),
    ]);
    return { layers: must(layers) as Layer[], features: must(features) as Feature[] };
  }
  async saveDiff(mapId: string, d: Diff) {
    // Order matters: layers must exist before the features that reference them.
    if (d.layerUpserts.length) must(await this.sb.from('layers').upsert(d.layerUpserts.map((l) => ({ ...l, map_id: mapId }))));
    for (let i = 0; i < d.featureUpserts.length; i += 500) {
      // Every row carries every column: PostgREST nulls columns that are missing from some rows of a batch.
      must(await this.sb.from('features').upsert(d.featureUpserts.slice(i, i + 500).map((f) => ({ ...f, owner_player_id: f.owner_player_id ?? null, map_id: mapId }))));
    }
    if (d.featureDeletes.length) must(await this.sb.from('features').delete().in('id', d.featureDeletes));
    if (d.layerDeletes.length) must(await this.sb.from('layers').delete().in('id', d.layerDeletes));
  }
  /** Current rows for these feature ids. Ids missing from the result no longer exist. */
  async fetchFeatures(mapId: string, ids: string[]) {
    if (!ids.length) return [];
    return must(await this.sb.from('features').select(FEATURE_COLS).eq('map_id', mapId).in('id', ids)) as Feature[];
  }

  // ---- graphics ----
  /** Includes soft-deleted graphics: objects already on the map still need them to draw. */
  async listAssets() {
    return must(await this.sb.from('assets').select(ASSET_COLS).order('created_at', { ascending: false })) as Asset[];
  }
  async uploadAsset(f: PreparedUpload) {
    const uid = (await this.sb.auth.getUser()).data.user?.id;
    if (!uid) throw new Error('Not signed in');
    const path = `${uid}/${crypto.randomUUID()}.${f.ext}`;
    must(await this.sb.storage.from(ASSET_BUCKET).upload(path, f.blob, { contentType: f.mime, cacheControl: '31536000' }));
    return this.rpc<Asset>('add_asset', { p_name: f.name, p_path: path, p_mime: f.mime, p_width: f.width, p_height: f.height });
  }
  setAssetDeleted = (id: string, deleted: boolean) => this.rpc<Asset>('update_asset', { p_asset_id: id, p_patch: { deleted } });
  assetUrl = (a: Asset) => publicAssetUrl(a.path);

  // ---- sharing ----
  async listLinks(mapId: string) {
    return must(await this.sb.from('share_links').select(LINK_COLS).eq('map_id', mapId).order('created_at', { ascending: false })) as ShareLink[];
  }
  createLink = (mapId: string, o: NewLink) =>
    this.rpc<ShareLink>('create_share_link', { p_map_id: mapId, p_mode: o.mode, p_visible_layers: o.visibleLayers, p_expires_at: o.expiresAt, p_label: o.label || null, p_air_picture: o.airPicture });
  updateLink = (id: string, patch: LinkPatch) => this.rpc<ShareLink>('update_share_link', { p_link_id: id, p_patch: patch });
  async deleteLink(id: string) {
    must(await this.sb.from('share_links').delete().eq('id', id));
  }

  // ---- players ----
  async listPlayers(mapId: string) {
    return must(await this.sb.from('players').select(PLAYER_COLS).eq('map_id', mapId).order('created_at')) as Player[];
  }
  createPlayer = (mapId: string, p: NewPlayer) =>
    this.rpc<Player>('create_player', { p_map_id: mapId, p_name: p.name, p_team: p.team, p_color: p.color, p_visible_layers: p.visibleLayers, p_target_layer_id: p.targetLayerId });
  updatePlayer = (id: string, patch: PlayerPatch) => this.rpc<Player>('update_player', { p_player_id: id, p_patch: patch });
  resetInvite = (id: string) => this.rpc<Player>('reset_player_invite', { p_player_id: id });
  setPin = (id: string, pin: string | null) => this.rpc<void>('set_player_pin', { p_player_id: id, p_pin: pin });
  clearPinLockout = (id: string) => this.rpc<void>('clear_pin_lockout', { p_player_id: id });
  assignUnits = (mapId: string, featureIds: string[], playerId: string | null) =>
    this.rpc<number>('assign_units', { p_map_id: mapId, p_feature_ids: featureIds, p_player_id: playerId });
  setTeamVisibility = (mapId: string, team: string, layers: string[] | null) =>
    this.rpc<number>('set_team_visibility', { p_map_id: mapId, p_team: team, p_visible_layers: layers });

  // ---- turns ----
  getTurn = (mapId: string) => this.rpc<TurnBundle>('get_turn', { p_map_id: mapId });
  openTurn = (mapId: string, patch: TurnPatch = {}) => this.rpc<string>('open_turn', { p_map_id: mapId, p_patch: patch });
  updateTurn = (turnId: string, patch: TurnPatch) => this.rpc<void>('update_turn', { p_turn_id: turnId, p_patch: patch });
  setMoveRule = (turnId: string, target: { feature_id?: string; asset_id?: string }, radius: number | null) =>
    this.rpc<void>('set_move_rule', { p_turn_id: turnId, p_feature_id: target.feature_id ?? null, p_asset_id: target.asset_id ?? null, p_radius_m: radius });
  saveAllocation = (turnId: string, a: Partial<Allocation>) => this.rpc<string>('save_allocation', { p_turn_id: turnId, p: a });
  deleteAllocation = (id: string) => this.rpc<void>('delete_allocation', { p_allocation_id: id });
  lockTurn = (turnId: string) => this.rpc<void>('lock_turn', { p_turn_id: turnId });
  unlockTurn = (turnId: string) => this.rpc<void>('unlock_turn', { p_turn_id: turnId });
  reviewDraft = (turnId: string, playerId: string, patch: DraftReview) => this.rpc<void>('review_draft', { p_turn_id: turnId, p_player_id: playerId, p_patch: patch });
  pushTurn = (turnId: string) => this.rpc<{ pushed: number; next: number; applied: number }>('push_turn', { p_turn_id: turnId });

  // ---- tech tree and points ----
  getEconomy = (mapId: string) => this.rpc<Economy>('get_economy', { p_map_id: mapId });
  saveTechItem = (mapId: string, item: Partial<TechItem>) => this.rpc<string>('save_tech_item', { p_map_id: mapId, p: item });
  deleteTechItem = (id: string) => this.rpc<void>('delete_tech_item', { p_item_id: id });
  moveTechItems = (mapId: string, moves: { id: string; x: number; y: number }[]) => this.rpc<number>('move_tech_items', { p_map_id: mapId, p: moves });
  saveSpawnZone = (mapId: string, z: Partial<SpawnZone>) => this.rpc<string>('save_spawn_zone', { p_map_id: mapId, p: z });
  deleteSpawnZone = (id: string) => this.rpc<void>('delete_spawn_zone', { p_zone_id: id });
  setPlayerPoints = (playerId: string, spawn: number | null, research: number | null) =>
    this.rpc<void>('set_player_points', { p_player_id: playerId, p_spawn: spawn, p_research: research });
  setPlayerTech = (playerId: string, itemId: string, unlocked: boolean) =>
    this.rpc<void>('set_player_tech', { p_player_id: playerId, p_item_id: itemId, p_unlocked: unlocked });

  // ---- ground combat ----
  getCombatAdmin = (mapId: string) => this.rpc<CombatAdmin>('get_combat_admin', { p_map_id: mapId });
  saveWeapon = (mapId: string, w: Partial<WeaponProfile> & { deleted?: boolean }) => this.rpc<string>('save_weapon', { p_map_id: mapId, p: w });
  saveUnitTemplate = (mapId: string, t: Partial<UnitTemplate> & { deleted?: boolean }) => this.rpc<string>('save_unit_template', { p_map_id: mapId, p: t });
  saveCombatSettings = (mapId: string, s: Record<string, unknown>) => this.rpc<number>('save_combat_settings', { p_map_id: mapId, p: s });
  setUnitState = (featureId: string, patch: { strength?: number; experience?: number; stationary_turns?: number }) => this.rpc<void>('set_unit_state', { p_feature_id: featureId, p: patch });
  endEngagement = (id: string) => this.rpc<void>('end_engagement', { p_id: id });
  getCombatInputs = (turnId: string) => this.rpc<CombatInputs>('get_combat_inputs', { p_turn_id: turnId });
  saveCombatPreview = (turnId: string, data: PreviewData, result: CombatResult) => this.rpc<{ signature: string }>('save_combat_preview', { p_turn_id: turnId, p: { data, result } });
  getCombatPreview = (turnId: string) => this.rpc<{ data: PreviewData; result: CombatResult; created_at: string; stale: boolean } | null>('get_combat_preview', { p_turn_id: turnId });
  replaceTerrain = (mapId: string, p: { zones: unknown[]; area: unknown; source: string; options: unknown }) => this.rpc<import('../lib/types').TerrainStats>('replace_terrain', { p_map_id: mapId, p });
  getTerrain = (mapId: string) => this.rpc<GeoJSON.FeatureCollection & { stats: import('../lib/types').TerrainStats; area: unknown }>('get_terrain', { p_map_id: mapId });

  // ---- air ----
  getAirAdmin = (mapId: string) => this.rpc<import('../lib/types').AirAdmin>('get_air_admin', { p_map_id: mapId });
  saveAirframe = (mapId: string, a: Partial<import('../lib/types').Airframe> & { deleted?: boolean }) => this.rpc<string>('save_airframe', { p_map_id: mapId, p: a });
  saveAirFamily = (mapId: string, f: Partial<import('../lib/types').AirFamily> & { deleted?: boolean }) => this.rpc<string>('save_air_family', { p_map_id: mapId, p: f });
  seedAirFamilies = (mapId: string) => this.rpc<number>('seed_air_families', { p_map_id: mapId });
  saveAirWeapon = (mapId: string, w: Partial<import('../lib/types').AirWeapon> & { deleted?: boolean }) => this.rpc<string>('save_air_weapon', { p_map_id: mapId, p: w });
  saveSquadron = (mapId: string, q: Partial<import('../lib/types').Squadron>) => this.rpc<string>('save_squadron', { p_map_id: mapId, p: q });
  getRegions = (mapId: string) => this.rpc<RegionAdmin>('get_regions', { p_map_id: mapId });
  saveRegions = (mapId: string, regions: { code: string; name: string; country: string; a3: string; capital: boolean; geometry: unknown }[], replace = false) =>
    this.rpc<number>('save_regions', { p_map_id: mapId, p: { regions }, p_replace: replace });
  setCountry = (mapId: string, a3: string, p: { owner_player_id?: string | null; owner_team?: string | null; capital?: string; deleted?: boolean; clear_surrender?: boolean }) =>
    this.rpc<void>('set_country', { p_map_id: mapId, p_a3: a3, p });
  setRegion = (id: string, p: { owner_player_id?: string | null; owner_team?: string | null; bonus_sp?: number | null; ever_captured?: boolean }) =>
    this.rpc<void>('set_region', { p_id: id, p });
  getCapturePreview = (turnId: string) => this.rpc<import('../lib/types').CapturePlan>('get_capture_preview', { p_turn_id: turnId });
  setCaptureOverrides = (turnId: string, p: import('../lib/types').CaptureOverrides) => this.rpc<void>('set_capture_overrides', { p_turn_id: turnId, p });
  saveAirRole = (mapId: string, r: Partial<import('../lib/types').AirRole> & { deleted?: boolean }) => this.rpc<string>('save_air_role', { p_map_id: mapId, p: r });
  deleteSquadron = (id: string) => this.rpc<void>('delete_squadron', { p_id: id });

  // ---- history ----
  getSnapshot = (mapId: string, turn: number) => this.rpc<SnapshotPayload | null>('get_snapshot', { p_map_id: mapId, p_turn: turn });
  rollbackTo = (mapId: string, turn: number) => this.rpc<{ turn: number; rollback_of: number }>('rollback_to', { p_map_id: mapId, p_turn: turn });

  /** Backup = the database export plus the image files, so it also restores into a brand-new project. */
  async exportCampaign(mapId: string): Promise<CampaignBackup> {
    const backup = await this.rpc<CampaignBackup>('export_campaign', { p_map_id: mapId });
    const files: Record<string, string> = {};
    await Promise.all(
      backup.assets.map(async (a) => {
        try {
          const blob = await (await fetch(publicAssetUrl(a.path))).blob();
          files[a.path] = await new Promise<string>((ok, bad) => {
            const r = new FileReader();
            r.onload = () => ok(r.result as string);
            r.onerror = () => bad(r.error);
            r.readAsDataURL(blob);
          });
        } catch {
          /* a missing image must not make the whole backup fail */
        }
      }),
    );
    return { ...backup, files };
  }
  async importCampaign(backup: CampaignBackup, replace: boolean): Promise<string> {
    const { files = {}, ...data } = backup;
    // Put back any image that is not in this project's storage (restore into a new project).
    for (const a of backup.assets ?? []) {
      const dataUrl = files[a.path];
      if (!dataUrl || !/^data:image\/(png|webp|svg\+xml);base64,/.test(dataUrl)) continue;
      const there = await fetch(publicAssetUrl(a.path), { method: 'HEAD' }).then((r) => r.ok, () => false);
      if (there) continue;
      const blob = await (await fetch(dataUrl)).blob();
      await this.sb.storage.from(ASSET_BUCKET).upload(a.path, blob, { contentType: a.mime, cacheControl: '31536000' });
    }
    return this.rpc<string>('import_campaign', { p: data, p_replace: replace });
  }

  // ---- settings ----
  getSettings = (mapId: string) => this.rpc<{ discord: string | null; pg_net: boolean }>('get_settings', { p_map_id: mapId });
  setDiscordWebhook = (mapId: string, url: string | null) => this.rpc<void>('set_discord_webhook', { p_map_id: mapId, p_url: url });
  testDiscordWebhook = (mapId: string) => this.rpc<boolean>('test_discord_webhook', { p_map_id: mapId });
}

export const backend: Backend | null = supabase ? new Backend(supabase) : null;
