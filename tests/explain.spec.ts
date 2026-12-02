import {expect, test} from '@playwright/test';

test('a fresh Explainable visit resolves G8-346, explains it and changes the booking date', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/explain');
  const reference = page.getByLabel('Historical reference');
  await expect(reference).toHaveValue('1528');
  await expect(page.getByText('Delhi → Mumbai', {exact: true})).toBeVisible();
  const date = page.getByLabel('Comparison booking date');
  await expect(date).toHaveValue('2026-11-28');
  const comparison = page.getByText('Comparison estimate', {exact: true}).locator('..');
  await expect(comparison).toContainText('₹5,986.27');
  await page.getByRole('button', {name: 'Show SHAP breakdown'}).click();
  const shap = page.getByRole('region', {name: 'SHAP', exact: true});
  await expect(shap.getByText('Final estimate')).toContainText('₹5,986.27', {timeout: 60_000});
  const contributions = shap.getByRole('list', {name: 'Feature contributions in INR'});
  await expect(contributions.getByRole('listitem')).toHaveCount(7);
  await expect(contributions.getByText(/[+−]₹/).first()).toBeVisible();
  await page.getByRole('button', {name: 'Run LIME approximation'}).click();
  const lime = page.getByRole('region', {name: 'LIME', exact: true});
  await expect(lime.getByText('Local R²', {exact: true})).toBeVisible();
  await expect(lime.getByText(/Passed|passed/)).toBeVisible();
  await expect(lime.getByRole('figure', {name: /IARA estimate vs LIME/})).toContainText('₹5,986.27');
  await expect(lime.getByRole('list', {name: 'LIME feature contributions in INR'})).toBeVisible();

  await date.fill('2026-12-03');
  await expect(comparison).toContainText('₹6,071.60');
  await expect(page.getByRole('figure', {name: /Effect of booking date/})).toContainText('₹6,071.60');
  await expect(page.getByText('Difference', {exact: true}).locator('..')).toContainText('+₹85.34');
  await expect(shap.getByText('Final estimate')).toHaveCount(0);
  await page.getByRole('button', {name: 'Run LIME approximation'}).click();
  await expect(lime.getByText(/too weak to rank factors/)).toBeVisible();
  await expect(lime.getByText('Biggest influences in LIME’s explanation for this fare')).toHaveCount(0);
  await expect(lime.getByRole('list', {name: 'LIME feature contributions in INR'})).toHaveCount(0);

  const other = await reference.locator('option').evaluateAll(options =>
    (options as HTMLOptionElement[]).find(option => option.value !== '1528')?.value);
  expect(other).toBeTruthy();
  await reference.selectOption(other!);
  await expect(date).toHaveValue('2026-11-28');
  await expect(comparison).toContainText(/₹/);
  await date.fill('2026-12-04');
  await expect(page.getByRole('alert')).toContainText('supported range');
  await expect(page.getByRole('button', {name: 'Show SHAP breakdown'})).toBeDisabled();
});

test('the guide and code remain available during API failure and the example can retry', async ({page}) => {
  await page.route('**/api/fares?*', route => route.fulfill({status: 503, json: {detail: 'Archive offline.'}}));
  await page.goto('/explain');
  await expect(page.getByRole('alert')).toContainText('Archive offline.');
  await expect(page.getByRole('link', {name: 'Explainable Code'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'SHAP', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Show SHAP breakdown'})).toBeDisabled();
  await page.unroute('**/api/fares?*');
  await page.getByRole('button', {name: 'Retry example'}).click();
  await expect(page.getByLabel('Historical reference')).toHaveValue('1528');
  await page.route('**/api/explanations/shap', route => route.fulfill({status: 503, json: {detail: 'Explanation offline.'}}));
  await page.getByRole('button', {name: 'Show SHAP breakdown'}).click();
  await expect(page.getByRole('alert')).toContainText('Explanation offline.');
  await expect(page.getByText('Comparison estimate', {exact: true}).locator('..')).toContainText('₹5,986.27');
});

test('an unavailable linked fare never silently switches to the example', async ({page}) => {
  await page.goto('/explain?origin=Delhi&destination=Mumbai&cabin=Economy&searched=2026-11-28&departure=2026-12-04&option_id=99999999#explainable-ai');
  await expect(page.getByText('The selected flight reference is unavailable for this journey.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Show SHAP breakdown'})).toBeDisabled();
  await page.getByRole('link', {name: 'Open the archived example'}).click();
  await expect(page.getByLabel('Historical reference')).toHaveValue('1528');
});
