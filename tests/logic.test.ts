import { beforeEach, describe, expect, it } from 'vitest';
import { handleRequest, type Store } from '../apps-script/Code.gs';
import { extractUrl, nights, parseNumber, platformOf, sortLocations, titleFromUrl, leaders } from '../src/lib';

type Entry = { group: string; kind: string; id: string; data: any };
let entries: Entry[];
let clock: string;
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
const send = (req: Record<string, unknown>) =>
  handleRequest(store, req, { uuid: () => crypto.randomUUID(), now: () => clock });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return 'ok';
};
const house = { url: 'https://www.airbnb.de/rooms/1', title: 'Haus', price: 1000 };

let groupId: string;
let anna: { groupId: string; memberId: string; token: string };
let ben: typeof anna;
beforeEach(() => {
  entries = [];
  clock = '2027-01-01T10:00:00.000Z';
  anna = send({ action: 'create', group: { name: 'Test', people: 4 }, memberName: 'Anna' });
  groupId = anna.groupId;
  ben = send({ action: 'join', groupId, memberName: 'Ben' });
});
const as = (who: typeof anna, req: Record<string, unknown>) =>
  send({ groupId, memberId: who.memberId, token: who.token, ...req });

describe('Speicher-Logik', () => {
  it('gibt Tokens nie im Gruppenstand heraus', () => {
    const state = send({ action: 'get', groupId });
    expect(state.members.map((m: any) => m.name)).toEqual(['Anna', 'Ben']);
    expect(JSON.stringify(state)).not.toContain(anna.token);
  });
  it('lässt niemanden für andere abstimmen', () => {
    const id = as(anna, { action: 'saveLocation', location: house }).locations[0].id;
    const forged = { action: 'vote', locationId: id, value: 'yes', memberId: anna.memberId, token: ben.token };
    expect(code(() => as(ben, forged))).toBe('not_member');
    expect(code(() => as(ben, { ...forged, token: undefined }))).toBe('not_member');
  });
  it('zählt pro Person nur eine Stimme, änderbar und zurücknehmbar', () => {
    const id = as(anna, { action: 'saveLocation', location: house }).locations[0].id;
    as(ben, { action: 'vote', locationId: id, value: 'yes' });
    expect(as(ben, { action: 'vote', locationId: id, value: 'no' }).votes).toEqual([
      { locationId: id, memberId: ben.memberId, value: 'no' },
    ]);
    expect(as(ben, { action: 'vote', locationId: id, value: null }).votes).toEqual([]);
  });
  it('schließt die Abstimmung nach der Frist', () => {
    const id = as(anna, { action: 'saveLocation', location: house }).locations[0].id;
    as(anna, { action: 'updateGroup', group: { name: 'Test', people: 4, deadline: '2027-01-02T10:00:00.000Z' } });
    expect(code(() => as(ben, { action: 'vote', locationId: id, value: 'yes' }))).toBe('ok');
    clock = '2027-01-02T10:00:00.001Z';
    expect(code(() => as(ben, { action: 'vote', locationId: id, value: 'no' }))).toBe('closed');
  });
  it('erlaubt Bearbeiten und Löschen nur Ersteller:innen und Gruppenleitung', () => {
    const id = as(anna, { action: 'saveLocation', location: house }).locations[0].id;
    expect(code(() => as(ben, { action: 'deleteLocation', locationId: id }))).toBe('forbidden');
    expect(code(() => as(ben, { action: 'saveLocation', locationId: id, location: house }))).toBe('forbidden');
    expect(code(() => as(ben, { action: 'updateGroup', group: { name: 'x', people: 1 } }))).toBe('forbidden');
    expect(code(() => as(ben, { action: 'removeMember', targetId: anna.memberId }))).toBe('forbidden');
  });
  it('räumt Stimmen und Kommentare beim Löschen mit auf', () => {
    const id = as(ben, { action: 'saveLocation', location: house }).locations[0].id;
    as(ben, { action: 'vote', locationId: id, value: 'yes' });
    as(ben, { action: 'addComment', locationId: id, text: 'Schön' });
    expect(as(anna, { action: 'deleteLocation', locationId: id })).toMatchObject({ locations: [], votes: [], comments: [] });
  });
  it('entfernt Mitglieder samt Stimmen', () => {
    const id = as(anna, { action: 'saveLocation', location: house }).locations[0].id;
    as(ben, { action: 'vote', locationId: id, value: 'yes' });
    const state = as(anna, { action: 'removeMember', targetId: ben.memberId });
    expect(state.members).toHaveLength(1);
    expect(state.votes).toEqual([]);
    expect(code(() => as(ben, { action: 'vote', locationId: id, value: 'yes' }))).toBe('not_member');
  });
  it('lehnt gefährliche Links, doppelte Namen und fremde Gruppen ab', () => {
    const bad = { ...house, url: 'javascript:alert(1)' };
    expect(code(() => as(anna, { action: 'saveLocation', location: bad }))).toBe('invalid');
    expect(code(() => send({ action: 'join', groupId, memberName: 'anna' }))).toBe('invalid');
    expect(code(() => send({ action: 'get', groupId: 'gibt-es-nicht' }))).toBe('not_found');
  });
});

describe('Hilfsfunktionen', () => {
  it('erkennt Plattformen', () => {
    expect(platformOf('https://www.airbnb.de/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://airbnb.co.uk/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://www.airbnb.com.au/rooms/1')).toBe('Airbnb');
    expect(platformOf('https://abnb.me/xyz')).toBe('Airbnb');
    expect(platformOf('https://www.booking.com/hotel/it/a.html')).toBe('Booking.com');
    expect(platformOf('https://notbooking.com/')).toBe('Andere');
    expect(platformOf('quatsch')).toBe('Andere');
  });
  it('liest Links und Titel', () => {
    expect(extractUrl('Schau mal: https://abnb.me/abc toll')).toBe('https://abnb.me/abc');
    expect(titleFromUrl('https://www.booking.com/hotel/it/villa-bella.de.html?aid=1')).toBe('Villa Bella');
  });
  it('versteht deutsche und englische Zahlen', () => {
    expect(['1.250,50', '1.250', '4,8', '4.85', '1 250 €', ''].map(parseNumber)).toEqual([1250.5, 1250, 4.8, 4.85, 1250, null]);
    expect(parseNumber('abc')).toBeNaN();
  });
  it('zählt Nächte über die Zeitumstellung', () => {
    expect(nights({ start: '2027-03-27', end: '2027-03-29' })).toBe(2);
  });
  it('sortiert nach Stimmen, Preis und Bewertung über beide Skalen', () => {
    as(anna, { action: 'saveLocation', location: { ...house, title: 'A', rating: 4.5, ratingScale: 5 } });
    as(anna, { action: 'saveLocation', location: { ...house, title: 'B', price: 500, rating: 8.8, ratingScale: 10 } });
    let state = as(anna, { action: 'saveLocation', location: { ...house, title: 'C', price: null } });
    const id = (t: string) => state.locations.find((l: any) => l.title === t).id;
    expect(leaders(state).size).toBe(0);
    as(anna, { action: 'vote', locationId: id('C'), value: 'yes' });
    state = as(ben, { action: 'vote', locationId: id('A'), value: 'no' });
    const titles = (k: any) => sortLocations(state, k).map((l) => l.title).join('');
    expect([titles('votes'), titles('price'), titles('rating')]).toEqual(['CBA', 'BAC', 'ABC']);
    expect([...leaders(state)]).toEqual([id('C')]);
  });
});
