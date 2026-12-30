import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const hasPhp = spawnSync('php', ['-v']).status === 0;

/** Startet server/ferien.php in einem eigenen temporären Ordner. */
export async function startPhp() {
  const dir = mkdtempSync(join(tmpdir(), 'ferien-'));
  copyFileSync('server/ferien.php', join(dir, 'ferien.php'));
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  // Ohne exec-Umweg gestartet; detached, damit auch die Worker-Prozesse beendet werden.
  const child = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', dir], {
    env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' },
    stdio: 'ignore',
    detached: true,
  });
  for (let i = 0; ; i++) {
    try {
      await fetch(`${base}/ferien.php`);
      break;
    } catch (err) {
      if (i > 50) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return {
    base,
    dataFiles: () => readdirSync(join(dir, 'ferien-daten')),
    post: async (req: unknown) =>
      (await fetch(`${base}/ferien.php`, { method: 'POST', body: JSON.stringify(req) })).json() as Promise<any>,
    stop() {
      process.kill(-child.pid!);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
