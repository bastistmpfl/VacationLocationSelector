import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasPhp, startPhp } from './php-server';

/** Ruft eine Funktion aus ferien.php direkt auf, ohne Netzwerk. */
function callPhp(fn: string, arg: string) {
  const dir = mkdtempSync(join(tmpdir(), 'ferien-'));
  copyFileSync('server/ferien.php', join(dir, 'ferien.php'));
  const code = `$_SERVER['REQUEST_METHOD'] = 'GET'; ob_start(); require $argv[1]; ob_end_clean();
    echo json_encode($argv[2](stream_get_contents(STDIN)));`;
  try {
    return JSON.parse(execFileSync('php', ['-r', code, join(dir, 'ferien.php'), fn], { input: arg }).toString());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const page = (title: string, rental: object) => `<!doctype html><html><head>
  <meta property="og:title" content="${title}"><meta property="og:description" content="Häuschen &amp; Garten">
  <meta property="og:image" content="https://a0.muscache.com/im/x.jpg?im_w=720&amp;q=70">
  <script type="application/ld+json">${JSON.stringify({ '@type': 'VacationRental', ...rental })}</script>
  <script type="application/ld+json">{"@type":"Product","name":"Falsch"}</script></head><body></body></html>`;

describe.skipIf(!hasPhp)('Airbnb-Vorschau', () => {
  it('liest alle Angaben', () => {
    const html = page('Villa · Lucca · ★4,9 · 4 Schlafzimmer · 7 Betten · 2,5 Badezimmer', {
      name: 'Häuschen & Garten',
      latitude: 43.35,
      longitude: 11.94,
      address: { addressLocality: 'Lucca' },
      aggregateRating: { ratingValue: 4.9 },
      containsPlace: { occupancy: { value: 8 } },
    });
    expect(callPhp('parseListing', html)).toEqual({
      title: 'Häuschen & Garten', place: 'Lucca', image: 'https://a0.muscache.com/im/x.jpg?im_w=720&q=70',
      bedrooms: 4, beds: 7, baths: 2.5, rating: 4.9, guests: 8, lat: 43.35, lng: 11.94,
    });
  });
  it('kommt mit fehlenden Angaben und fremden Seiten zurecht', () => {
    expect(callPhp('parseListing', page('Studio · Rom · Neu · 1 Bett', {}))).toMatchObject({
      title: 'Häuschen & Garten', place: '', bedrooms: null, beds: 1, baths: null, rating: null, lat: null,
    });
    expect(callPhp('parseListing', '<html><body>Bot-Abfrage</body></html>')).toBeNull();
    expect(callPhp('parseListing', '')).toBeNull();
  });
  it('akzeptiert nur echte Airbnb-Inserate', () => {
    expect(callPhp('airbnbRoomId', 'https://www.airbnb.de/rooms/316794?adults=2')).toBe('316794');
    expect(callPhp('airbnbRoomId', 'https://airbnb.co.uk/rooms/plus/12')).toBe('12');
    for (const url of ['https://airbnb.de.evil.com/rooms/1', 'https://evilairbnb.de/rooms/1', 'http://localhost/rooms/1', 'https://www.airbnb.de/rooms/1x', 'x']) {
      expect(callPhp('airbnbRoomId', url)).toBeNull();
    }
  });

  describe('über den Server', () => {
    let php: Awaited<ReturnType<typeof startPhp>>;
    beforeAll(async () => void (php = await startPhp()));
    afterAll(() => php?.stop());
    it('ruft nur für Mitglieder und nur Airbnb ab', async () => {
      const { data } = await php.post({ action: 'create', group: { name: 'T', people: 2 }, memberName: 'Anna' });
      const req = { action: 'preview', groupId: data.groupId, url: 'http://127.0.0.1/geheim' };
      expect(await php.post(req)).toMatchObject({ code: 'not_member' });
      expect(await php.post({ ...req, memberId: data.memberId, token: data.token })).toMatchObject({ code: 'preview' });
    });
  });
});
