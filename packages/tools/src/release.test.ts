import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bumpVersion, prepareRelease, rollbackRelease } from './release';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'astro-rel-'));
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ name: 'x', version: '1.2.3' }, null, 2),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

describe('bumpVersion', () => {
  it.each([
    ['patch', '1.2.4'],
    ['minor', '1.3.0'],
    ['major', '2.0.0'],
  ] as const)('%s', (kind, expected) => expect(bumpVersion('1.2.3', kind)).toBe(expected));
  it('refuses a version it cannot read', () => {
    expect(() => bumpVersion('abc', 'patch')).toThrow(/version/);
  });
});

describe('prepareRelease', () => {
  it('bumps package.json and prepends a changelog entry', async () => {
    const r = await prepareRelease(
      root,
      'minor',
      ['Added login', 'Fixed crash'],
      new Date('2026-01-02'),
    );
    expect(r).toMatchObject({ from: '1.2.3', to: '1.3.0' });
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('1.3.0');
    const log = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    expect(log).toContain('## 1.3.0 - 2026-01-02');
    expect(log).toContain('- Added login');
  });
  it('keeps older changelog entries below the new one', async () => {
    await prepareRelease(root, 'patch', ['a'], new Date('2026-01-01'));
    await prepareRelease(root, 'patch', ['b'], new Date('2026-01-02'));
    const log = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    expect(log.indexOf('1.2.5')).toBeLessThan(log.indexOf('1.2.4'));
  });
  it('fails clearly without a package.json version', async () => {
    writeFileSync(join(root, 'package.json'), '{}');
    await expect(prepareRelease(root, 'patch', [])).rejects.toThrow(/version/);
  });
});

describe('rollbackRelease', () => {
  it('restores the previous version and changelog', async () => {
    await prepareRelease(root, 'major', ['big'], new Date('2026-01-02'));
    await rollbackRelease(root);
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('1.2.3');
    expect(() => readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toThrow();
  });
  it('says so when there is nothing to roll back', async () => {
    await expect(rollbackRelease(root)).rejects.toThrow(/nothing to roll back/i);
  });
});
