import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

export const newDataDir = () => mkdtempSync(join(tmpdir(), 'astro-e2e-data-'));

export async function launchApp(dataDir: string, env: Record<string, string> = {}) {
  const { ELECTRON_RUN_AS_NODE: _drop, ...clean } = process.env;
  const app = await electron.launch({
    args: ['.'],
    cwd: join(import.meta.dirname, '..'),
    env: { ...clean, ASTRO_DATA_DIR: dataDir, ASTRO_AGENT_MODE: 'stub', ...env } as Record<
      string,
      string
    >,
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

/** Closes the app (bounded wait), then stops the detached backend by its recorded pid. */
export async function quitApp(app: ElectronApplication, dataDir: string) {
  const delay = new Promise((r) => setTimeout(r, 8_000));
  await Promise.race([app.close().catch(() => undefined), delay]);
  try {
    const { pid } = JSON.parse(readFileSync(join(dataDir, 'backend.json'), 'utf8')) as {
      pid: number;
    };
    process.kill(pid);
  } catch {
    /* the backend was not running */
  }
}

export async function cleanup(dir: string) {
  await new Promise((r) => setTimeout(r, 300));
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
}

export type { Page };

/** axe-core runs inside the page; @axe-core/playwright cannot open a second page in Electron. */
export async function seriousViolations(page: Page): Promise<string[]> {
  // Evaluated over the debugging protocol, so the page's strict CSP stays untouched.
  await page.evaluate(
    readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'),
  );
  const found = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: {
          run(): Promise<{
            violations: Array<{ id: string; impact: string; nodes: Array<{ target: unknown[] }> }>;
          }>;
        };
      }
    ).axe;
    return (await axe.run()).violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${String(v.nodes[0]?.target[0])}`);
  });
  return found;
}
