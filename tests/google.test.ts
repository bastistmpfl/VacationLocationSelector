import { expect, it, vi } from 'vitest';
import { doPost } from '../apps-script/Code.gs';
import { fakeGoogle } from './fake-google.mjs';

it('speichert über doPost im Sheet und liest es wieder', () => {
  const { sheets, globals, lock } = fakeGoogle();
  for (const [k, v] of Object.entries(globals)) vi.stubGlobal(k, v);
  const post = (req: unknown) => JSON.parse(doPost({ postData: { contents: JSON.stringify(req) } }).text);

  const { data: me } = post({ action: 'create', group: { name: '=1+1', people: 2 }, memberName: 'Anna' });
  const auth = { groupId: me.groupId, memberId: me.memberId, token: me.token };
  const location = { url: 'https://example.com', title: 'Haus' };
  const saved = post({ ...auth, action: 'saveLocation', location }).data;
  const locationId = saved.locations[0].id;
  for (const value of ['yes', 'no', null, 'maybe']) post({ ...auth, action: 'vote', locationId, value });

  expect(post({ action: 'get', groupId: me.groupId }).data.votes).toMatchObject([{ value: 'maybe' }]);
  // Kopfzeile, Gruppe, Mitglied, Unterkunft, Stimme
  expect(sheets.Daten).toHaveLength(5);
  // Keine Zelle beginnt wie eine Formel.
  expect(sheets.Daten.flat().some((c: string) => /^[=+@-]/.test(c))).toBe(false);
  expect(post({ action: 'get', groupId: 'x' })).toMatchObject({ ok: false, code: 'not_found' });
  expect(lock.held).toBe(false);
});
