import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { cleanup, launchApp, newDataDir, quitApp, seriousViolations } from './helpers';

test.describe.configure({ mode: 'serial' });

let dataDir: string;
let work: string;
let project: string;
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  dataDir = newDataDir();
  work = mkdtempSync(join(tmpdir(), 'astro-e2e-dash-'));
  project = join(work, 'dash');
  ({ app, page } = await launchApp(dataDir, { ASTRO_TEST_PICK_FOLDER: project }));
  await page.getByRole('button', { name: 'Projects' }).click();
  await page.getByRole('button', { name: 'New project' }).click();
});
test.afterAll(async () => {
  await quitApp(app, dataDir);
  await cleanup(dataDir);
  await cleanup(work);
});

const dashboard = () => page.getByTestId('dashboard');
const openDashboard = () => page.getByTestId('center-dashboard').click();

test('the dashboard starts empty and says so', async () => {
  await openDashboard();
  await expect(dashboard()).toBeVisible();
  await expect(dashboard().getByText('No runs yet.')).toBeVisible();
  await expect(dashboard().getByText(/No jobs yet/)).toBeVisible();
  await expect(dashboard().getByText('Nothing is waiting for an answer.')).toBeVisible();
  await expect(page.getByTestId('stat-Projects')).toHaveText('1');
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
});

test('a run that needs approval shows up, and can be stopped from the dashboard', async () => {
  await page.getByTestId('center-run').click();
  await page.getByTestId('brief-input').fill('A small site');
  await page.getByTestId('brief-input').press('Enter');
  await expect(page.getByTestId('run-phase')).toHaveAttribute(
    'data-phase',
    'awaiting_plan_approval',
  );
  await openDashboard();
  await expect(page.getByTestId('dashboard-waiting')).toContainText('Plan approval');
  const row = page.getByTestId('dashboard-runs').getByRole('row', { name: /A small site/ });
  await expect(row).toContainText('Waiting for plan approval');
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole('button', { name: /Stop the run in dash/ }).click();
  await expect(row).toContainText('Stopped');
  await expect(page.getByTestId('stat-Waiting for you')).toHaveText('0');
});

test('a narrow window keeps the tables usable without a keyboard trap', async () => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openDashboard();
  const runs = page.getByTestId('dashboard-runs');
  await expect(runs).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('a test run is a job: it can be cancelled and the dashboard records it', async () => {
  const marker = join(work, 'started').replace(/\\/g, '/');
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({
      name: 'dash',
      scripts: {
        test: `node -e "require('fs').writeFileSync('${marker}','x');setTimeout(()=>{},30000)"`,
      },
    }),
  );
  await page.getByRole('tab', { name: 'Tests' }).click();
  await page.getByTestId('tests-run').click();
  await expect(page.getByTestId('tests-run')).toBeDisabled();
  await expect.poll(() => existsSync(marker)).toBe(true);

  await openDashboard();
  const job = page.getByTestId('dashboard-jobs').getByRole('row', { name: /Tests/ });
  await expect(job).toContainText('Running');
  await expect(page.getByTestId('stat-Jobs running')).toHaveText('1');
  await page.getByRole('button', { name: /Cancel tests in dash/ }).click();
  await expect(job).toContainText('Cancelled');
  await expect(page.getByTestId('stat-Jobs running')).toHaveText('0');
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByTestId('center-editor').click();
  await expect(page.getByTestId('tests-cancelled')).toBeVisible();
  await expect(page.getByTestId('tests-run')).toBeEnabled();
  await new Promise((r) => setTimeout(r, 800));
});

test('a job started from the Tests tab keeps going when the tab is closed and reopened', async () => {
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({
      name: 'dash',
      scripts: { test: `node -e "setTimeout(()=>console.log('# pass 1\\n# fail 0'),1500)"` },
    }),
  );
  await page.getByTestId('tests-run').click();
  await page.getByRole('tab', { name: 'Release' }).click();
  await page.getByRole('tab', { name: 'Tests' }).click();
  await expect(page.getByTestId('tests-summary')).toContainText('1 passed', { timeout: 15_000 });
});
