import { mkdtempSync } from 'node:fs';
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
  work = mkdtempSync(join(tmpdir(), 'astro-e2e-work-'));
  ({ app, page } = await launchApp(dataDir, { ASTRO_TEST_PICK_FOLDER: join(work, 'shop') }));
});
test.afterAll(async () => {
  await quitApp(app, dataDir);
  await cleanup(dataDir);
  await cleanup(work);
});

const phase = () => page.getByTestId('run-phase');

test('starts with the backend running and nothing open', async () => {
  await expect(page.getByTestId('status-bar')).toContainText('Backend running');
  await page.getByTestId('center-run').click();
  await expect(page.getByTestId('overview-empty')).toBeVisible();
  await expect(page.getByTestId('brief-input')).toBeDisabled();
});

test('has no serious accessibility violations on the empty screen', async () => {
  expect(await seriousViolations(page)).toEqual([]);
});

test('New project creates a project and selects it', async () => {
  await page.getByRole('button', { name: 'Projects' }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByTestId('top-project')).toHaveText('shop');
  await expect(page.getByTestId('project-list')).toContainText('shop');
  await page.getByTestId('center-run').click();
  await expect(page.getByTestId('overview-idle')).toBeVisible();
});

test('a run goes through plan approval, release approval and completes', async () => {
  await page.getByTestId('center-run').click();
  await page.getByTestId('brief-input').fill('A hello page');
  await page.getByTestId('brief-input').press('Enter');
  await expect(phase()).toHaveAttribute('data-phase', 'awaiting_plan_approval');
  await expect(page.getByTestId('plan-task')).toHaveCount(2);
  await expect(page.getByTestId('approve')).toBeVisible();
  await expect(page.getByTestId('reject')).toBeDisabled();
  await page.getByTestId('approve').click();
  await expect(phase()).toHaveAttribute('data-phase', 'awaiting_release_approval');
  await page.getByTestId('approve').click();
  await expect(phase()).toHaveAttribute('data-phase', 'completed');
  await expect(page.getByTestId('agent-report')).toHaveCount(4);
  await expect(page.getByTestId('agent-deployer')).toHaveAttribute('data-state', 'Done');
});

test('work reports tell what each agent did', async () => {
  await page.getByTestId('center-run').click();
  await expect(page.getByTestId('agent-report')).toHaveCount(4);
  await expect(page.locator('[data-testid="agent-report"][data-agent="tester"]')).toContainText(
    '4 tests passed',
  );
  await expect(page.getByText('Team conversation')).toHaveCount(0);
  // Finished agents show a tick, not the word "Done".
  await expect(page.getByTestId('agent-planner').getByRole('img', { name: 'Done' })).toBeVisible();
  await expect(page.getByTestId('agent-planner')).not.toContainText('Done');
});

test('has no serious accessibility violations with a finished run on screen', async () => {
  expect(await seriousViolations(page)).toEqual([]);
});

test('the permission chip switches between Request Review and Auto', async () => {
  const chip = page.getByTestId('permission-mode');
  await expect(chip).toContainText('Request Review');
  await chip.click();
  await page.getByTestId('mode-auto').press('Enter');
  await expect(chip).toContainText('Auto');
});
