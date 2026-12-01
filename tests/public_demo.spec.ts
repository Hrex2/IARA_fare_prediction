import {expect,test,type Page} from '@playwright/test';

async function enablePublicDemo(page:Page){
  await page.route('**/api/public-mode',route=>route.fulfill({
    status:200,contentType:'application/json',body:JSON.stringify({publicDemo:true,personalWatchesAvailable:false})
  }));
}

test('public demo explains that personal watches and notifications are unavailable',async({page})=>{
  await enablePublicDemo(page);
  const watchCalls:string[]=[];
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/watches'))watchCalls.push(request.url());});
  await page.goto('/watches');
  await expect(page.getByRole('heading',{name:'Unavailable in the public demo'})).toBeVisible();
  await expect(page.getByText(/no notifications are being monitored or delivered/i)).toBeVisible();
  await expect(page.getByRole('button',{name:'Create watch'})).toHaveCount(0);
  expect(watchCalls).toEqual([]);
});

test('Explain page does not offer a watch action in public demo mode',async({page})=>{
  await enablePublicDemo(page);
  await page.route('**/api/config',async route=>{const data=await (await route.fetch()).json();await route.fulfill({json:{...data,today:'2026-11-28',defaultDeparture:'2026-12-04'}});});
  await page.goto('/#explore');
  await page.getByRole('button',{name:'Flight',exact:true}).click();
  const rows=page.locator('details li button');
  await rows.first().waitFor();
  await rows.nth(1).click();
  await page.getByRole('link',{name:'Explain my fare'}).click();
  await expect(page.getByText(/personal fare notifications are unavailable in this public demo/i)).toBeVisible();
  await expect(page.getByRole('link',{name:'Create or manage a fare watch'})).toHaveCount(0);
});
