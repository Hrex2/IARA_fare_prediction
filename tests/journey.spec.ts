import {expect,test} from '@playwright/test';
test('home, calendar and research remain usable on a narrow screen',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Replay 2023 data'}).click();
  await page.getByRole('combobox',{name:'From',exact:true}).selectOption('Mumbai');
  await page.getByRole('combobox',{name:'To',exact:true}).selectOption('Delhi');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await expect(page.getByText('Lowest estimate',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Explore',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Explore fares'})).toBeVisible();
  await page.getByRole('button',{name:'Mumbai airport'}).click();
  await expect(page.getByRole('button',{name:/Origin · Mumbai/})).toBeVisible();
  await page.getByRole('button',{name:'Week',exact:true}).click();
  const day=page.getByLabel('Departure dates').getByRole('button').first();
  const minimum=await day.locator('span').innerText();
  await day.click();
  await expect(page.getByRole('heading',{name:'Price comparison'}).locator('..').locator('..').getByText(minimum,{exact:true})).toBeVisible();
  await expect(page.getByText('Historical search · no archived quote')).toBeVisible();
  await expect(page.getByRole('link',{name:'Check on Google Flights'})).toHaveCount(0);
  await expect(page.getByLabel('Observed Google Flights fare')).toBeEmpty();
  await expect(page.getByText('Estimate minus observed fare')).toHaveCount(0);
  await page.getByRole('button',{name:'Day',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Departure date fares'})).toBeVisible();
  await page.getByRole('link',{name:'Research',exact:true}).click();
  await page.getByRole('button',{name:'Random example'}).click();
  await expect(page.getByRole('combobox',{name:'Held-out example',exact:true})).toHaveValue('random');
  await expect(page.getByText('Recorded dataset fare',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Predict and reveal'}).click();
  await expect(page.getByText('Recorded dataset fare',{exact:true})).toBeVisible();
  await expect(page.getByText(/L7 Random Forest · Held-out interpolation · Example/)).toBeVisible();
  await page.getByRole('link',{name:'Home',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'From',exact:true})).toHaveValue('Mumbai');
  await expect(page.getByRole('combobox',{name:'To',exact:true})).toHaveValue('Delhi');
  await expect(page.getByLabel('Departure date')).toHaveValue('2023-01-23');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('desktop search supports current dates',async({page})=>{
  await page.setViewportSize({width:1366,height:900});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Find smarter flights. Understand better fares.'})).toBeVisible();
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await expect(page.getByText('Lowest estimate',{exact:true})).toBeVisible();
  await expect(page.getByText(/Historical reference options with no booking availability/)).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1366);
});

test('Explore validates the draft and opens a current journey before estimation', async ({page})=>{
  await page.goto('/');
  const date = page.getByLabel('Departure date');
  const valid = await date.inputValue();
  const explore = page.getByRole('link',{name:'Explore',exact:true});
  await date.fill('');
  await explore.click();
  await expect(page.getByText('Choose a departure date.',{exact:true})).toBeVisible();
  await expect(date).toBeFocused();
  await date.fill('2099-01-01');
  await explore.click();
  await expect(date).toBeFocused();
  await expect(page.getByRole('heading',{name:'Find smarter flights. Understand better fares.'})).toBeVisible();
  await date.fill(valid);
  await page.getByRole('combobox',{name:'Flight class'}).selectOption('Business');
  await explore.click();
  const link = page.getByRole('link',{name:'View flights externally'}).last();
  await expect(link).toBeVisible();
  const target = new URL((await link.getAttribute('href'))!);
  expect(target.origin).toBe('https://www.google.com');
  expect(target.searchParams.get('q')).toBe('Flights from Delhi to Mumbai on '+valid+' Business for 1 adult(s)');
});

test('live flight discovery stays explicitly unavailable without an approved provider',async({page})=>{
  await page.goto('/');
  await page.getByLabel('Adults').selectOption('2');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await expect(page.getByRole('heading',{name:'Live flight discovery'})).toBeVisible();
  const pending=page.waitForRequest(request=>request.url().includes('/api/flights/search'));
  await page.getByRole('button',{name:'Search live flights'}).click();
  const request=await pending;
  expect(request.method()).toBe('GET');
  expect(new URL(request.url()).searchParams.get('adults')).toBe('2');
  await expect(page.getByRole('alert')).toContainText('Live flight search unavailable.');
  const external=page.getByRole('link',{name:'View flights externally'}).first();
  const target=new URL((await external.getAttribute('href'))!);
  expect(target.origin).toBe('https://www.google.com');
  expect(target.searchParams.get('curr')).toBe('INR');
  expect(target.searchParams.get('q')).toContain('for 2 adult(s)');
  await expect(page.getByText(/You will leave IARA/)).toBeVisible();
});

test('live flight results distinguish a provider fare from the model estimate and show empty results',async({page})=>{
  await page.route('**/api/flights/search*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
    status:'available',provider:'Mock provider',checkedAt:'2026-12-01T12:00:00Z',availabilityNote:'External flight information can change.',
    options:[{airline:'Indigo',flightNumber:'6E123',departureAt:'2026-12-10T08:00:00+05:30',arrivalAt:'2026-12-10T10:00:00+05:30',durationMinutes:120,stops:0,cabin:'Economy',baggage:'15 kg',fare:5200,currency:'INR',modelEstimate:5600,modelUnavailableReason:null,externalUrl:null}]
  })}));
  await page.goto('/');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await page.getByRole('button',{name:'Search live flights'}).click();
  await expect(page.getByText('Live results from Mock provider')).toBeVisible();
  await expect(page.getByText('Live fare for 1 adult · Mock provider')).toBeVisible();
  await expect(page.getByText('Model estimate ₹5,600.00 · estimate minus live fare ₹400.00')).toBeVisible();
  await page.unroute('**/api/flights/search*');
  await page.route('**/api/flights/search*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
    status:'available',provider:'Mock provider',checkedAt:'2026-12-01T12:00:00Z',availabilityNote:'External flight information can change.',options:[]
  })}));
  await page.getByRole('button',{name:'Search live flights'}).click();
  await expect(page.getByText('No matching live flights were returned.')).toBeVisible();
});

test('random examples use the applied filter and partition', async ({page})=>{
  await page.goto('/#research');
  await page.getByLabel('Evaluation partition').selectOption('extrapolation');
  const filter=page.getByLabel('Find an example');
  await filter.fill('Mumbai');
  await page.getByRole('button',{name:'Find examples'}).click();
  await filter.fill('unapplied edit');
  const pending=page.waitForRequest(request=>request.url().includes('random=true'));
  await page.getByRole('button',{name:'Random example'}).click();
  const params=new URL((await pending).url()).searchParams;
  expect(params.get('query')).toBe('Mumbai');
  expect(params.get('partition')).toBe('extrapolation');
  await expect(page.getByLabel('Held-out example')).toHaveValue('random');
  await page.getByRole('button',{name:'Predict and reveal'}).click();
  await expect(page.getByText('Recorded dataset fare',{exact:true})).toBeVisible();
  await filter.fill('no matching route xyz');
  await page.getByRole('button',{name:'Find examples'}).click();
  await page.getByRole('button',{name:'Random example'}).click();
  await expect(page.getByRole('option',{name:'No matching examples'})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Predict and reveal'})).toBeDisabled();
  await expect(page.getByText('Recorded dataset fare',{exact:true})).toHaveCount(0);
});
