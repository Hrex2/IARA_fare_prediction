import {test,expect,type Locator} from '@playwright/test';
async function activate(item:Locator){
  await item.focus();
  await expect(item).toBeFocused();
  expect(await item.evaluate(e=>getComputedStyle(e).outlineStyle)).not.toBe('none');
  await item.press('Enter');
}
test('320px keyboard journey keeps G8-346 separate from the explicit fixture watch',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto('/');
  await page.getByLabel('Departure date').fill('2026-12-04');
  await activate(page.getByRole('button',{name:'Estimate fares'}));
  const choice=page.getByRole('button',{name:/G8-346/}).first();
  const more=page.locator('summary').filter({hasText:'Show all'});
  await page.getByText('Lowest estimate',{exact:true}).waitFor();
  if(!await choice.isVisible())await activate(more);
  await activate(choice);
  await activate(page.getByRole('link',{name:'Explain my fare'}));
  await expect(page.getByText(/Original estimate/).first()).toContainText('5,986.27');
  const shap=page.getByRole('button',{name:'Show SHAP breakdown'});
  await expect(shap).toBeEnabled();
  await activate(shap);
  await expect(page.getByText(/Final estimate/)).toContainText('5,986.27',{timeout:60000});
  for(const [date,fare] of [['2026-12-01','6,022.09'],['2026-12-03','6,071.60']]){
    await page.getByLabel('Comparison booking date').fill(date);
    await expect(page.getByText(/Comparison estimate/).first()).toContainText(fare);
  }
  await activate(page.getByRole('button',{name:'Explain locally with LIME'}));
  await expect(page.getByText(/too weak to rank/)).toBeVisible();
  await expect(page.getByText(/Awaiting observation history/)).toHaveCount(2);
  await activate(page.getByRole('link',{name:'Create or manage a fare watch'}));
  await expect(page.getByText(/Selected reference G8-346/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Create watch',exact:true})).toHaveCount(0);
  await activate(page.getByRole('button',{name:'Use AI805 fixture'}));
  await page.getByLabel('Target price').fill('4500');
  const request=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/api/watches'));
  await activate(page.getByRole('button',{name:'Create watch',exact:true}));
  expect((await request).postDataJSON()).toMatchObject({target_minor:450000,search_id:'dec04-del-bom'});
  await expect(page.getByRole('status')).toHaveText('Watch created.');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await activate(page.getByRole('button',{name:/Cancel watch/}));
  await expect(page.getByRole('status')).toHaveText('Watch cancelled.');
  await activate(page.getByRole('link',{name:'Return to selected fare'}));
  await activate(page.getByRole('link',{name:'Back to Home'}));
  await expect(choice).toHaveAttribute('aria-pressed','true');
});
