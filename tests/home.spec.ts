import {expect, test} from '@playwright/test';

for (const width of [1440, 390]) {
  test(`Home passes the selected nearby fare to Explainable at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    await page.goto('/');
    const from = page.getByRole('combobox', {name: 'From', exact: true});
    const to = page.getByRole('combobox', {name: 'To', exact: true});
    const date = page.getByLabel('Departure date', {exact: true});
    await expect(from).toHaveValue('Delhi');
    const swap = page.getByRole('button', {name: 'Swap origin and destination'});
    await swap.focus();
    await page.keyboard.press('Enter');
    await expect(from).toHaveValue('Mumbai');
    await expect(to).toHaveValue('Delhi');
    await page.getByRole('combobox', {name: 'Cabin', exact: true}).selectOption('Business');
    await date.fill('2026-12-04');
    await page.getByRole('button', {name: 'Estimate fares'}).click();

    const results = page.getByRole('region', {name: 'Model estimates'});
    await expect(results.getByText('Lowest model estimate', {exact: true})).toBeVisible();
    const nearby = page.getByRole('list', {name: 'Departure dates'});
    await expect(nearby.getByRole('button', {pressed: true})).toContainText('4 Dec 2026');
    const otherDay = nearby.getByRole('button', {name: /^3 Dec 2026/});
    const minimum = await otherDay.locator('strong').innerText();
    await otherDay.click();
    await expect(otherDay).toHaveAttribute('aria-pressed', 'true');
    await expect(date).toHaveValue('2026-12-03');
    await expect(results).toContainText('Mumbai → Delhi · Business · 3 Dec 2026');
    await expect(results.getByText('Lowest model estimate').locator('..')).toContainText(minimum);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // Select a reference beyond the lowest result to verify the ID is used instead of the rank.
    const link = results.getByRole('link', {name: /Explain this fare/}).nth(1);
    const href = new URL((await link.getAttribute('href'))!, page.url());
    const row = link.locator('..');
    const fare = await row.locator('strong').innerText();
    const airline = await row.getByRole('heading').innerText();
    const pending = page.waitForRequest(request => request.url().endsWith('/api/explanations/booking-time'));
    await link.click();
    expect((await pending).postDataJSON()).toMatchObject({
      origin: 'Mumbai', destination: 'Delhi', cabin: 'Business', searched: '2026-11-28',
      departure: '2026-12-03', comparison_date: '2026-11-28', option_id: Number(href.searchParams.get('option_id')),
    });
    await expect(page).toHaveURL(/\/explain\/ai\?/);
    for (const refresh of [false, true]) {
      if (refresh) await page.reload();
      await expect(page.getByLabel('Historical reference')).toHaveValue(href.searchParams.get('option_id')!);
      await expect(page.getByText('Airline / flight', {exact: true}).locator('..')).toContainText(airline);
      await expect(page.getByText('Booking horizon', {exact: true}).locator('..')).toContainText('5 days before departure');
      await expect(page.getByText('Comparison estimate', {exact: true}).locator('..')).toContainText(fare);
      await expect(page.getByText('Mumbai → Delhi', {exact: true})).toBeVisible();
    }
    await page.getByRole('link', {name: 'Explainable Code', exact: true}).click();
    await expect(page.getByRole('heading', {name: 'Explainable Code', level: 1})).toBeVisible();
    await expect(page.getByLabel('Historical reference')).toHaveCount(0);
    await page.getByRole('link', {name: 'Explainable AI', exact: true}).click();
    await expect(page.getByLabel('Historical reference')).toHaveValue(href.searchParams.get('option_id')!);
  });
}

test('Home validates a search and recovers from an unavailable calendar request', async ({page}) => {
  await page.goto('/');
  const date = page.getByLabel('Departure date', {exact: true});
  const submit = page.getByRole('button', {name: 'Estimate fares'});
  await date.fill('');
  await submit.click();
  await expect(date).toBeFocused();
  await expect(page.getByRole('alert')).toHaveText('Choose a departure date.');
  await date.fill('2099-01-01');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Choose a departure between');
  await date.fill('2026-12-04');
  await page.route('**/api/fares?*', route => {
    if (new URL(route.request().url()).searchParams.get('view') === 'week') {
      return route.fulfill({status: 503, json: {detail: 'Calendar unavailable.'}});
    }
    return route.continue();
  });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Nearby dates unavailable');
  await expect(page.getByText('Lowest model estimate', {exact: true})).toBeVisible();
  await page.unroute('**/api/fares?*');
  await page.getByRole('button', {name: 'Retry dates'}).click();
  await expect(page.getByRole('list', {name: 'Departure dates'})).toBeVisible();
});

test('Home keeps price checks separate and shows a provider fare only when the API returns it', async ({page}) => {
  await page.goto('/');
  const date = page.getByLabel('Departure date', {exact: true});
  await date.fill('2026-12-04');
  await page.getByRole('button', {name: 'Estimate fares'}).click();
  const check = page.getByRole('complementary', {name: 'Current fare check'});
  const google = new URL((await check.getByRole('link', {name: 'Check on Google Flights'}).getAttribute('href'))!);
  expect(google.origin).toBe('https://www.google.com');
  expect(google.searchParams.get('q')).toContain('Delhi to Mumbai on 2026-12-04 Economy');
  await page.route('**/api/observation?*', route => route.fulfill({json: null}));
  await check.getByRole('button', {name: /Check matched quote/}).click();
  await expect(check).toContainText('No verified quote returned');
  await expect(check.getByText(/Verified fare for/)).toHaveCount(0);
  await page.unroute('**/api/observation?*');
  await page.route('**/api/observation?*', route => route.fulfill({
    json: {fare: 7200, source: 'Google Flights', observedAt: '2026-11-28T09:00:00+05:30'},
  }));
  await page.getByRole('list', {name: 'Departure dates'}).getByRole('button', {name: /^3 Dec 2026/}).click();
  await check.getByRole('button', {name: /Check matched quote/}).click();
  await expect(check).toContainText('₹7,200.00');
  await expect(page.getByRole('region', {name: 'Model estimates'}).getByText('Lowest model estimate')).toBeVisible();
});
