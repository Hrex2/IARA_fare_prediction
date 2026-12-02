import {expect,test} from '@playwright/test';

test('direct pages, legacy bookmarks, research preference and document 404',async({page,request})=>{
  await page.goto('/#research/evaluation');
  await expect(page).toHaveURL(/\/research#evaluation$/);
  await expect(page.getByRole('table',{name:'Held-out evaluation metrics'})).toBeVisible();
  await page.getByRole('link',{name:'Research paper',exact:true}).click();
  await expect(page.getByText('The IEEE manuscript was not included in this checkout, so its text and figures are not reproduced here.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Research paper'})).toBeVisible();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Home',exact:true}).click();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Research',exact:true}).click();
  await expect(page).toHaveURL(/\/research\/paper$/);
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Find smarter flights. Understand better fares.'})).toBeVisible();
  const res=await page.goto('/missing/page');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading',{name:'Page not found'})).toBeVisible();
  await page.getByRole('link',{name:'Return to fare search'}).click();
  await expect(page.getByRole('button',{name:'Estimate fares'})).toBeVisible();
  for(const path of ['/api/missing','/assets/missing.js']){
    const response=await request.get(path,{headers:{Accept:'text/html'}});
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain('id="root"');
  }
});

test('mobile drawer supports Escape, focus return and navigation in reduced motion',async({page})=>{
  await page.setViewportSize({width:320,height:720});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  const button=page.getByRole('button',{name:'Menu',exact:true});
  await button.focus();await page.keyboard.press('Enter');
  const drawer=page.getByRole('dialog',{name:'Navigation'});
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');await expect(button).toBeFocused();
  await button.press('Enter');
  await drawer.getByRole('link',{name:'Research'}).click();
  await expect(page.getByRole('heading',{name:'Test the model'})).toBeFocused();
  await expect(drawer).toHaveCount(0);
  expect(await page.locator('#page-content').evaluate(e=>e.getAnimations().length)).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('loaded shell announces offline and recovers',async({page,context})=>{
  await page.goto('/');await expect(page.getByRole('button',{name:'Estimate fares'})).toBeVisible();
  await context.setOffline(true);await expect(page.getByText(/You are offline/)).toBeVisible();
  await context.setOffline(false);await expect(page.getByText(/You are offline/)).toHaveCount(0);
  await page.keyboard.press('Tab');
  const skip=page.getByRole('link',{name:'Skip to content'});
  await expect(skip).toBeFocused();
  await skip.press('Enter');await expect(page.locator('#page-content')).toBeFocused();
});
