import {expect,test} from '@playwright/test';

const point=(daysLeft:number,meanFare:number,medianFare:number,count=8)=>({daysLeft,meanFare,medianFare,count});
function response(params:URLSearchParams){
  const source=params.get('source')??'Delhi',destination=params.get('destination')??'Mumbai',cabin=params.get('cabin')??'Economy';
  const extrap=params.get('min_days')==='41';
  const airline=params.get('airline');
  if(source==='Chennai')return {observationDate:'2023-01-15',currency:'INR',partition:extrap?'held-out extrapolation':'held-out interpolation',daysRange:{minDays:extrap?41:1,maxDays:extrap?50:40},filters:{source,destination,cabin,airline},airlines:[],series:[],unavailableReason:'No airline has enough qualifying archived fares for this route, cabin and range.',note:'Archived held-out data from a single observation date, not price tracking.'};
  const rows=[{airline:'Air India',label:'Recorded archive fares · Historical reference',points:[point(extrap?41:1,5000,4900),point(extrap?45:7,5200,5100),point(extrap?50:20,5500,5300)]},{airline:'Vistara',label:'Recorded archive fares · Historical reference',points:[point(extrap?41:2,6100,6000),point(extrap?45:8,6200,6050),point(extrap?50:22,6300,6150)]}];
  const series=airline?rows.filter(item=>item.airline===airline):rows;
  return {observationDate:'2023-01-15',currency:'INR',partition:extrap?'held-out extrapolation':'held-out interpolation',daysRange:{minDays:extrap?41:1,maxDays:extrap?50:40},filters:{source,destination,cabin,airline},airlines:['Air India','Vistara'],series,unavailableReason:null,note:'Archived held-out data from a single observation date, not price tracking.'};
}

test('Home insights expands, draws archive series, filters airline and keeps chart responsive',async({page})=>{
  const calls:string[]=[];
  await page.route('**/api/insights/airline-fares?**',async route=>{
    const params=new URL(route.request().url()).searchParams;calls.push(params.toString());
    await new Promise(resolve=>setTimeout(resolve,120));
    await route.fulfill({json:response(params)});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const toggle=page.getByRole('button',{name:/Explore airlines and price history/});
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await toggle.click();
  const panel=page.locator('#airline-insights-panel');
  await expect(panel.getByRole('status')).toHaveText('Loading recorded archive fares…');
  await expect(panel.getByRole('img',{name:/Air India recorded fares by days before departure/})).toBeVisible();
  await expect(panel.getByText('Recorded archive fares · Historical reference').first()).toBeVisible();
  await expect(panel.getByRole('columnheader',{name:'Median fare'})).toBeVisible();
  await expect(panel.getByRole('columnheader',{name:'Records'})).toBeVisible();
  await expect(panel.getByRole('img',{name:/Vertical axis: fare in Indian rupees\. Horizontal axis: days before departure/})).toBeVisible();
  await expect(panel.getByText('Archived held-out data from a single observation date, not price tracking.').first()).toBeVisible();
  await panel.getByRole('button',{name:/Vistara/}).click();
  await expect(panel.getByRole('img',{name:/Vistara recorded fares by days before departure/})).toBeVisible();
  await expect.poll(()=>calls.at(-1)).toContain('airline=Vistara');
  const bounds=await panel.evaluate(node=>({width:node.getBoundingClientRect().width,scroll:node.scrollWidth}));
  expect(bounds.scroll).toBeLessThanOrEqual(bounds.width);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
});

test('Home insights shows a clear empty state and keeps the single-date range separate',async({page})=>{
  const calls:string[]=[];
  await page.route('**/api/insights/airline-fares?**',route=>{
    const params=new URL(route.request().url()).searchParams;calls.push(params.toString());
    route.fulfill({json:response(params)});
  });
  await page.goto('/');
  await page.getByRole('button',{name:/Explore airlines and price history/}).click();
  const panel=page.locator('#airline-insights-panel');
  await expect(panel.getByRole('img',{name:/Air India recorded fares/})).toBeVisible();
  await panel.getByLabel('From').selectOption('Chennai');
  await expect(panel.getByRole('status')).toContainText('No airline has enough qualifying archived fares');
  await panel.getByLabel('From').selectOption('Delhi');
  await panel.getByLabel('Archive range').selectOption('extrapolation');
  await expect(panel.getByText(/held-out extrapolation · 41–50 days · INR · observed 2023-01-15/)).toBeVisible();
  await expect.poll(()=>calls.at(-1)).toContain('min_days=41');
  await expect.poll(()=>calls.at(-1)).toContain('max_days=50');
});

test('Home insights announces endpoint failures',async({page})=>{
  await page.route('**/api/insights/airline-fares?**',route=>route.fulfill({status:503,json:{detail:'Archive service unavailable.'}}));
  await page.goto('/');
  await page.getByRole('button',{name:/Explore airlines and price history/}).click();
  await expect(page.locator('#airline-insights-panel').getByRole('alert')).toHaveText('Archive service unavailable.');
});
