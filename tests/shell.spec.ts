import {expect, test} from '@playwright/test';

test('main pages and Explainable subpages work on direct visits and refresh', async ({page}) => {
  for (const [path, heading, name] of [
    ['/', 'Check a flight fare', 'Home'],
    ['/model', 'How IARA estimates a flight fare', 'Model'],
    ['/explain', 'Explainable AI', 'Explainable'],
    ['/explain/ai', 'Explainable AI', 'Explainable'],
    ['/explain/code', 'Explainable Code', 'Explainable'],
  ]) {
    for (const visit of [() => page.goto(path), () => page.reload()]) {
      expect((await visit())?.status()).toBe(200);
      await expect(page.getByRole('heading', {level: 1, name: heading})).toBeVisible();
      const nav = page.getByRole('navigation', {name: 'Main navigation'});
      await expect(nav.getByRole('link')).toHaveText(['Home', 'Model', 'Explainable']);
      await expect(nav.getByRole('link', {name})).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('link', {name: /Explore|Watches|watch/i})).toHaveCount(0);
    }
  }
});

test('legacy Research URLs land on the relevant Model section', async ({page}) => {
  for (const [path, anchor] of [
    ['/research#evaluation', 'evaluation'],
    ['/research/paper', 'data-and-sources'],
    ['/#research/evaluation', 'evaluation'],
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp('/model#' + anchor + '$'));
    await expect(page.locator('#' + anchor)).toBeInViewport();
  }
  for (const path of ['/explore', '/watches']) {
    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible();
  }
});

test('old Explainable section links open their corresponding subpages', async ({page}) => {
  await page.goto('/explain#explainable-code');
  await expect(page).toHaveURL(/\/explain\/code$/);
  await expect(page.getByRole('heading', {name: 'Explainable Code', level: 1})).toBeVisible();
  await page.goto('/explain#explainable-ai');
  await expect(page).toHaveURL(/\/explain\/ai$/);
  await expect(page.getByRole('heading', {name: 'Explainable AI', level: 1})).toBeVisible();
});

test('paper layout fits desktop and phones and keyboard focus is visible', async ({page}) => {
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({width, height: 850});
    await page.goto('/model');
    const table = page.getByRole('table', {name: 'Stage 3 L7 Random Forest · archived results'});
    await expect(table).toContainText('35,227');
    await expect(table).toContainText('88,802');
    await expect(table).toContainText('₹3,786.93');
    await expect(page.getByRole('figure', {name: /Average prediction error/})).toContainText('₹3,786.93');
    await expect(page.getByRole('figure', {name: /Fit on held-out data/})).toBeVisible();
    await expect(page.getByRole('rowheader', {name: 'Days_left', exact: true})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Fitted preprocessing'})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/explain');
    await expect(page.getByLabel('Historical reference')).toHaveValue('1528');
    await page.getByRole('link', {name: 'Explainable Code'}).click();
    await expect(page).toHaveURL(/\/explain\/code$/);
    await expect(page.getByRole('heading', {name: 'Explainable Code', level: 1})).toBeInViewport();
    const split = page.getByRole('article', {name: 'Split the data before fitting'});
    await expect(split.locator('pre')).toContainText('GroupShuffleSplit');
    await expect(split).toContainText('What this cell does');
    await expect(page.getByRole('article', {name: 'Load the saved model and estimate a fare'})).toContainText('L7_rf.joblib');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('link', {name: 'Explainable AI'}).click();
    await expect(page).toHaveURL(/\/explain\/ai$/);
    await expect(page.getByRole('heading', {name: 'Explainable AI', level: 1})).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/model');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', {name: 'Skip to content'});
  await expect(skip).toBeFocused();
  expect(await skip.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});
