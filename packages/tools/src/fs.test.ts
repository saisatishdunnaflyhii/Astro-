import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listDir, readText, safeResolve, writeText } from './fs';

let root: string;
let outside: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'astro-fs-'));
  outside = mkdtempSync(join(tmpdir(), 'astro-fs-out-'));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'a.ts'), 'export const a = 1;\n');
  writeFileSync(join(root, 'b.md'), '# b\n');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe('safeResolve', () => {
  it('resolves inside the root and refuses everything that leaves it', async () => {
    expect(await safeResolve(root, 'src/a.ts')).toBe(
      join(realpathSync.native(root), 'src', 'a.ts'),
    );
    await expect(safeResolve(root, '../x')).rejects.toThrow(/outside/);
    await expect(safeResolve(root, join(outside, 'x'))).rejects.toThrow(/outside/);
  });
  it('refuses a symlink that points outside the project', async () => {
    try {
      symlinkSync(outside, join(root, 'link'), 'junction');
    } catch {
      return;
    }
    await expect(safeResolve(root, 'link/secret.txt')).rejects.toThrow(/outside/);
  });
});

describe('listDir', () => {
  it('lists folders before files, each sorted by name', async () => {
    expect(await listDir(root, '')).toEqual([
      { name: 'src', type: 'dir' },
      { name: 'b.md', type: 'file' },
    ]);
    expect(await listDir(root, 'src')).toEqual([{ name: 'a.ts', type: 'file' }]);
  });
});

describe('readText and writeText', () => {
  it('round-trips a text file and creates missing folders', async () => {
    await writeText(root, 'new/deep/c.txt', 'hello');
    expect(await readText(root, 'new/deep/c.txt')).toBe('hello');
  });
  it('refuses binary and oversized files with a clear message', async () => {
    writeFileSync(join(root, 'img.bin'), Buffer.from([0, 1, 2, 0, 255]));
    await expect(readText(root, 'img.bin')).rejects.toThrow(/binary/);
    writeFileSync(join(root, 'big.txt'), 'x'.repeat(2_100_000));
    await expect(readText(root, 'big.txt')).rejects.toThrow(/too large/);
  });
});
