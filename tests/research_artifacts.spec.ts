import {expect,test} from '@playwright/test';

test('Explain page exposes accessible research downloads with correct artifact names',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByLabel('Departure date').fill('2026-12-04');
  await page.getByRole('button',{name:'Estimate fares'}).click();
  const options=page.getByRole('region',{name:'Fare results'});
  await expect(options.getByRole('listitem').first()).toBeVisible();
  await options.getByRole('listitem').first().getByRole('button').click();
  await options.getByRole('link',{name:'Explain my fare'}).click();
  const section=page.getByRole('region',{name:'Download model and research resources'});
  await expect(section).toBeVisible();
  const model=section.getByRole('link',{name:/Download model/});
  await expect(model).toHaveAttribute('href','/api/research/artifacts/model');
  await model.focus();
  await page.keyboard.press('Tab');
  const csv=section.getByRole('link',{name:/Download CSV/});
  await expect(csv).toBeFocused();
  expect(await csv.evaluate(element=>getComputedStyle(element).outlineStyle)).not.toBe('none');
  const [download]=await Promise.all([page.waitForEvent('download'),section.getByRole('link',{name:/Download ZIP/}).click()]);
  expect(download.suggestedFilename()).toBe('IARA_Research_Artifacts.zip');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


