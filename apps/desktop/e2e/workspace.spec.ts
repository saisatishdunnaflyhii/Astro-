import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { cleanup, launchApp, newDataDir, quitApp, seriousViolations } from './helpers';

test.describe.configure({ mode: 'serial' });

let dataDir: string;
let work: string;
let root: string;
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  dataDir = newDataDir();
  work = mkdtempSync(join(tmpdir(), 'astro-e2e-ws-'));
  root = join(work, 'app');
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'main.ts'), 'export const answer = 42;\n');
  writeFileSync(join(root, 'config.json'), '{"ok": true}\n');
  ({ app, page } = await launchApp(dataDir, { ASTRO_TEST_PICK_FOLDER: root }));
  await page.getByRole('button', { name: 'Projects' }).click();
  await page.getByRole('button', { name: 'Open folder' }).click();
  await page.getByRole('button', { name: 'Explorer', exact: true }).click();
});
test.afterAll(async () => {
  await quitApp(app, dataDir);
  await cleanup(dataDir);
  await cleanup(work);
});

const file = (name: string) => page.getByTestId('tree-file').filter({ hasText: name });
const tab = (name: string) => page.getByTestId('editor-tab').filter({ hasText: name });

test('the explorer lists folders first and expands them on demand', async () => {
  await expect(page.getByTestId('tree-folder').first()).toBeVisible();
  const names = await page.getByTestId('explorer').locator('li > button').allInnerTexts();
  expect(names.slice(0, 2)).toEqual(['src', 'config.json']);
  await page.getByTestId('tree-folder').filter({ hasText: 'src' }).click();
  await expect(file('main.ts')).toBeVisible();
});

test('opening a file shows it in Monaco, and editing marks it dirty until Ctrl+S saves it to disk', async () => {
  await file('main.ts').click();
  await expect(tab('main.ts')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('answer');
  await page.locator('.monaco-editor .view-lines').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('export const more = 1;\n');
  await expect(page.getByTestId('dirty-dot')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('dirty-dot')).toHaveCount(0);
  expect(readFileSync(join(root, 'src', 'main.ts'), 'utf8')).toContain('export const more = 1;');
});

test('Problems lists a marker for invalid JSON', async () => {
  await file('config.json').click();
  await page.locator('.monaco-editor .view-lines').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('{{{');
  await page.getByRole('tab', { name: /Problems/ }).click();
  await expect(page.getByTestId('problem').first()).toBeVisible({ timeout: 15_000 });
});

test('the terminal runs commands in the project folder', async () => {
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.getByTestId('terminal').click();
  await page.keyboard.type('echo astro-term-ok; (Get-Location).Path');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('terminal')).toContainText('astro-term-ok', { timeout: 15_000 });
  await expect(page.getByTestId('terminal')).toContainText('app', { timeout: 15_000 });
});

test('closing a tab removes it, and the panel controls work', async () => {
  await page.getByRole('button', { name: 'Close src/main.ts' }).click();
  await expect(tab('main.ts')).toHaveCount(0);
  await page.getByTestId('panel-maximize').click();
  await expect(page.getByTestId('bottom-panel')).toHaveClass(/h-\[60vh\]/);
  await page.getByTestId('panel-maximize').click();
  await expect(page.getByTestId('terminal-new')).toBeEnabled();
});

test('has no serious accessibility violations with an open editor', async () => {
  expect(await seriousViolations(page)).toEqual([]);
});

test('the Tests tab runs the project test script and shows the result', async () => {
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      scripts: { test: "node -e \"console.log('# pass 3');console.log('# fail 0')\"" },
    }),
  );
  await page.getByRole('tab', { name: 'Tests' }).click();
  await page.getByTestId('tests-run').click();
  await expect(page.getByTestId('tests-summary')).toContainText('3 passed');
  await expect(page.getByTestId('tests-summary')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('tests-output')).toContainText('# pass 3');
  expect(await seriousViolations(page)).toEqual([]);
});

test('the Release tab bumps the version and rolls it back', async () => {
  await page.getByRole('tab', { name: 'Release' }).click();
  await page.getByTestId('release-bump').selectOption('minor');
  await page.getByTestId('release-notes').fill('Added a thing');
  await page.getByTestId('release-prepare').click();
  await expect(page.getByTestId('release-message')).toContainText('no version');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', version: '1.0.0' }));
  await page.getByTestId('release-prepare').click();
  await expect(page.getByTestId('release-message')).toContainText('1.0.0 → 1.1.0');
  expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toContain('- Added a thing');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByTestId('release-rollback').click();
  await expect(page.getByTestId('release-message')).toContainText('Rolled back');
  expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('1.0.0');
});

test('the API tab sends a request and shows the response', async () => {
  const target = createServer((_req, res) => res.end('pong')).listen(0, '127.0.0.1');
  await new Promise((r) => target.once('listening', r));
  try {
    const port = (target.address() as { port: number }).port;
    await page.getByRole('tab', { name: 'API' }).click();
    await page.getByTestId('api-url').fill('file:///etc/passwd');
    await page.getByTestId('api-send').click();
    await expect(page.getByTestId('api-error')).toContainText('http');
    await page.getByTestId('api-url').fill(`http://127.0.0.1:${port}/`);
    await page.getByTestId('api-send').click();
    await expect(page.getByTestId('api-status')).toContainText('200');
    await expect(page.getByTestId('api-response')).toHaveText('pong');
    await page.mouse.move(0, 0);
    await expect(page.getByTestId('api-send')).toHaveText('Send');
    await page.waitForTimeout(400);
    expect(await seriousViolations(page)).toEqual([]);
  } finally {
    target.close();
  }
});

test('the Preview tab shows a local app and refuses outside addresses', async () => {
  const target = createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><title>t</title><h1>hello from the app</h1>');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => target.once('listening', r));
  try {
    const port = (target.address() as { port: number }).port;
    await page.getByRole('tab', { name: 'Preview' }).click();
    await page.getByTestId('preview-url').fill('https://example.com');
    await page.getByTestId('preview-open').click();
    await expect(page.getByTestId('preview-error')).toBeVisible();
    await page.getByTestId('preview-url').fill(String(port));
    await page.getByTestId('preview-open').click();
    await expect(page.frameLocator('[data-testid=preview-frame]').getByRole('heading')).toHaveText(
      'hello from the app',
    );
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    expect(await seriousViolations(page)).toEqual([]);
  } finally {
    target.close();
  }
});

test('the Database tab opens a SQLite file read-only and shows rows', async () => {
  const db = new DatabaseSync(join(root, 'app.db'));
  db.exec(
    "create table people(id integer primary key, name text); insert into people(name) values ('ann'),('bo');",
  );
  db.close();
  await page.getByRole('tab', { name: 'Database' }).click();
  await page.getByTestId('db-path').fill('app.db');
  await page.getByTestId('db-open').click();
  await page.getByTestId('db-table').filter({ hasText: 'people (2)' }).click();
  await expect(page.getByTestId('db-result')).toContainText('ann');
  await page.getByTestId('db-sql').fill('delete from people');
  await page.getByTestId('db-run').click();
  await expect(page.getByTestId('db-error')).toContainText('Only a single SELECT');
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
});

test('the audit button explains a project that cannot be audited', async () => {
  await page.getByRole('tab', { name: 'Release' }).click();
  await page.getByTestId('audit-run').click();
  await expect(page.getByTestId('release-message')).toContainText(/audit/i);
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
});

test('the MCP tab adds and removes a server in .mcp.json', async () => {
  await page.getByRole('tab', { name: 'MCP' }).click();
  await page.getByTestId('mcp-name').fill('files');
  await page.getByTestId('mcp-target').fill('http://plain.example.com');
  await page.getByTestId('mcp-add').click();
  await expect(page.getByTestId('mcp-server')).toHaveCount(0);
  await page.getByTestId('mcp-target').fill('npx -y some-mcp');
  await page.getByTestId('mcp-add').click();
  await expect(page.getByTestId('mcp-server')).toContainText('npx -y some-mcp');
  expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers.files.command).toBe(
    'npx',
  );
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Remove files' }).click();
  await expect(page.getByTestId('mcp-server')).toHaveCount(0);
});
