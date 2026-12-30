import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handleRequest, type Store } from '../apps-script/Code.gs';
import { extractUrl, nights, parseNumber, platformOf, sortLocations, titleFromUrl, leaders } from '../src/lib';
import { hasPhp, startPhp } from './php-server';

type Send = (req: Record<string, unknown>) => Promise<any>;
type Entry = { group: string; kind: string; id: string; data: any };

let entries: Entry[] = [];
const store: Store = {
  list: (g) => entries.filter((e) => e.group === g),
  put(group, kind, id, data) {
    const old = entries.find((e) => e.group === group && e.kind === kind && e.id === id);
    if (old) old.data = data;
    else entries.push({ group, kind, id, data });
  },
  remove(group, kind, id) {
    entries = entries.filter((e) => !(e.group === group && e.kind === kind && e.id === id));
  },
};
const sendToScript: Send = async (req) =>
  handleRequest(store, req, { uuid: () => crypto.randomUUID(), now: () => new Date().toISOString() });

let php: Awaited<ReturnType<typeof startPhp>> | undefined;
const sendToPhp: Send = async (req) => {
  const res = await php!.post(req);
  if (!res.ok) throw Object.assign(new Error(res.error), { code: res.code });
  return res.data;
};

let send: Send = sendToScript;
const code = async (request: Promise<unknown>) => {
  try {
    await request;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return 'ok';
};
const house = { url: 'https://www.airbnb.de/rooms/1', title: 'Haus', price: 1000 };
const day = 86_400_000;

let groupId: string;
let anna: { groupId: string; memberId: string; token: string };
let ben: typeof anna;
const setup = async () => {
  anna = await send({ action: 'create', group: { name: 'Test', people: 4 }, memberName: 'Anna' });
  groupId = anna.groupId;
  ben = await send({ action: 'join', groupId, memberName: 'Ben' });
};
const as = (who: typeof anna, req: Record<string, unknown>) =>
  send({ groupId, memberId: who.memberId, token: who.token, ...req });

describe.each([
  ['Google-Skript und Demo', sendToScript, true],
  ['PHP auf eigenem Server', sendToPhp, hasPhp],
] as const)('Speicher-Logik: %s', (_, backend, available) => {
  beforeAll(async () => {
    if (available && backend === sendToPhp) php = await startPhp();
  });
  afterAll(() => php?.stop());
  beforeEach(async ({ skip }) => {
    if (!available) skip('PHP ist nicht installiert');
    send = backend;
    await setup();
  });

  it('gibt Tokens nie im Gruppenstand heraus', async () => {
    const state = await send({ action: 'get', groupId });
    expect(state.members.map((m: any) => m.name)).toEqual(['Anna', 'Ben']);
    expect(JSON.stringify(state)).not.toContain(anna.token);
  });
  it('lässt niemanden für andere abstimmen', async () => {
    const id = (await as(anna, { action: 'saveLocation', location: house })).locations[0].id;
    const forged = { action: 'vote', locationId: id, value: 'yes', memberId: anna.memberId, token: ben.token };
    expect(await code(as(ben, forged))).toBe('not_member');
    expect(await code(as(ben, { ...forged, token: undefined }))).toBe('not_member');
  });
  it('meldet mit einem vorhandenen Namen wieder als dieselbe Person an', async () => {
    const again = await send({ action: 'join', groupId, memberName: ' anna ' });
    expect([again.memberId, again.token]).toEqual([anna.memberId, anna.token]);
    expect(again.state.members).toHaveLength(2);
    expect(JSON.stringify(again.state)).not.toContain(anna.token);
    const carla = await send({ action: 'join', groupId, memberName: 'Carla' });
    expect(carla.memberId).not.toBe(anna.memberId);
    expect(carla.state.members).toHaveLength(3);
  });
  it('zählt pro Person nur eine Stimme, änderbar und zurücknehmbar', async () => {
    const id = (await as(anna, { action: 'saveLocation', location: house })).locations[0].id;
    await as(ben, { action: 'vote', locationId: id, value: 'yes' });
    expect((await as(ben, { action: 'vote', locationId: id, value: 'no' })).votes).toEqual([
      { locationId: id, memberId: ben.memberId, value: 'no' },
    ]);
    expect((await as(ben, { action: 'vote', locationId: id, value: null })).votes).toEqual([]);
  });
  it('schließt die Abstimmung nach der Frist', async () => {
    const id = (await as(anna, { action: 'saveLocation', location: house })).locations[0].id;
    const deadline = (ms: number) =>
      as(anna, { action: 'updateGroup', group: { name: 'Test', people: 4, deadline: new Date(Date.now() + ms).toISOString() } });
    await deadline(day);
    expect(await code(as(ben, { action: 'vote', locationId: id, value: 'yes' }))).toBe('ok');
    await deadline(-1000);
    expect(await code(as(ben, { action: 'vote', locationId: id, value: 'no' }))).toBe('closed');
  });
  it('erlaubt Bearbeiten und Löschen nur Ersteller:innen und Gruppenleitung', async () => {
    const id = (await as(anna, { action: 'saveLocation', location: house })).locations[0].id;
    expect(await code(as(ben, { action: 'deleteLocation', locationId: id }))).toBe('forbidden');
    expect(await code(as(ben, { action: 'saveLocation', locationId: id, location: house }))).toBe('forbidden');
    expect(await code(as(ben, { action: 'updateGroup', group: { name: 'x', people: 1 } }))).toBe('forbidden');
    expect(await code(as(ben, { action: 'removeMember', targetId: anna.memberId }))).toBe('forbidden');
  });
  it('räumt Stimmen und Kommentare beim Löschen mit auf', async () => {
    const id = (await as(ben, { action: 'saveLocation', location: house })).locations[0].id;
    await as(ben, { action: 'vote', locationId: id, value: 'yes' });
    await as(ben, { action: 'addComment', locationId: id, text: 'Schön' });
    expect(await as(anna, { action: 'deleteLocation', locationId: id })).toMatchObject({ locations: [], votes: [], comments: [] });
  });
  it('entfernt Mitglieder samt Stimmen', async () => {
    const id = (await as(anna, { action: 'saveLocation', location: house })).locations[0].id;
    await as(ben, { action: 'vote', locationId: id, value: 'yes' });
    const state = await as(anna, { action: 'removeMember', targetId: ben.memberId });
    expect(state.members).toHaveLength(1);
    expect(state.votes).toEqual([]);
    expect(await code(as(ben, { action: 'vote', locationId: id, value: 'yes' }))).toBe('not_member');
  });
  it('lehnt gefährliche Links, leere Namen und fremde Gruppen ab', async () => {
    const bad = { ...house, url: 'javascript:alert(1)' };
    expect(await code(as(anna, { action: 'saveLocation', location: bad }))).toBe('invalid');
    expect(await code(send({ action: 'join', groupId, memberName: ' ' }))).toBe('invalid');
    expect(await code(send({ action: 'get', groupId: 'gibt-es-nicht' }))).toBe('not_found');
  });
});

describe('Hilfsfunktionen', () => {
  it('erkennt Plattformen', async () => {
    expect(platformOf('https://www.airbnb.de/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://airbnb.co.uk/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://www.airbnb.com.au/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://abnb.me/xyz')).toBe('Airbnb');
    expect(platformOf('https://www.booking.com/hotel/it/a.html')).toBe('Booking.com');
    expect(platformOf('https://notbooking.com/')).toBe('Andere');
    expect(platformOf('quatsch')).toBe('Andere');
  });
  it('liest Links und Titel', async () => {
    expect(extractUrl('Schau mal: https://abnb.me/abc toll')).toBe('https://abnb.me/abc');
    expect(titleFromUrl('https://www.booking.com/hotel/it/villa-bella.de.html?aid=1')).toBe('Villa Bella');
  });
  it('versteht deutsche und englische Zahlen', async () => {
    expect(['1.250,50', '1.250', '4,8', '4.85', '1 250 €', ''].map(parseNumber)).toEqual([1250.5, 1250, 4.8, 4.85, 1250, null]);
    expect(parseNumber('abc')).toBeNaN();
  });
  it('zählt Nächte über die Zeitumstellung', async () => {
    expect(nights({ start: '2027-03-27', end: '2027-03-29' })).toBe(2);
  });
  it('sortiert nach Stimmen, Preis und Bewertung über beide Skalen', async () => {
    send = sendToScript;
    await setup();
    await as(anna, { action: 'saveLocation', location: { ...house, title: 'A', rating: 4.5, ratingScale: 5 } });
    await as(anna, { action: 'saveLocation', location: { ...house, title: 'B', price: 500, rating: 8.8, ratingScale: 10 } });
    let state = await as(anna, { action: 'saveLocation', location: { ...house, title: 'C', price: null } });
    const id = (t: string) => state.locations.find((l: any) => l.title === t).id;
    expect(leaders(state).size).toBe(0);
    await as(anna, { action: 'vote', locationId: id('C'), value: 'yes' });
    state = await as(ben, { action: 'vote', locationId: id('A'), value: 'no' });
    const titles = (k: any) => sortLocations(state, k).map((l) => l.title).join('');
    expect([titles('votes'), titles('price'), titles('rating')]).toEqual(['CBA', 'BAC', 'ABC']);
    expect([...leaders(state)]).toEqual([id('C')]);
  });
});
