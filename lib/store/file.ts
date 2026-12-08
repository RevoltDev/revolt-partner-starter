import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { KeyedMutex } from './memory';
import type { OrderRecord, OrderStore } from './types';

/**
 * JSON file store: every order in one file, rewritten atomically (temp file + rename) on each change.
 *
 * Good for: local development and ONE long-running Node process with a persistent disk (a VPS, Docker
 * with a mounted volume). Not good for:
 *   - Vercel / Netlify / any serverless host: the disk is read-only or ephemeral and each instance has its
 *     own copy, so the success page may never see what the webhook stored.
 *   - Several app instances behind a load balancer (the lock below is per process).
 *   - Large volume (the whole file is read and written on every change).
 * The file contains customer key codes: keep it out of git (.gitignore has .data/) and back it up.
 */
export class FileOrderStore implements OrderStore {
  private mutex = new KeyedMutex();

  constructor(private readonly filePath: string) {}

  private async readAll(): Promise<Record<string, OrderRecord>> {
    try {
      return JSON.parse(await readFile(this.filePath, 'utf8')) as Record<string, OrderRecord>;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw error;
    }
  }

  private async writeAll(records: Record<string, OrderRecord>) {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(records, null, 2), { mode: 0o600 });
    await rename(tmp, this.filePath);
  }

  async get(sessionId: string) {
    return (await this.readAll())[sessionId] ?? null;
  }

  update(sessionId: string, fn: (current: OrderRecord | null) => OrderRecord | null) {
    // One global lock: the whole file is rewritten, so updates to different ids must not interleave either.
    return this.mutex.run('file', async () => {
      const all = await this.readAll();
      const next = fn(all[sessionId] ?? null);
      if (next) {
        all[sessionId] = next;
        await this.writeAll(all);
      }
      return all[sessionId] ?? null;
    });
  }
}
