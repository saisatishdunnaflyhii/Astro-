import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface BackendInfo {
  port: number;
  token: string;
  pid: number;
}

const probe = async (info: BackendInfo): Promise<boolean> => {
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/v1/health`, {
      headers: { authorization: `Bearer ${info.token}` },
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
};

/** The update feed baked in at build time by the deploy workflow; ASTRO_UPDATE_URL overrides it. */
const BUILT_IN_FEED: string | undefined = import.meta.env.MAIN_VITE_UPDATE_URL;

/** Reuses a running backend recorded in backend.json, or starts a detached one that outlives the window. */
export async function ensureBackend(dataDir: string, script: string): Promise<BackendInfo> {
  const file = join(dataDir, 'backend.json');
  const known = await readFile(file, 'utf8')
    .then((text) => JSON.parse(text) as BackendInfo)
    .catch(() => null);
  if (known && (await probe(known))) return known;

  const env = {
    ASTRO_BACKEND_IDLE_MS: String(30 * 60_000),
    ...(BUILT_IN_FEED ? { ASTRO_UPDATE_URL: BUILT_IN_FEED } : {}),
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    ASTRO_DATA_DIR: dataDir,
  };
  const child = spawn(process.execPath, [script], {
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const info = await new Promise<BackendInfo>((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('the backend did not start in 15 s')), 15_000);
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`the backend exited with code ${code}`)));
    child.stdout!.on('data', (chunk: Buffer) => {
      out += chunk.toString();
      const line = out.split('\n')[0];
      if (!out.includes('\n') || !line) return;
      clearTimeout(timer);
      resolve(JSON.parse(line) as BackendInfo);
    });
  });
  child.stdout!.destroy();
  child.removeAllListeners('exit');
  child.unref();
  await writeFile(file, JSON.stringify(info));
  return info;
}
