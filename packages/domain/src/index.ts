// CaféQuest domain logic — XP, levels, ranks, quest progress.
// Pure functions, shared by web + (future) mobile.
// NOTE: the server (Postgres) is the source of truth for stored XP; these helpers
// compute level/rank/progress for display and validation.

export interface Rank {
  name: string;
  minLevel: number;
}

// Placeholder ladder from wiki/product/Game Mechanics.md — tune with playtesting.
export const RANKS: readonly Rank[] = [
  { name: 'Bean Novice', minLevel: 1 },
  { name: 'Café Regular', minLevel: 5 },
  { name: 'Brew Hunter', minLevel: 10 },
  { name: 'Café Connoisseur', minLevel: 20 },
];

export const XP_PER_CHECKIN = 10;
export const XP_FIRST_VISIT_BONUS = 15;

/** Cumulative XP required to reach a given level. Placeholder curve: 100 * (level-1)^1.5. */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.floor(100 * Math.pow(level - 1, 1.5));
}

/** Level for a given cumulative XP. */
export function levelFromXp(xp: number): number {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
}

/** XP remaining until the next level. */
export function xpToNextLevel(xp: number): number {
  const next = levelFromXp(xp) + 1;
  return Math.max(0, xpForLevel(next) - xp);
}

/** Rank name for a level. */
export function rankForLevel(level: number): string {
  let rank = RANKS[0]!.name;
  for (const r of RANKS) if (level >= r.minLevel) rank = r.name;
  return rank;
}

/** Rank name for a cumulative XP total. */
export function rankForXp(xp: number): string {
  return rankForLevel(levelFromXp(xp));
}

export interface QuestProgress {
  progress: number;
  target: number;
}

export function isQuestComplete(p: QuestProgress): boolean {
  return p.progress >= p.target;
}

/** Goal-gradient UI helper: 0-100 completion percent. */
export function questPercent(p: QuestProgress): number {
  if (p.target <= 0) return 0;
  return Math.min(100, Math.round((p.progress / p.target) * 100));
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Matches ST_DWithin(..., 100) geofence radius in record_check_in RPC. */
export const GPS_CHECKIN_RADIUS_METERS = 100;

/** Haversine great-circle distance between two WGS84 points, rounded to meters. */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const EARTH_RADIUS_M = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinHalfLng * sinHalfLng;
  return Math.round(2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

/** Human-friendly distance label ('85 m' or '1.9 km'). */
export function formatDistance(meters: number): string {
  const m = Math.max(0, Math.round(meters));
  if (m < 1000) return `${m} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export interface CheckInQrPayload {
  cafeId: string;
  token: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QR_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

/** Strict UUID format guard (prevents Postgres 22P02 crashes on route params). */
export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

/**
 * Safely parse a CaféQuest counter QR URL (full http/https or relative /checkin path).
 * Returns null for non-CaféQuest URLs, unsafe schemes, malformed UUIDs, or invalid tokens.
 */
export function parseCheckInQrPayload(raw: string): CheckInQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed, 'https://cafequest.local');
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.pathname !== '/checkin' && !url.pathname.endsWith('/checkin')) return null;

  const cafeId = url.searchParams.get('cafe')?.trim() ?? '';
  const token = url.searchParams.get('token')?.trim() ?? '';
  if (!isValidUuid(cafeId) || !QR_TOKEN_RE.test(token)) return null;

  return { cafeId, token };
}
