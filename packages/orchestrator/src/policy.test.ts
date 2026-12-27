import { describe, expect, it } from 'vitest';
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
