import { mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const MAX_BYTES = 2_000_000;

const isInside = (root: string, target: string) => {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** Resolves a path inside the project, following symlinks, and refuses anything that lands outside. */
export async function safeResolve(root: string, path: string): Promise<string> {
  const base = await realpath(root);
  const target = resolve(base, path);
  if (!isInside(base, target)) throw new Error('that path is outside the project');
  let existing = target;
  while (true) {
    try {
      const real = await realpath(existing);
      if (!isInside(base, real)) throw new Error('that path is outside the project');
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const parent = dirname(existing);
      if (parent === existing) break;
      existing = parent;
    }
  }
  return target.split(sep).join(sep);
}

export interface Entry {
  name: string;
  type: 'dir' | 'file';
}

export async function listDir(root: string, path: string): Promise<Entry[]> {
  const entries = await readdir(await safeResolve(root, path), { withFileTypes: true });
  return entries
    .map((e): Entry => ({ name: e.name, type: e.isDirectory() ? 'dir' : 'file' }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

export async function readText(root: string, path: string): Promise<string> {
  const file = await safeResolve(root, path);
  if ((await stat(file)).size > MAX_BYTES)
    throw new Error('the file is too large to open (over 2 MB)');
  const buffer = await readFile(file);
  if (buffer.includes(0)) throw new Error('the file is binary and cannot be shown as text');
  return buffer.toString('utf8');
}

export async function writeText(root: string, path: string, content: string): Promise<void> {
  const file = await safeResolve(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content, 'utf8');
}
