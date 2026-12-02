import {expect,test} from '@playwright/test';
import {spawn,type ChildProcess} from 'node:child_process';
import {once} from 'node:events';

test.describe('shared dialog and motion preferences',()=>{
  let server:ChildProcess;
  let origin:string;
  test.beforeAll(async()=>{
    server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','0'],{
      env:{...process.env,NO_COLOR:'1'},stdio:['ignore','pipe','inherit']
    });
    origin=await new Promise<string>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Vite fixture startup timed out')),20000);
      server.stdout!.on('data',chunk=>{
        const url=String(chunk).replace(/\x1b\[[0-9;]*m/g,'').match(/http:\/\/127\.0\.0\.1:\d+/);
        if(url){clearTimeout(timer);resolve(url[0]);}
      });
      server.once('exit',()=>{clearTimeout(timer);reject(new Error('Fixture server exited'));});
    });
  });
  test.afterAll(async()=>{if(server && server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}});
  for(const placement of ['modal','drawer']){
    test(placement+' traps keyboard focus, closes and restores focus',async({page})=>{
      await page.goto(origin+'/tests/foundation/#'+placement);
      const trigger=page.getByRole('button',{name:'Open panel'});
      await page.keyboard.press('Tab');
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Enter');
      const dialog=page.getByRole('dialog',{name:'Test panel'});
      await expect(dialog).toBeVisible();
      await expect(page.getByLabel('Example')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button',{name:'Close'})).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(trigger).not.toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.getByRole('button',{name:'Close',exact:true}).click();
      await expect(trigger).toBeFocused();
    });
  }
  test('reacts to live motion preference changes and document visibility',async({page})=>{
    await page.goto(origin+'/tests/foundation/');
    const value=page.locator('output');
    await expect(value).toHaveText('false / true / 250');
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(value).toHaveText('true / true / 0');
    await page.getByRole('button',{name:'Open panel'}).click();
    expect(await page.getByRole('dialog').evaluate(el=>getComputedStyle(el).animationDuration)).toBe('0s');
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(value).toHaveText('true / false / 0');
  });
});

test('reduced-motion search retains focus, validation and usable target sizes',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  const submit=page.getByRole('button',{name:'Estimate fares'});
  const date=page.getByLabel('Departure date');
  await date.fill('');
  await submit.click();
  await expect(date).toBeFocused();
  await expect(page.getByRole('alert')).toHaveText('Choose a departure date.');
  expect(await submit.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(await submit.evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
});
test('foundation palette meets text and control contrast thresholds',async({page})=>{
  await page.goto('/');
  const ratios=await page.evaluate(()=>{
    const tokens=getComputedStyle(document.documentElement);
    const luminance=(name:string)=>{
      const hex=tokens.getPropertyValue('--'+name).trim().replace('#','');
      const full=hex.length===3?[...hex].map(x=>x+x).join(''):hex;
      const rgb=[0,2,4].map(i=>parseInt(full.slice(i,i+2),16)/255)
        .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
      return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
    };
    const pairs=[
      ['text','surface'],['text','bg'],['text-secondary','surface'],['text-secondary','bg'],
      ['surface','aviation-700'],['surface','error-text'],['error-text','bg'],
      ['badge-estimate-fg','badge-estimate-bg'],['badge-historical-fg','badge-historical-bg'],
      ['badge-verified-fg','badge-verified-bg'],['control-border','surface'],
      ['cyan-700','surface'],['cyan-500','navy-900'],['disabled-text','disabled-bg'],['night-secondary','navy-900'],['cyan-700','bg'],['cyan-500','aviation-700']
    ];
    return pairs.map(([a,b])=>{
      const x=luminance(a),y=luminance(b);
      return {pair:a+'/'+b,ratio:(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    });
  });
  for(const {pair,ratio} of ratios)expect(ratio,pair).toBeGreaterThanOrEqual(4.5);
});

test('Home hero slowly crossfades three airplane images and supports pause',async({page})=>{
  await page.clock.install({time:new Date('2026-12-01T00:00:00Z')});
  const hero=page.locator('[data-hero-slideshow]');
  for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const image=hero.locator('img');
    await expect(image).toHaveCount(3);
    await expect(image.nth(0)).toHaveAttribute('src','/airplane.webp');
    await expect(image.nth(1)).toHaveAttribute('src','/airplane-climb.png');
    await expect(image.nth(2)).toHaveAttribute('src','/airplane-turn.png');
    await expect(image.nth(0)).toBeVisible();
    expect(await image.nth(0).evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect.poll(()=>image.nth(1).evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const bounds=await image.nth(0).boundingBox();
    expect(bounds?.width).toBeGreaterThan(0);
    expect(bounds?.height).toBeGreaterThan(0);
  }
  const pause=hero.getByRole('button',{name:'Pause slides'});
  await pause.focus();
  await page.keyboard.press('Enter');
  await page.clock.fastForward(8000);
  await expect(hero.locator('img').nth(0)).toHaveAttribute('data-active','true');
  await hero.getByRole('button',{name:'Resume slides'}).click();
  await page.clock.fastForward(7000);
  await expect(hero.locator('img').nth(1)).toHaveAttribute('data-active','true');
  expect(await hero.locator('img').nth(0).evaluate(node=>getComputedStyle(node).transitionDuration)).toBe('1.5s');
});

test('reduced motion keeps the first hero image static',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-01T00:00:00Z')});
  await page.goto('/');
  const hero=page.locator('[data-hero-slideshow]');
  await expect(hero.locator('img').nth(0)).toHaveAttribute('data-active','true');
  await expect(hero.getByRole('button',{name:'Pause slides'})).toHaveCount(0);
  await page.clock.fastForward(20000);
  await expect(hero.locator('img').nth(0)).toHaveAttribute('data-active','true');
});
