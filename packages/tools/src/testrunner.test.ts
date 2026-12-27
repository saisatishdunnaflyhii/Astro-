import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTestCommand, parseSummary, runTests } from './testrunner';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'astro-tr-'));
});
afterEach(async () => {
  await new Promise((r) => setTimeout(r, 500));
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
});
const pkg = (scripts: object) =>
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', scripts }));

describe('parseSummary', () => {
  it('reads vitest output', () => {
    expect(parseSummary(' Tests  1 failed | 4 passed (5)')).toEqual({ passed: 4, failed: 1 });
  });
  it('reads jest output', () => {
    expect(parseSummary('Tests:       2 failed, 7 passed, 9 total')).toEqual({
      passed: 7,
      failed: 2,
    });
  });
  it('reads node:test output', () => {
    expect(parseSummary('# pass 3\n# fail 0')).toEqual({ passed: 3, failed: 0 });
  });
  it('returns null when it cannot tell', () => {
    expect(parseSummary('hello')).toBeNull();
  });
});

describe('detectTestCommand', () => {
  it('uses the npm test script', () => {
    pkg({ test: 'node t.js' });
    expect(detectTestCommand(root)).toBe('npm test');
  });
  it('is null without a test script or package.json', () => {
    expect(detectTestCommand(root)).toBeNull();
    pkg({ build: 'x' });
    expect(detectTestCommand(root)).toBeNull();
  });
});

describe('runTests', () => {
  it('reports a passing run', async () => {
    pkg({ test: "node -e \"console.log('# pass 2');console.log('# fail 0')\"" });
    const r = await runTests(root);
    expect(r).toMatchObject({ ok: true, exitCode: 0, passed: 2, failed: 0 });
    expect(r.output).toContain('# pass 2');
  });
  it('reports a failing run', async () => {
    pkg({ test: "node -e \"console.log('# pass 1');console.log('# fail 1');process.exit(1)\"" });
    expect(await runTests(root)).toMatchObject({ ok: false, exitCode: 1, failed: 1 });
  });
  it('says so when the project has no tests', async () => {
    await expect(runTests(root)).rejects.toThrow(/no test script/i);
  });
  it('can be cancelled once the tests are running', async () => {
    const marker = join(root, 'started');
    pkg({
      test: `node -e "require('fs').writeFileSync('started','1');setTimeout(()=>{},60000)"`,
    });
    const c = new AbortController();
    const p = runTests(root, c.signal);
    for (let i = 0; i < 100 && !existsSync(marker); i++)
      await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(marker)).toBe(true);
    c.abort();
    expect((await p).ok).toBe(false);
  });
});
