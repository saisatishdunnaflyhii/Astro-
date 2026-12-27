import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { cleanup, launchApp, newDataDir, quitApp, seriousViolations } from './helpers';

test.describe.configure({ mode: 'serial' });

let dataDir: string;
let work: string;
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  dataDir = newDataDir();
  work = mkdtempSync(join(tmpdir(), 'astro-e2e-menu-'));
  const root = join(work, 'app');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'a.txt'), 'hello\n');
  ({ app, page } = await launchApp(dataDir, { ASTRO_TEST_PICK_FOLDER: root }));
});
test.afterAll(async () => {
  await quitApp(app, dataDir);
  await cleanup(dataDir);
  await cleanup(work);
});

// Watermelon's dialog keeps role=alertdialog on an unstyled zero-height wrapper; the card is inside.
const about = () => page.locator('[data-slot="alert-dialog-content"]');

const choose = async (menu: string, item: string | RegExp) => {
  await page.getByTestId(`menu-${menu}`).click();
  await page.getByRole('menuitem', { name: item }).click();
};

test('File > Open folder adds a project and shows its files', async () => {
  await choose('file', /Open folder/);
  await expect(page.getByTestId('top-project')).not.toHaveText('No project open');
  await page.getByRole('button', { name: 'Explorer', exact: true }).click();
  await expect(page.getByTestId('tree-file').filter({ hasText: 'a.txt' })).toBeVisible();
});

test('View menu hides and shows the terminal panel and chat', async () => {
  await choose('view', /Hide terminal panel/);
  await expect(page.getByTestId('bottom-panel')).toBeHidden();
  await choose('view', /Show terminal panel/);
  await expect(page.getByTestId('bottom-panel')).toBeVisible();
  await choose('view', /Hide chat/);
  await expect(page.getByTestId('right-panel')).toBeHidden();
  await choose('view', /Show chat/);
  await expect(page.getByTestId('right-panel')).toBeVisible();
});

test('the panel close button hides the panel', async () => {
  await page.getByTestId('panel-close').click();
  await expect(page.getByTestId('bottom-panel')).toBeHidden();
  await page.getByTestId('settings').click();
  await page.getByRole('menuitem', { name: 'Open terminal' }).click();
  await expect(page.getByTestId('bottom-panel')).toBeVisible();
});

test('Edit and File menus act on the open file', async () => {
  await page.getByTestId('tree-file').filter({ hasText: 'a.txt' }).click();
  await expect(page.getByTestId('editor-tab')).toHaveCount(1);
  await choose('file', /Close tab/);
  await expect(page.getByTestId('editor-tab')).toHaveCount(0);
  await page.getByTestId('menu-edit').click();
  await expect(page.getByRole('menuitem', { name: /Undo/ })).toBeDisabled();
  await page.keyboard.press('Escape');
});

test('Agents menu is disabled without a run and Help opens About', async () => {
  await page.getByTestId('menu-agents').click();
  await expect(page.getByRole('menuitem', { name: 'Pause run' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await choose('help', 'About Astro');
  await expect(about()).toBeVisible();
  await expect(about()).toHaveCSS('opacity', '1');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(about()).toBeHidden();
});

test('Settings menu opens About', async () => {
  await page.getByTestId('settings').click();
  await page.getByRole('menuitem', { name: 'About Astro' }).click();
  await expect(about()).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
});

test('Help > Check for updates says plainly when no feed is configured', async () => {
  await choose('help', /Check for updates/);
  await expect(page.getByTestId('update-result')).toContainText('No update feed is configured');
  await page.getByRole('button', { name: 'Close' }).click();
});

test('the status bar shows the backend memory use', async () => {
  await expect(page.getByTestId('backend-memory')).toContainText(/Backend memory \d+ MB/);
});
