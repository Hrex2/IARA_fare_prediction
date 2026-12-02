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
