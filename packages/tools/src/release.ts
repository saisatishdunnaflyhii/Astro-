import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Bump = 'patch' | 'minor' | 'major';
export interface ReleaseResult {
  from: string;
  to: string;
  changelog: string;
}

const BACKUP_DIR = '.astro';
const BACKUP = 'last-release.json';

export function bumpVersion(version: string, kind: Bump): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`Cannot read the version "${version}"; expected major.minor.patch`);
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (kind === 'major') return `${major + 1}.0.0`;
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** Bumps package.json and writes the changelog entry. Remembers the old files so the user can roll back. */
export async function prepareRelease(
  root: string,
  kind: Bump,
  notes: string[],
  date = new Date(),
): Promise<ReleaseResult> {
  const pkgPath = join(root, 'package.json');
  const logPath = join(root, 'CHANGELOG.md');
  const pkgText = existsSync(pkgPath) ? await readFile(pkgPath, 'utf8') : '{}';
  const pkg = JSON.parse(pkgText) as { version?: string };
  if (!pkg.version) throw new Error('package.json has no version to bump');
  const from = pkg.version;
  const to = bumpVersion(from, kind);
  const oldLog = existsSync(logPath) ? await readFile(logPath, 'utf8') : null;

  await mkdir(join(root, BACKUP_DIR), { recursive: true });
  await writeFile(
    join(root, BACKUP_DIR, BACKUP),
    JSON.stringify({ package: pkgText, changelog: oldLog }),
  );

  pkg.version = to;
  await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  const entry = `## ${to} - ${date.toISOString().slice(0, 10)}\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`;
  const changelog = oldLog ? `${entry}\n${oldLog.replace(/^# Changelog\n+/, '')}` : entry;
  await writeFile(logPath, changelog);
  return { from, to, changelog: entry };
}

export async function rollbackRelease(root: string): Promise<void> {
  const file = join(root, BACKUP_DIR, BACKUP);
  if (!existsSync(file)) throw new Error('There is nothing to roll back');
  const saved = JSON.parse(await readFile(file, 'utf8')) as {
    package: string;
    changelog: string | null;
  };
  await writeFile(join(root, 'package.json'), saved.package);
  if (saved.changelog === null) await rm(join(root, 'CHANGELOG.md'), { force: true });
  else await writeFile(join(root, 'CHANGELOG.md'), saved.changelog);
  await rm(file);
}
