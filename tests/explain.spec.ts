import {expect,test} from '@playwright/test';

test('compare a selected historical option and return using the keyboard',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.route('**/api/config',async route=>{
    const data=await (await route.fetch()).json();
    await route.fulfill({json:{...data,today:'2026-11-28',defaultDeparture:'2026-12-04'}});
  });
  await page.goto('/#explore');
  await page.getByRole('button',{name:'Flight',exact:true}).click();
  const rows=page.locator('details li button');
  await rows.first().waitFor();
  const cheapest=await rows.first().locator('b').innerText();
  const choice=rows.filter({hasNot:page.getByText(cheapest,{exact:true})}).first();
  const label=await choice.innerText();
  await choice.focus();
  await page.keyboard.press('Enter');
  const link=page.getByRole('link',{name:'Explain my fare'});
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Model what-if'})).toBeVisible();
  for(const [date,days] of [['2026-12-01',3],['2026-12-03',1]] as const){
    await page.getByLabel('Comparison booking date').fill(date);
    await expect(page.getByText('Comparison estimate ('+days+(days===1?' day':' days')+' ahead)',{exact:false})).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('link',{name:'Back to Explore'}).focus();
  await page.keyboard.press('Enter');
  await expect(rows.first()).toBeVisible();
  expect(await page.locator('details li button[aria-pressed=true]').innerText()).toBe(label);
});

test('Explain without a selection links back to search',async({page})=>{
  await page.goto('/#explain');
  await expect(page.getByRole('link',{name:'Back to fare search'})).toHaveAttribute('href','#home');
});
