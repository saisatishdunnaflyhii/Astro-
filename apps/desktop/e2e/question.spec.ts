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
  work = mkdtempSync(join(tmpdir(), 'astro-e2e-q-'));
  ({ app, page } = await launchApp(dataDir, {
    ASTRO_TEST_PICK_FOLDER: join(work, 'qa'),
    ASTRO_STUB_QUESTION: 'Which database should it use?',
  }));
  await page.getByRole('button', { name: 'Projects' }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByTestId('center-run').click();
});
test.afterAll(async () => {
  await quitApp(app, dataDir);
  await cleanup(dataDir);
  await cleanup(work);
});

const phase = () => page.getByTestId('run-phase');
const question = () => page.locator('[data-testid="approval"][data-kind="question"]');

async function developUntilQuestion() {
  await page.getByTestId('brief-input').fill('A todo app');
  await page.getByTestId('brief-input').press('Enter');
  await expect(phase()).toHaveAttribute('data-phase', 'awaiting_plan_approval');
  await page.getByTestId('approve').click();
  await expect(question()).toBeVisible();
}

test('the agent asks a question, Continue stays off until an answer is chosen', async () => {
  await developUntilQuestion();
  await expect(question()).toContainText('Which database should it use?');
  await expect(page.getByTestId('question-option')).toHaveCount(2);
  await expect(page.getByTestId('question-continue')).toBeDisabled();
  expect(await seriousViolations(page)).toEqual([]);
});

test('picking an option and continuing lets the run finish', async () => {
  await page.getByTestId('question-option').nth(1).click();
  await expect(page.getByTestId('question-continue')).toBeEnabled();
  await page.getByTestId('question-continue').click();
  await expect(phase()).toHaveAttribute('data-phase', 'awaiting_release_approval');
  await expect(
    page.getByTestId('agent-report').filter({ hasText: 'You chose Option B' }),
  ).toBeVisible();
});

test('skipping a question lets the agent carry on', async () => {
  await page.getByTestId('approve').click();
  await expect(phase()).toHaveAttribute('data-phase', 'completed');
  await developUntilQuestion();
  await page.getByTestId('question-skip').click();
  await expect(phase()).toHaveAttribute('data-phase', 'awaiting_release_approval');
  await expect(
    page.getByTestId('agent-report').filter({ hasText: 'The question was skipped' }),
  ).toBeVisible();
});

test('the Activity tab lists the permission and approval decisions of the run', async () => {
  await page.getByRole('tab', { name: 'Activity' }).click();
  await page.getByTestId('activity-refresh').click();
  await expect(
    page.getByTestId('activity-row').filter({ hasText: 'You approved (plan)' }).first(),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid=activity-row][data-type="agent.started"]').first(),
  ).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await seriousViolations(page)).toEqual([]);
});
