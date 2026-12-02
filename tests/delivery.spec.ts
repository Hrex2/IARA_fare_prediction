import {test,expect} from '@playwright/test';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

for(const scenario of ['target','outage','flexible','cancelled'] as const){
  test('isolated local delivery · '+scenario,async({page})=>{
    const python=process.env.IARA_PYTHON??'python';
    const env={...process.env,IARA_WATCH_NOW:'2026-11-28T08:00:00+05:30',
      IARA_OBSERVATIONS_DB:join(mkdtempSync(join(tmpdir(),'iara-delivery-')),'history.sqlite3')};
    const run=(module:string,...args:string[])=>execFileSync(python,['-m',module,...args],{env,windowsHide:true});
    run('backend.observations','migrate');
    const server=spawn(python,['-m','uvicorn','backend.main:app','--host','127.0.0.1','--port','0'],{env,windowsHide:true});
    try{
      const origin=await new Promise<string>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Demo server startup timed out')),60000);
        server.stderr.on('data',chunk=>{
          const address=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
          if(address){clearTimeout(timer);resolve(address[0]);}
        });
        server.once('exit',()=>{clearTimeout(timer);reject(new Error('Demo server exited'));});
      });
      await page.goto(origin+'/#watches');
      await page.getByRole('button',{name:'Use AI805 fixture'}).click();
      if(scenario==='flexible')await page.getByLabel('Flexible departure dates').check();
      if(scenario==='outage')await page.getByLabel('Target price').fill('4000');
      await page.getByRole('button',{name:'Create watch'}).click();
      await expect(page.getByRole('status')).toHaveText('Watch created.');
      if(scenario==='cancelled'){
        await page.getByRole('button',{name:'Cancel watch #1'}).click();
        await expect(page.getByRole('status')).toHaveText('Watch cancelled.');
      }
      run('backend.observations','ingest',scenario==='flexible'?'alternate':'initial');
      if(scenario==='outage')run('backend.observations','ingest','failure');
      const time=scenario==='outage'?'2026-12-01T18:00:00+05:30':scenario==='flexible'?'2026-11-28T17:00:00+05:30':'2026-11-28T09:00:00+05:30';
      run('backend.watches','--at',time);
      run('backend.watches','--at',time);
      await page.getByRole('button',{name:'Refresh watches'}).click();
      const events=await (await page.request.get(origin+'/api/watches/deliveries')).json();
      expect(events).toHaveLength(scenario==='cancelled'?0:1);
      if(scenario==='cancelled'){
        await expect(page.getByRole('heading',{name:/#1.*cancelled/})).toBeVisible();
      }else if(scenario==='outage'){
        await expect(page.getByText(/Latest check failed/)).toBeVisible();
        await expect(page.getByText(/Local test sink · Book-by reminder/)).toContainText('Last observed');
        expect(events[0]).toMatchObject({deadline:'2026-12-01T12:30:00+00:00',last_success_at:'2026-11-28T03:30:00+00:00'});
      }else{
        const alert=page.getByText(/Local test sink · Price alert/);
        await expect(alert).toContainText(scenario==='flexible'?'AI807 · 2026-12-05 · ₹4,499.00':'AI805 · 2026-12-04 · ₹4,500.00');
      }
    }finally{
      if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}
    }
  });
}
