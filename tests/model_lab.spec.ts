import {expect, test} from '@playwright/test';

test('Model opens the Lab and compares changed settings and a CSV upload', async ({page, request}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/model');
  await page.getByRole('link', {name: 'Try the interactive example'}).click();
  await expect(page).toHaveURL(/\/model\/lab$/);
  await page.reload();
  await expect(page.getByRole('heading', {name: 'Model Lab'})).toBeVisible();
  await expect(page.getByRole('table', {name: 'Example rows from the archive'})).toBeVisible();

  const testShare = page.getByLabel('Test share (%)', {exact: true});
  const trees = page.getByLabel('Number of trees', {exact: true});
  await expect(testShare).toHaveValue('10');
  await expect(trees).toHaveValue('20');
  await testShare.fill('25');
  await expect(page.getByText('Train 75%', {exact: true})).toBeVisible();
  await trees.fill('30');
  await page.getByRole('button', {name: 'Run comparison'}).click();
  const results = page.getByRole('region', {name: 'Experiment results'});
  await expect(results.getByText(/scored on the same/)).toBeVisible();
  await expect(results.getByText('Mean absolute error', {exact: false})).toBeVisible();
  await expect(results.getByRole('img', {name: /Your run: model estimate/})).toBeVisible();
  const pointCount = await results.locator('svg circle').count();
  expect(pointCount).toBeGreaterThan(0);
  await results.getByRole('button', {name: 'Original settings'}).click();
  await expect(results.getByRole('img', {name: /Original settings: model estimate/})).toBeVisible();
  await expect(results.locator('svg circle')).toHaveCount(pointCount);
  await results.getByText('Compare settings and row counts').click();
  await expect(results.getByRole('row', {name: /Train \/ test share/})).toContainText('75% / 25%');
  await expect(results.getByRole('row', {name: /Number of trees/})).toContainText('30');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('button', {name: 'Reset to original settings'}).click();
  await expect(trees).toHaveValue('20');
  await page.getByRole('radio', {name: /Upload your CSV/}).check();
  const sample = await request.get('/api/model-lab/sample.csv');
  expect(sample.ok()).toBe(true);
  await page.getByLabel('CSV file').setInputFiles({
    name: 'sample.csv', mimeType: 'text/csv', buffer: await sample.body(),
  });
  await page.getByRole('button', {name: 'Run comparison'}).click();
  await expect(results.getByText(/sample\.csv.*rows/)).toBeVisible();
  await expect(results.getByRole('img', {name: /Your run: model estimate/})).toBeVisible();
});
