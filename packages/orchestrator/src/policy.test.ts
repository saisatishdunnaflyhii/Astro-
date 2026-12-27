import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PermissionPolicy, classify } from './policy';

const root = process.platform === 'win32' ? 'C:\\proj' : '/proj';
const policy = new PermissionPolicy({ projectRoot: root });
const shell = (command: string) => ({
  agent: 'developer' as const,
  tool: 'Bash',
  input: { command },
});

describe('classify', () => {
  it.each([
    ['npm install left-pad', 'dependency'],
    ['pip install requests', 'dependency'],
    ['rm -rf dist', 'destructive'],
    ['Remove-Item -Recurse x', 'destructive'],
    ['git reset --hard', 'destructive'],
    ['curl https://example.com', 'network'],
    ['vercel deploy --prod', 'deploy'],
    ['npm publish', 'deploy'],
    ['node --version', 'shell'],
  ])('%s is %s', (command, kind) => expect(classify(shell(command))).toBe(kind));
});

describe('PermissionPolicy', () => {
  it('allows reads and writes inside the project', () => {
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Read', input: { file_path: 'src/a.ts' } })
        .decision,
    ).toBe('allow');
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Write', input: { file_path: 'src/a.ts' } })
        .decision,
    ).toBe('allow');
  });
  it('denies writes outside the project, in .git and in .astro', () => {
    for (const file_path of ['../x.ts', '.git/config', '.astro/state.json'])
      expect(
        policy.evaluate({ agent: 'developer', tool: 'Write', input: { file_path } }).decision,
      ).toBe('deny');
  });
  it('keeps the planner to documentation folders and root markdown files', () => {
    const planner = (file_path: string) =>
      policy.evaluate({ agent: 'planner', tool: 'Write', input: { file_path } }).decision;
    expect(planner('planning/plan.md')).toBe('allow');
    expect(planner('docs/spec.md')).toBe('allow');
    expect(planner('README.md')).toBe('allow');
    expect(planner('src/app.ts')).toBe('deny');
  });
  it('asks for reads outside the project and for env files', () => {
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Read', input: { file_path: '../x' } }).decision,
    ).toBe('ask');
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Read', input: { file_path: '.env' } }).decision,
    ).toBe('ask');
  });
  it('asks for shell and unknown tools', () => {
    expect(policy.evaluate(shell('node -v')).decision).toBe('ask');
    expect(policy.evaluate({ agent: 'tester', tool: 'Mystery', input: {} }).decision).toBe('ask');
  });
});

describe('PermissionPolicy hardening', () => {
  const write = (file_path: string) =>
    policy.evaluate({ agent: 'developer', tool: 'Write', input: { file_path } });
  const read = (tool: string, input: Record<string, unknown>) =>
    policy.evaluate({ agent: 'developer', tool, input });

  it('treats .git, .astro and .env case-insensitively, as Windows does', () => {
    expect(write('.GIT/config').decision).toBe('deny');
    expect(write('.Astro/last-release.json').decision).toBe('deny');
    expect(write('.ENV').decision).toBe('ask');
    expect(read('Read', { file_path: '.Env.local' }).decision).toBe('ask');
  });

  it('ignores trailing dots, spaces and stream suffixes that Windows drops', () => {
    expect(write('.git./config').decision).toBe('deny');
    expect(write('.git /config').decision).toBe('deny');
    expect(write('.git::$INDEX_ALLOCATION/x').decision).toBe('deny');
    expect(write('.env.').decision).toBe('ask');
  });

  it('asks when a search names files outside the project or env files', () => {
    expect(read('Glob', { pattern: '../../**/*.pem' }).decision).toBe('ask');
    expect(read('Glob', { pattern: 'C:\\Users\\*\\.ssh\\*' }).decision).toBe('ask');
    expect(read('Grep', { pattern: 'key', glob: '**/.env*' }).decision).toBe('ask');
    expect(read('Grep', { pattern: 'key', glob: '..\\other\\*' }).decision).toBe('ask');
    expect(read('Glob', { pattern: 'src/**/*.ts' }).decision).toBe('allow');
    expect(read('Grep', { pattern: 'TODO', glob: '*.ts', path: 'src' }).decision).toBe('allow');
  });
});

describe('PermissionPolicy search selectors that hide their target', () => {
  const search = (tool: string, input: Record<string, unknown>) =>
    policy.evaluate({ agent: 'developer', tool, input }).decision;

  it('asks for braces, classes and dot-prefixed wildcards, which can expand to env files or ..', () => {
    expect(search('Glob', { pattern: '{..,src}/**' })).toBe('ask');
    expect(search('Glob', { pattern: '.e[n]v*' })).toBe('ask');
    expect(search('Grep', { pattern: 'x', glob: '.{env,git}*' })).toBe('ask');
    expect(search('Glob', { pattern: '.*' })).toBe('ask');
    expect(search('Glob', { pattern: 'src/**/*.{ts,tsx}' })).toBe('allow');
  });
});

describe.runIf(process.platform === 'win32')('PermissionPolicy and Windows short names', () => {
  it('refuses 8.3 short names that could stand for .git or .env', () => {
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Write', input: { file_path: 'GIT~1/config' } })
        .decision,
    ).toBe('deny');
    expect(
      policy.evaluate({ agent: 'developer', tool: 'Read', input: { file_path: 'ENV~1' } }).decision,
    ).toBe('ask');
  });
});

describe('PermissionPolicy and links', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'astro-policy-'));
    mkdirSync(join(dir, 'project'));
    mkdirSync(join(dir, 'outside'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('does not let a dangling link lead outside the project either', () => {
    const target = join(dir, 'outside', 'not-created-yet');
    try {
      symlinkSync(target, join(dir, 'project', 'dangling'), 'junction');
    } catch {
      return;
    }
    const p = new PermissionPolicy({ projectRoot: join(dir, 'project') });
    const decision = p.evaluate({
      agent: 'developer',
      tool: 'Write',
      input: { file_path: 'dangling/x.txt' },
    });
    expect(decision.decision).toBe('deny');
  });

  it('does not let a link inside the project lead outside it', () => {
    symlinkSync(join(dir, 'outside'), join(dir, 'project', 'link'), 'junction');
    const p = new PermissionPolicy({ projectRoot: join(dir, 'project') });
    const at = (file_path: string, tool = 'Write') =>
      p.evaluate({ agent: 'developer', tool, input: { file_path } });
    expect(at('link/secret.txt').decision).toBe('deny');
    expect(at('link/new/secret.txt').decision).toBe('deny');
    expect(at('link/secret.txt', 'Read').decision).toBe('ask');
    expect(at('plain/file.txt').decision).toBe('allow');
  });
});
