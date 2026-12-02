import {expect, test} from '@playwright/test';

test('Model exposes the archived research downloads', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/model#data-and-sources');
  const section = page.getByRole('region', {name: 'Research downloads'});
  const model = section.getByRole('link', {name: 'Saved Random Forest pipeline'});
  await expect(model).toHaveAttribute('href', '/api/research/artifacts/model');
  await model.focus();
  await page.keyboard.press('Tab');
  const csv = section.getByRole('link', {name: 'Held-out interpolation CSV'});
  await expect(csv).toBeFocused();
  expect(await csv.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    section.getByRole('link', {name: 'Research artifact ZIP'}).click(),
  ]);
  expect(download.suggestedFilename()).toBe('IARA_Research_Artifacts.zip');
});
