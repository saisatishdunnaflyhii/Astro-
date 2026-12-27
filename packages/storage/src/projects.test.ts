import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ProjectRegistry } from './projects';

let dir: string;
let registry: ProjectRegistry;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'astro-proj-'));
  registry = new ProjectRegistry(join(dir, 'data'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('creates a project with the blueprint folder layout and a project.json', async () => {
  const root = join(dir, 'shop');
  const project = await registry.create(root, 'Shop');
  expect(project.name).toBe('Shop');
  for (const folder of [
    'requirements',
    'planning',
    'architecture',
    'tasks',
    'source',
    'tests',
    'reports',
    'history',
  ])
    expect(existsSync(join(root, folder))).toBe(true);
  expect(JSON.parse(readFileSync(join(root, 'project.json'), 'utf8')).name).toBe('Shop');
});

it('imports an existing folder without writing anything into it', async () => {
  const project = await registry.import(dir);
  expect(project.imported).toBe(true);
  expect(existsSync(join(dir, 'project.json'))).toBe(false);
});

it('lists projects across instances and ignores a duplicate root', async () => {
  await registry.import(dir);
  await registry.import(dir);
  const again = new ProjectRegistry(join(dir, 'data'));
  expect((await again.list()).map((p) => p.root)).toEqual([dir]);
});

it('refuses to create over a folder that already has files', async () => {
  await registry.import(dir);
  await expect(registry.create(dir, 'x')).rejects.toThrow(/not empty/);
});

it('rejects a relative path and a missing folder', async () => {
  await expect(registry.import('relative')).rejects.toThrow(/absolute/);
  await expect(registry.import(join(dir, 'missing'))).rejects.toThrow(/does not exist/);
});
