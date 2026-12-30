import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasPhp, startPhp } from './php-server';

describe.skipIf(!hasPhp)('ferien.php auf dem Server', () => {
  let php: Awaited<ReturnType<typeof startPhp>>;
  beforeAll(async () => void (php = await startPhp()));
  afterAll(() => php?.stop());
  const create = async () => (await php.post({ action: 'create', group: { name: 'Test', people: 2 }, memberName: 'Anna' })).data;

  it('verliert bei gleichzeitigen Anfragen nichts', async () => {
    const { groupId } = await create();
    const names = Array.from({ length: 30 }, (_, i) => `Person ${i}`);
    const joined = await Promise.all(names.map((memberName) => php.post({ action: 'join', groupId, memberName })));
    expect(joined.every((r) => r.ok)).toBe(true);
    expect((await php.post({ action: 'get', groupId })).data.members).toHaveLength(31);
  });
  it('gibt gespeicherte Dateien beim direkten Aufruf nicht preis', async () => {
    const { groupId } = await create();
    const files = php.dataFiles().filter((f) => f !== 'lock');
    expect(files.length).toBeGreaterThan(0);
    expect(files.join()).not.toContain(groupId);
    for (const f of files) expect(await (await fetch(`${php.base}/ferien-daten/${f}`)).text()).toBe('');
  });
  it('ist von anderen Webseiten aus erreichbar', async () => {
    const res = await fetch(`${php.base}/ferien.php`);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(await res.json()).toMatchObject({ ok: true });
  });
  it('lehnt kaputte Anfragen sauber ab', async () => {
    for (const req of ['Text', { action: 'get', groupId: '../../etc/passwd' }, { action: 'get', groupId: ['x'] }, { action: 'quatsch' }]) {
      expect(await php.post(req)).toMatchObject({ ok: false, code: expect.stringMatching(/invalid|not_found/) });
    }
  });
  it('bewahrt Umlaute, Emojis und Kommazahlen', async () => {
    const { groupId, memberId, token } = await create();
    const location = { url: 'https://example.com', title: 'Häuschen 🏖️', rating: 4.85, lat: 40.558, amenities: ['sea', 'pool'] };
    const { data } = await php.post({ action: 'saveLocation', groupId, memberId, token, location });
    expect(data.locations[0]).toMatchObject({ ...location, amenities: ['pool', 'sea'] });
  });
});
