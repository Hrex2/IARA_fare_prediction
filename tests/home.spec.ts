import {expect,test} from '@playwright/test';

test('Home hero and search fit desktop, laptop, tablet and mobile widths',async({page})=>{
  await page.goto('/');
  for(const width of [1440,1024,768,390]){
    await page.setViewportSize({width,height:900});
    await expect(page.getByRole('heading',{name:'Find smarter flights. Understand better fares.'})).toBeVisible();
    const bounds=await page.evaluate(()=>{
      const hero=document.querySelector('[data-hero-slideshow]')!.getBoundingClientRect();
      const form=document.querySelector('#fare-search')!.getBoundingClientRect();
      return {viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,heroLeft:hero.left,heroRight:hero.right,formLeft:form.left,formRight:form.right};
    });
    expect(bounds.scroll,`horizontal overflow at ${width}px`).toBeLessThanOrEqual(bounds.viewport);
    expect(bounds.heroLeft,`hero clipped at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(bounds.heroRight,`hero clipped at ${width}px`).toBeLessThanOrEqual(bounds.viewport);
    expect(bounds.formLeft,`search card clipped at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(bounds.formRight,`search card clipped at ${width}px`).toBeLessThanOrEqual(bounds.viewport);
    await expect(page.getByLabel('From')).toBeVisible();
    await expect(page.getByLabel('To')).toBeVisible();
    await expect(page.getByLabel('Departure date')).toBeVisible();
    await expect(page.getByLabel('Flight class')).toBeVisible();
  }
});

test('submitted week survives day retries, selection, and draft edits',async({page})=>{
  let weeks=0,fail=true;
  await page.route('**/api/fares?**',async route=>{
    const params=new URL(route.request().url()).searchParams;
    const monday=params.get('departure')!;
    const next=new Date(monday);
    next.setUTCDate(next.getUTCDate()+1);
    if(params.get('view')==='week'){
      weeks++;
      await route.fulfill({json:{days:[{date:monday,fare:1234},{date:next.toISOString().slice(0,10),fare:1234},{date:'2023-01-25',fare:null}],options:[],daysLeft:8}});
    }else if(fail){
      fail=false;
      await new Promise(resolve=>setTimeout(resolve,300));
      await route.fulfill({status:503,json:{detail:'Temporary outage'}});
    }else{
      await route.fulfill({json:{days:[],options:[{optionId:1,airline:'Reference airline',flight:'XX1',duration:2,fare:1234,referenceDate:'2023-01-24'}],daysLeft:9}});
    }
  });
  await page.goto('/');
  const from=page.getByRole('combobox',{name:'From',exact:true});
  const to=page.getByRole('combobox',{name:'To',exact:true});
  await from.selectOption('Mumbai');
  await page.getByRole('link',{name:'Explore',exact:true}).click();
  await expect(to).toBeFocused();
  await expect(page.getByText('Choose two different cities.')).toBeVisible();
  await to.selectOption('Delhi');
  await page.getByRole('button',{name:'Swap origin and destination'}).click();
  await expect(from).toHaveValue('Delhi');
  await page.getByRole('button',{name:'Replay 2023 data'}).click();
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await expect(page.getByText('Weekly low')).toHaveCount(2);
  await expect(page.getByRole('button',{name:/No estimate/})).toBeDisabled();
  await page.getByRole('button',{name:'Retry day'}).click();
  const cell=page.getByRole('region',{name:'Compare nearby dates'}).getByRole('button',{name:/24 Jan/});
  await cell.focus();
  await cell.press('Enter');
  await expect(cell).toBeFocused();
  await expect(cell).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('Departure date')).toHaveValue('2023-01-24');
  const results=page.getByRole('region',{name:'Fare results'});
  await expect(results.getByText('Reference airline · XX1')).toBeVisible();
  await expect(results.locator('li b')).toHaveText(await cell.locator('strong').innerText());
  expect(weeks).toBe(1);
});

test('discards stale route responses and retries a failed clipped week',async({page})=>{
  let calls=0;
  await page.route('**/api/fares?**',async route=>{
    const params=new URL(route.request().url()).searchParams;
    if(params.get('view')==='week' && ++calls===1){
      await route.fulfill({status:503,json:{detail:'Week unavailable'}});return;
    }
    if(params.get('destination')==='Mumbai')await new Promise(done=>setTimeout(done,350));
    await route.fulfill({json:{days:[{date:params.get('departure'),fare:1234}],options:[],daysLeft:1}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await page.getByRole('button',{name:'Retry nearby dates'}).click();
  await expect(page.getByRole('region',{name:'Compare nearby dates'}).getByRole('button')).toHaveCount(1);
  await expect(page.getByText('Weekly low')).toHaveCount(0);
  await page.getByRole('combobox',{name:'To',exact:true}).selectOption('Chennai');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  await page.getByRole('combobox',{name:'To',exact:true}).selectOption('Delhi');
  await expect(page.getByRole('region',{name:'Fare results'}).locator('h2')).toHaveCount(0);
});

test('real replay shows only supported dates and keyboard selection reproduces the daily minimum',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Replay 2023 data'}).click();
  const date=page.getByLabel('Departure date');
  await date.fill('2023-02-23');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  const cells=page.getByRole('region',{name:'Compare nearby dates'}).getByRole('button');
  await expect(cells).toHaveCount(5);
  const first=cells.first();
  await first.focus();
  await first.press('Enter');
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute('aria-pressed','true');
  await expect(date).toHaveValue('2023-02-20');
  const result=page.getByRole('region',{name:'Fare results'});
  await expect(result.locator('li b').first()).toHaveText(await first.locator('strong').innerText());
  await expect(result.locator('li strong').first()).not.toBeEmpty();
  await expect(result.getByRole('status')).toContainText('reference options');
});
