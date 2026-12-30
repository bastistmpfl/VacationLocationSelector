import type { Amenity, Group, GroupState, Location, VoteValue } from './types';

export const AMENITY_LABELS: Record<Amenity, string> = {
  pool: 'Pool',
  wifi: 'WLAN',
  kitchen: 'Küche',
  parking: 'Parkplatz',
  ac: 'Klimaanlage',
  pets: 'Haustiere erlaubt',
  sea: 'Nah am Meer',
};
export const AMENITIES = Object.keys(AMENITY_LABELS) as Amenity[];

export const VOTES: { value: VoteValue; emoji: string; label: string }[] = [
  { value: 'yes', emoji: '👍', label: 'Gerne' },
  { value: 'maybe', emoji: '🤷', label: 'Geht so' },
  { value: 'no', emoji: '👎', label: 'Lieber nicht' },
];

export type Platform = 'Airbnb' | 'Booking.com' | 'Andere';

export function platformOf(url: string): Platform {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 'Andere';
  }
  if (/(^|\.)airbnb\.(com?\.)?[a-z]{2,3}$/.test(host) || host === 'abnb.me') return 'Airbnb';
  if (/(^|\.)booking\.com$/.test(host)) return 'Booking.com';
  return 'Andere';
}

/** Apps teilen oft „Schau mal: https://…“ – wir nehmen nur den Link. */
export function extractUrl(text: string): string {
  return text.match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? text.trim();
}

/** Booking.com-Links enthalten den Namen: /hotel/it/villa-bella.de.html → „Villa Bella“ */
export function titleFromUrl(url: string): string {
  if (platformOf(url) !== 'Booking.com') return '';
  const slug = new URL(url).pathname.match(/\/hotel\/[a-z]{2}\/([^/.]+)/i)?.[1];
  if (!slug) return '';
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

/** Versteht „1.250,50“, „1250.50“ und „4,8“. Leer = null, Unsinn = NaN. */
export function parseNumber(input: string): number | null {
  let s = input.replace(/[\s€]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const formatEuro = (n: number) => euro.format(n);
export const formatNumber = (n: number) => n.toLocaleString('de-DE');

export function nights(group: Pick<Group, 'start' | 'end'>): number | null {
  if (!group.start || !group.end) return null;
  return Math.round((Date.parse(group.end) - Date.parse(group.start)) / 86_400_000);
}

export function formatRange(group: Pick<Group, 'start' | 'end'>): string {
  const day = (s: string) =>
    new Date(`${s}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  if (group.start && group.end) return `${day(group.start)} – ${day(group.end)}`;
  if (group.start) return `ab ${day(group.start)}`;
  if (group.end) return `bis ${day(group.end)}`;
  return 'Termin noch offen';
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** ISO → Wert für <input type="datetime-local"> in lokaler Zeit */
export function toLocalInput(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export interface Tally {
  yes: string[];
  maybe: string[];
  no: string[];
  score: number;
  total: number;
}

export function tally(state: GroupState, locationId: string): Tally {
  const names = new Map(state.members.map((m) => [m.id, m.name]));
  const t: Tally = { yes: [], maybe: [], no: [], score: 0, total: 0 };
  for (const v of state.votes) {
    if (v.locationId === locationId) t[v.value].push(names.get(v.memberId) ?? '?');
  }
  t.score = t.yes.length - t.no.length;
  t.total = t.yes.length + t.maybe.length + t.no.length;
  return t;
}

export type SortKey = 'votes' | 'price' | 'rating' | 'new';

export function sortLocations(state: GroupState, key: SortKey): Location[] {
  const tallies = new Map(state.locations.map((l) => [l.id, tally(state, l.id)]));
  const byVotes = (a: Location, b: Location) => {
    const [x, y] = [tallies.get(a.id)!, tallies.get(b.id)!];
    return y.score - x.score || y.yes.length - x.yes.length;
  };
  const byNew = (a: Location, b: Location) => b.createdAt.localeCompare(a.createdAt);
  const relRating = (l: Location) => (l.rating === null ? -1 : l.rating / l.ratingScale);
  const price = (l: Location) => l.price ?? Number.MAX_VALUE;
  return [...state.locations].sort((a, b) => {
    if (key === 'price') return price(a) - price(b) || byVotes(a, b);
    if (key === 'rating') return relRating(b) - relRating(a) || byVotes(a, b);
    if (key === 'new') return byNew(a, b);
    return byVotes(a, b) || byNew(a, b);
  });
}

/** Alle Unterkünfte mit der höchsten positiven Punktzahl (bei Gleichstand mehrere). */
export function leaders(state: GroupState): Set<string> {
  const scores = state.locations.map((l) => [l.id, tally(state, l.id).score] as const);
  const best = Math.max(0, ...scores.map(([, s]) => s));
  return new Set(best > 0 ? scores.filter(([, s]) => s === best).map(([id]) => id) : []);
}

export const isClosed = (group: Group, now = Date.now()) => !!group.deadline && now > Date.parse(group.deadline);

/** Ort → Koordinaten über OpenStreetMap. Ohne Treffer erscheint die Unterkunft nur nicht auf der Karte. */
export async function geocode(place: string): Promise<{ lat: number; lng: number } | null> {
  if (!place) return null;
  try {
    const q = new URLSearchParams({ q: place, format: 'json', limit: '1' });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { signal: AbortSignal.timeout(6000) });
    const [hit] = await res.json();
    return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
  } catch {
    return null;
  }
}
