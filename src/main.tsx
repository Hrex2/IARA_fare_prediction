import {Content, Footer, Header, Missing, Paper, ResearchNav} from './shell/Shell';
import {useRoute} from './shell/navigation';
import {Card, FareBadge, Table} from './components/common/Presentation';
import './styles/tokens.css';
import {Button, DatePicker, Disclosure, Input, Select, Status} from './components/common/controls';
import {StrictMode, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowDown, ArrowRight, ArrowUp, ArrowLeftRight, CalendarDays, ChartNoAxesColumnIncreasing, Database, Dice5, FlaskConical, House, Layers, MapPin, Moon, Plane, PlaneLanding, PlaneTakeoff, Search as SearchIcon, SlidersHorizontal, Ticket} from 'lucide-react';
import s from './app.module.css';

import Explain from './Explain';
import Watches from './Watches';
import {HeroSlideshow} from './HeroSlideshow';
import HomeInsights from './HomeInsights';
import {money,addDays,type Query,type Option} from './journey';
type SelectionProps = {selected?:Option; select:(option:Option)=>void};
type View = 'day' | 'week' | 'month';
type Fares = {options:Option[]; days:{date:string;fare:number|null}[]; daysLeft:number};
type Metric = {partition:string; records:number; MAE:number; RMSE:number; R2:number; MAPE_pct:number};
type Config = {today:string; researchDate:string; defaultDeparture:string; horizon:number; cities:string[]; cabins:string[]; features:string[]; metrics:Metric[]};
type PublicMode = {publicDemo:boolean; personalWatchesAvailable:boolean};
type WatchAvailability = 'checking'|'available'|'public'|'unknown';
type Example = {id:number; origin:string; destination:string; cabin:string; departure:string; flight:string; airline:string; duration:number; days:number};
type Reveal = {prediction:number; recorded:number; difference:number};
type Quote = {fare:number; source:string; observedAt:string};
const modelName = 'Stage 3 · L7 Random Forest';
const shortDate = (value:string) => !value ? '' : new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(value));
function url(path:string, query:Record<string,string>){return '/api/'+path+'?'+new URLSearchParams(query);}
function fareParams(query:Query){return {origin:query.origin,destination:query.destination,cabin:query.cabin,searched:query.searched,departure:query.departure};}
function googleFlightsLink(query:Query){return 'https://www.google.com/travel/flights?'+new URLSearchParams({q:'Flights from '+query.origin+' to '+query.destination+' on '+query.departure+' '+query.cabin+' for '+query.adults+' adult(s)',curr:'INR'});}
async function request<T>(path:string, signal?:AbortSignal, method='GET'):Promise<T>{
  const response=await fetch(path,{signal,method});
  if(!response.ok){const error=await response.json().catch(()=>null);throw new Error(typeof error?.detail==='string'?error.detail:'The service is unavailable. Try again.');}
  return response.json();
}
function useResource<T>(path:string|null, attempt=0, cache?:Map<string,T>){
  const [state,setState]=useState<{path:string|null; data?:T; error?:string}>({path:null});
  useEffect(()=>{
    if(!path)return;
    if(cache?.has(path)){setState({path,data:cache.get(path)});return;}
    setState({path});
    const controller=new AbortController();
    request<T>(path,controller.signal).then(data=>{if(!controller.signal.aborted){cache?.set(path,data);setState({path,data});}}).catch(error=>{if(!controller.signal.aborted)setState({path,error:error.message});});
    return ()=>controller.abort();
  },[path,attempt,cache]);
  return state.path===path?state:{path};
}

function SearchCard({query,config,change,submit}:{query:Query;config:Config;change:(value:Query)=>void;submit:()=>void}){
  const [invalid,setInvalid]=useState('');
  useEffect(()=>setInvalid(''),[query]);
  const field=(key:keyof Query,value:string)=>change({...query,[key]:value});
  return <form id="fare-search" className={s.searchCard} onInvalid={event=>setInvalid((event.target as HTMLInputElement).validationMessage)} onSubmit={event=>{event.preventDefault();submit();}}>
    <div className={s.searchFields}>
      <label><PlaneTakeoff/><span>From<Select ref={node=>{node?.setCustomValidity(config.cities.includes(query.origin)?'':'Choose an origin.');}} value={query.origin} onChange={e=>field('origin',e.target.value)}>{config.cities.map(city=><option key={city}>{city}</option>)}</Select></span></label>
      <button className={s.swap} type="button" aria-label="Swap origin and destination" onClick={()=>change({...query,origin:query.destination,destination:query.origin})}><ArrowLeftRight size={18}/></button>
      <label><PlaneLanding/><span>To<Select ref={node=>{node?.setCustomValidity(query.origin===query.destination?'Choose two different cities.':config.cities.includes(query.destination)?'':'Choose a destination.');}} value={query.destination} onChange={e=>field('destination',e.target.value)}>{config.cities.map(city=><option key={city}>{city}</option>)}</Select></span></label>
      <label className={s.dateField}><CalendarDays/><span>Departure date<DatePicker ref={node=>{node?.setCustomValidity(!query.departure?'Choose a departure date.':query.departure<addDays(query.searched,1)||query.departure>addDays(query.searched,config.horizon)?'Choose a departure within the supported booking horizon.':'');}} required value={query.departure} min={addDays(query.searched,1)} max={addDays(query.searched,config.horizon)} onChange={e=>field('departure',e.target.value)}/></span></label>
      <label className={s.cabinField}><Ticket/><span>Flight class<Select ref={node=>{node?.setCustomValidity(config.cabins.includes(query.cabin)?'':'Choose a flight class.');}} value={query.cabin} onChange={e=>field('cabin',e.target.value)}>{config.cabins.map(cabin=><option key={cabin}>{cabin}</option>)}</Select></span></label>
      <label className={s.passengerField}><span>Adults<Select value={query.adults} onChange={e=>field('adults',e.target.value)}>{Array.from({length:9},(_,i)=>String(i+1)).map(count=><option key={count} value={count}>{count} {count==='1'?'adult':'adults'}</option>)}</Select></span></label>
    </div>

    <Button className={s.primary} type="submit"><SearchIcon size={20}/>Estimate fares</Button>
    {invalid && <p className={s.fieldError} role="alert">{invalid}</p>}
    <div className={s.searchNote}><span>{query.searched===config.researchDate?"Historical replay · ":""}Search date {shortDate(query.searched)} {query.searched.slice(0,4)} · 1–{config.horizon} days ahead</span>
    <button type="button" onClick={()=>{const historical=query.searched!==config.researchDate;change({...query,searched:historical?config.researchDate:config.today,departure:historical?addDays(config.researchDate,12):config.defaultDeparture});}}>{query.searched===config.researchDate?'Use current dates':'Replay 2023 data'}</button></div>
  </form>;
}

function OptionList({options,choose,selected}:{options:Option[];choose?:(index:number)=>void;selected?:number}){
  return <ul className={s.options}>{options.map((option,index)=><li key={option.airline+'|'+option.flight+'|'+option.duration}>
    {choose?<button type="button" aria-pressed={selected===index} onClick={()=>choose(index)}><OptionText option={option}/></button>:<div><OptionText option={option}/></div>}
  </li>)}</ul>;
}
function OptionText({option}:{option:Option}){return <><span><strong>{option.airline}{option.flight?' · '+option.flight:''}</strong><small>{option.duration.toLocaleString('en-IN',{maximumFractionDigits:2})} h · Reference {shortDate(option.referenceDate)}</small></span><b>{money(option.fare)}</b></>;}

type LiveFlight = {airline:string;flightNumber:string|null;departureAt:string;arrivalAt:string;durationMinutes:number;stops:number;cabin:string;baggage:string|null;fare:number;currency:string;modelEstimate:number|null;modelUnavailableReason:string|null;externalUrl:string|null};
type LiveSearchResult = {status:string;provider:string;checkedAt:string;options:LiveFlight[];availabilityNote:string};
function LiveFlightSearch({query,config}:{query:Query;config:Config}){
  const [path,setPath]=useState<string|null>(null);const [attempt,retry]=useState(0);const [sort,setSort]=useState<'fare'|'departure'>('fare');const [nonStop,setNonStop]=useState(false);
  const params={origin:query.origin,destination:query.destination,departure:query.departure,cabin:query.cabin,adults:query.adults,non_stop:String(nonStop),currency:'INR'};
  const result=useResource<LiveSearchResult>(path,attempt);
  const historical=query.searched===config.researchDate;
  const options=[...(result.data?.options??[])].sort((a,b)=>sort==='fare'?a.fare-b.fare:a.departureAt.localeCompare(b.departureAt));
  return <section className={s.panel} aria-labelledby="live-flight-title">
    <div className={s.panelHeading}><h2 id="live-flight-title">Live flight discovery</h2><small>Separate from historical model estimates</small></div>
    {historical?<Status>Live availability is not queried during a historical replay.</Status>:<>
      <p>Search current provider availability for {query.origin} → {query.destination} on {shortDate(query.departure)}. IARA does not sell tickets or manage reservations.</p>
      <div className={s.actions}><button type="button" onClick={()=>{setPath(url('flights/search',params));retry(value=>value+1);}}>Search live flights</button><a href={googleFlightsLink(query)} target="_blank" rel="noreferrer">View flights externally</a></div>
      <label><input type="checkbox" checked={nonStop} onChange={event=>setNonStop(event.target.checked)}/> Nonstop only</label>
      <small>You will leave IARA. External services control their own prices, availability and transactions.</small>
      {result.path===path&&path&&result.error&&<Status error={'Live flight search unavailable. '+result.error}>Search did not return live flights.</Status>}
      {result.path===path&&path&&result.error&&<button type="button" onClick={()=>retry(value=>value+1)}>Retry live search</button>}
      {result.path===path&&path&&!result.error&&!result.data&&<Status>Searching live flights…</Status>}
      {result.path===path&&path&&result.data&&<>
        <p><FareBadge kind="verified"/> Live results from {result.data.provider} · checked {new Date(result.data.checkedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>
        {result.data.options.length>0&&<label>Sort live options<Select value={sort} onChange={event=>setSort(event.target.value as 'fare'|'departure')}><option value="fare">Lowest fare</option><option value="departure">Earliest departure</option></Select></label>}
        {!result.data.options.length?<Status>No matching live flights were returned.</Status>:<ul className={s.options}>{options.map((item,index)=>{
          const difference=item.modelEstimate===null?null:item.modelEstimate-item.fare;
          return <li key={item.airline+'|'+item.flightNumber+'|'+item.departureAt+'|'+index}><div><strong>{item.airline}{item.flightNumber?' · '+item.flightNumber:''}</strong><small>{new Date(item.departureAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})} → {new Date(item.arrivalAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})} IST</small><small>{Math.floor(item.durationMinutes/60)} h {item.durationMinutes%60} min · {item.stops===0?'Nonstop':item.stops+' stop(s)'} · {item.cabin}{item.baggage?' · '+item.baggage:''}</small><small>Live fare for {query.adults} {query.adults==='1'?'adult':'adults'} · {result.data!.provider}</small></div><div><strong>{money(item.fare)}</strong>{item.modelEstimate!==null?<small>Model estimate {money(item.modelEstimate)} · estimate minus live fare {money(difference!)}</small>:<small>{item.modelUnavailableReason??'Model estimate unavailable for these inputs.'}</small>}{item.externalUrl&&<a href={item.externalUrl} target="_blank" rel="noopener noreferrer">View flights externally</a>}</div></li>;
        })}</ul>}
        <small>{result.data.availabilityNote}</small>
      </>}
    </>}
  </section>;
}

function Home({config,query,change,submitted,submit,selected,select}:SelectionProps & {config:Config;query:Query;change:(value:Query)=>void;submitted:Query|null;submit:(value:Query)=>void}){
  const [weeks]=useState(()=>new Map<string,Fares>());
  const [weekAttempt,retryWeek]=useState(0);
  const [dayAttempt,retryDay]=useState(0);
  let weekPath:string|null=null;
  if(submitted){
    const monday=addDays(submitted.departure,-((new Date(submitted.departure).getUTCDay()+6)%7));
    const firstSupported=addDays(submitted.searched,1);
    weekPath=url('fares',{...fareParams(submitted),departure:monday<firstSupported?firstSupported:monday,view:'week'});
  }
  const week=useResource<Fares>(weekPath,weekAttempt,weeks);
  const day=useResource<Fares>(submitted?url('fares',fareParams(submitted)):null,dayAttempt);
  const days=week.data?.days??[];
  const prices=days.flatMap(item=>item.fare===null?[]:[item.fare]);
  const lowest=Math.min(...prices);
  const options=day.data?.options??[];
  function row(option:Option,index:number){
    return <li key={option.optionId}><button aria-pressed={selected?.optionId===option.optionId} onClick={()=>select(option)}><OptionText option={option}/></button>{options.length>1 && (index===0?<small>Lowest estimate</small>:index===options.length-1?<small>Highest estimate</small>:null)}</li>;
  }
  return <main className={s.dayMain}><HeroSlideshow><div className={s.heroText}><p className={s.heroEyebrow}>IARA · AIRFARE RESEARCH</p><h1>Find smarter flights.<br/>Understand better fares.</h1><p>Predict airfare, explore airline trends and make informed travel decisions.</p></div></HeroSlideshow>
    <div className={s.dayContent}><SearchCard query={query} config={config} change={change} submit={()=>submit(query)}/>
      <section className={s.nearby} aria-labelledby="nearby-title"><h2 id="nearby-title">Compare nearby dates</h2>
        <p>{submitted?'Lowest model estimate per departure date':'Estimate fares to compare departure dates for your journey.'}</p>
        {submitted && (week.error?<div role="alert">{week.error} <button onClick={()=>retryWeek(n=>n+1)}>Retry nearby dates</button></div>:!week.data?<Status>Loading nearby dates…</Status>:
          <div className={s.dateStrip}>{days.map(item=><button key={item.date} disabled={item.fare===null} aria-pressed={item.date===submitted.departure}
            onClick={()=>{const next={...submitted,departure:item.date};change(next);submit(next);}}>
            <span>{shortDate(item.date)}</span><strong>{item.fare===null?'No estimate':money(item.fare)}</strong>
            {prices.length>1 && item.fare===lowest && <small>Weekly low</small>}
          </button>)}</div>)}
      </section>
      <section className={s.homeResults} aria-label="Fare results">
        <p className={s.srOnly} role="status">{submitted && day.data ? options.length+' reference options for '+shortDate(submitted.departure):''}</p>
        {submitted && (day.error?<div role="alert">{day.error} <button onClick={()=>retryDay(n=>n+1)}>Retry day</button></div>:!day.data?<Status>Estimating fares…</Status>:<Card className={s.lightPanel}>
          <h2>{submitted.origin} → {submitted.destination}</h2><p>{new Date(submitted.departure).toLocaleDateString('en-IN',{dateStyle:'full',timeZone:'UTC'})} · {submitted.cabin}</p>
          <p>Historical reference options with no booking availability. The saved fare model uses its archived fare basis; passenger count is not a model input.</p>
          {!options.length?<Status>No historical options for this departure. Choose another date.</Status>:<ol className={s.ranked}>{options.slice(0,3).map(row)}</ol>}
          {options.length>3 && <details key={submitted.departure} open={selected && options.slice(3).some(o=>o.optionId===selected.optionId)?true:undefined}><summary>Show all {options.length} options</summary><ol start={4} className={s.ranked}>{options.slice(3).map((option,i)=>row(option,i+3))}</ol></details>}
          {selected && <a href="/explain" onClick={()=>select(selected)}>Explain my fare</a>}
        </Card>)}
      </section>
      {submitted&&<LiveFlightSearch query={submitted} config={config}/>}
      <div className={s.footer}>{modelName}<a href="/research#evaluation">How accurate are these estimates?</a></div>
      <HomeInsights query={query} cities={config.cities} cabins={config.cabins}/>
    </div></main>;
}

function Research({config}:{config:Config}){
  const [partition,setPartition]=useState('interpolation');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [random,setRandom]=useState<Example|null>(null);
  const [randomLoading,setRandomLoading]=useState(false);
  const [picked,setPicked]=useState<number>();
  const [revealed,setRevealed]=useState<Reveal>();
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const list=useResource<Example[]>(url('examples',{partition,query:filter}));
  const example=random??list.data?.find(item=>item.id===picked)??list.data?.[0];
  const metric=config.metrics.find(item=>item.partition===partition);
  const clear=()=>{setError('');setRevealed(undefined);};
  async function chooseRandom(){
    clear();setRandomLoading(true);
    try{const rows=await request<Example[]>(url('examples',{partition,query:filter,random:'true'}));setRandom(rows[0]??null);}
    catch(e){setError((e as Error).message);}finally{setRandomLoading(false);}
  }
  async function reveal(){
    if(!example)return;
    clear();setPending(true);
    try{setRevealed(await request<Reveal>(url('examples/'+example.id+'/reveal',{partition}),undefined,'POST'));}
    catch(e){setError((e as Error).message);}finally{setPending(false);}
  }
  return <main className={s.nightMain}>
    <div className={s.title}><div className={s.titleIcon}><FlaskConical size={33}/></div><div><h1>Test the model</h1><p>Held-out dataset · {modelName}</p></div></div>
    <section className={s.panel}><h2>Flight details</h2>
      <fieldset className={s.exampleControls} disabled={pending||randomLoading}>
        <label>Evaluation partition<Select value={partition} onChange={e=>{setPartition(e.target.value);setPicked(undefined);setRandom(null);clear();}}><option value="interpolation">Interpolation · 1–40 days</option><option value="extrapolation">Extrapolation · 41–50 days</option></Select></label>
        <form className={s.filter} onSubmit={e=>{e.preventDefault();setFilter(query);setPicked(undefined);setRandom(null);clear();}}><label>Find an example<Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Row ID, city or flight code"/></label><button type="submit" aria-label="Find examples"><SearchIcon size={19}/></button></form>
        <label>Held-out example<Select value={random?'random':example?.id??''} onChange={e=>{setRandom(null);setPicked(Number(e.target.value));clear();}}>{random&&<option value="random">Random · #{random.id} · {random.flight}</option>}{!list.data?.length&&<option value="">{list.data?'No matching examples':'Loading examples…'}</option>}{list.data?.map(item=><option key={item.id} value={item.id}>#{item.id} · {item.flight} · {item.origin} to {item.destination}</option>)}</Select></label>
        <button type="button" onClick={chooseRandom}><Dice5 size={18}/>{randomLoading?'Choosing…':'Random example'}</button>
      </fieldset>
      {example&&<div className={s.exampleInfo}><strong><Plane size={18}/> {example.origin} <ArrowRight size={16}/> {example.destination}</strong><span>{example.airline} · {example.flight} · {example.cabin}</span><small>{shortDate(example.departure)} {example.departure.slice(0,4)} · {example.days} {example.days===1?"day":"days"} ahead · {example.duration} h</small></div>}
      <Button type="button" className={s.primary} disabled={!example||pending||randomLoading} onClick={reveal}>{pending?'Predicting…':'Predict and reveal'}</Button>
      {(list.error||error)&&<Status error={error||list.error}>Unable to load examples.</Status>}
    </section>
    {revealed&&<section className={s.panel} aria-live="polite"><div className={s.resultRow}><span><Layers size={21}/> Predicted fare</span><strong className={s.accent}>{money(revealed.prediction)}</strong></div><div className={s.resultRow}><span><Ticket size={21}/> Recorded dataset fare</span><strong>{money(revealed.recorded)}</strong></div><p className={s.difference}>{revealed.difference===0?'Estimate matched the recorded fare':money(Math.abs(revealed.difference))+(revealed.difference>0?' above':' below')+' the recorded fare'}</p><small>{modelName} · Held-out {partition} · Example #{example?.id}</small></section>}
    {metric&&<section className={s.metricPanel}><div><small>Full {partition} MAE</small><strong>{money(metric.MAE)}</strong></div><div><small>Held-out examples</small><strong>{metric.records.toLocaleString('en-IN')}</strong></div></section>}
    <div className={s.researchDetails}>
      <Disclosure heading={<><Database size={21}/> Dataset coverage</>}><p>The original India dataset was observed on 15 January 2023. The reconstructed Stage 3 dataset contains 445,366 records. The app catalog uses in-range validation, calibration, and interpolation records across {config.cities.length} cities and {config.cabins.length} cabins.</p></Disclosure>
      <Disclosure heading={<><SlidersHorizontal size={21}/> Model inputs</>}><p>{config.features.join(', ')}. The saved pipeline one-hot encodes categories with unknown-category handling and passes numeric features through. The Random Forest outputs fares directly in INR.</p></Disclosure>
      <details id="evaluation" open={location.hash==='#evaluation'?true:undefined}><summary><ChartNoAxesColumnIncreasing size={21}/> Evaluation results</summary><Table className={s.metricTable} label="Held-out evaluation metrics"><thead><tr><th>Held-out set</th><th>Rows</th><th>MAE</th><th>RMSE</th><th>R²</th><th>MAPE</th></tr></thead><tbody>{config.metrics.map(item=><tr key={item.partition}><th>{item.partition}</th><td>{item.records.toLocaleString('en-IN')}</td><td>{money(item.MAE)}</td><td>{money(item.RMSE)}</td><td>{item.R2.toFixed(3)}</td><td>{item.MAPE_pct.toFixed(2)}%</td></tr>)}</tbody></Table></details>
      <details id="findings"><summary><FlaskConical size={21}/> Findings</summary><p>In the same Stage 3 run, adding duration and airline to the five search-level features reduced interpolation MAE from {money(5435.991698275155)} to {money(3786.9305272879296)}. The group-disjoint evaluation is retrospective and based on one observation date. Differences between dates in Explore are model estimates using the same search date, route and cabin.</p></details>
    </div>
  </main>;
}
const airports:Record<string,[string,number,number]>={Ahmedabad:['AMD',126,149],Bangalore:['BLR',173,253],Chennai:['MAA',202,252],Delhi:['DEL',161,102],Hyderabad:['HYD',183,213],Kolkata:['CCU',275,153],Mumbai:['BOM',130,190]};
function RouteMap({query}:{query:Query}){
  const [active,setActive]=useState<'origin'|'destination'|null>(null);
  const from=airports[query.origin],to=airports[query.destination];
  return <div className={s.map}><svg viewBox="0 0 390 310" aria-label="Map of the selected route across India" role="group">
      <defs><pattern id="map-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#82bdff" strokeWidth=".4" opacity=".3"/></pattern><linearGradient id="land" x2="0" y2="1"><stop stopColor="#194b79"/><stop offset="1" stopColor="#102644"/></linearGradient></defs>
      <rect width="390" height="310" fill="url(#map-grid)"/>
      <path className={s.land} d="M146 21 156 30 171 25 185 39 178 50 195 62 187 74 205 85 218 81 229 96 251 101 254 117 271 125 291 125 306 116 310 101 332 95 344 79 362 77 375 88 365 101 347 108 348 122 329 128 323 151 313 145 309 131 295 135 284 128 281 152 271 166 252 167 245 180 228 187 222 203 205 215 201 238 194 251 191 275 178 291 167 283 157 266 154 251 142 239 138 216 130 204 127 182 116 163 101 165 90 157 91 149 76 141 88 132 111 132 110 117 122 104 128 87 147 75 149 59 137 45 138 32Z"/>
      <path className={s.boundaries} d="M149 59 165 64 186 74 M147 75 163 90 205 85 M111 132 143 123 160 101 177 112 195 112 218 98 M126 149 160 145 165 128 177 112 M130 182 170 178 184 155 160 145 M143 214 174 209 203 218 M154 251 173 245 199 246 M173 245 174 209 170 178 M203 218 201 189 221 178 228 187 M221 178 212 156 226 142 271 150 M212 156 184 155 190 136 195 112 M250 102 240 125 226 142 M291 125 313 121 332 110 348 122"/>
      {from&&to&&<path className={s.arc} d={'M '+from[1]+' '+from[2]+' Q '+((from[1]+to[1])/2-30)+' '+((from[2]+to[2])/2-23)+' '+to[1]+' '+to[2]}/>}
      {(['origin','destination'] as const).map(key=>{const point=airports[query[key]];if(!point)return null;const [,x,y]=point;return <g key={key} role="button" tabIndex={0} aria-label={query[key]+' airport'} onClick={()=>setActive(key)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive(key);}}} className={s.marker}>
        <circle cx={x} cy={y} r="12" className={s.halo}/><circle cx={x} cy={y} r="4.5"/><rect x={x+8} y={y-11} width={query[key].length*7+13} height="21" rx="5"/><text x={x+14} y={y+4}>{query[key]}</text></g>;})}
    </svg>{active&&<button className={s.mapNote} onClick={()=>setActive(null)}><MapPin size={15}/>{active==='origin'?'Origin':'Destination'} · {query[active]} ({airports[query[active]][0]}) <span aria-hidden="true">×</span></button>}</div>;
}

function Explore({query,change,historical,selected,select}:SelectionProps & {historical:boolean;query:Query;change:(query:Query)=>void}){
  const [view,setView]=useState<View>('day');
  const [mode,setMode]=useState<'route'|'flight'>(selected?'flight':'route');

  const result=useResource<Fares>(url('fares',{...fareParams(query),view}));
  const options=result.data?.options??[];
  const index=mode==='flight'&&selected?options.findIndex(o=>o.optionId===selected.optionId):0;
  const option=options[index];
  const quote=useResource<Quote|null>(option&&!historical?url('observation',{...fareParams(query),option:String(index)}):null);
  const flightLink=googleFlightsLink(query);
  const max=Math.max(1,...(result.data?.days.map(day=>day.fare??0)??[]));
  return <main className={s.nightMain}>
    <div className={s.title}><div className={s.titleIcon}><MapPin size={30}/></div><div><h1>Explore fares</h1><p>{query.origin} <ArrowRight size={15}/> {query.destination} · {query.cabin}</p></div></div>
    <div className={s.exploreGrid}>
      <section className={s.panel}><div className={s.segment} aria-label="Exploration mode"><button aria-pressed={mode==='route'} onClick={()=>setMode('route')}><Plane size={16}/>Route</button><button aria-pressed={mode==='flight'} onClick={()=>setMode('flight')}><Ticket size={16}/>{options.length>0&&options.every(item=>!item.flight)?'Airline':'Flight'}</button></div>
        <RouteMap query={query}/>
        <p className={s.muted}><FareBadge kind="historical"/> · Search date {shortDate(query.searched)} {query.searched.slice(0,4)}</p>
      </section>
      <div className={s.exploreStack}>
        <section className={s.panel}><div className={s.panelHeading}><h2>Price comparison</h2><small>{shortDate(query.departure)}</small></div>
          {result.error||!result.data?<Status error={result.error}>Loading fare estimates…</Status>:!option?<Status>No reference options for this departure date.</Status>:<>
            <div className={s.compare}><div><FareBadge kind="estimate"/><strong>{money(option.fare)}</strong><small>{mode==='route'?'Lowest for this route':option.airline+(option.flight?' · '+option.flight:'')}</small></div><div><span><span className={s.google}>G</span> Google Flights</span><strong aria-label="Observed Google Flights fare">{quote.data?money(quote.data.fare):''}</strong>{quote.data?<small><FareBadge kind="verified"/> {quote.data.source} · {new Date(quote.data.observedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</small>:historical?<small>Historical search · no archived quote</small>:<><a href={flightLink} target="_blank" rel="noreferrer">View flights externally</a><small>You will leave IARA; external services control prices, availability and transactions.</small></>}</div></div>
            <a href="/explain" onClick={()=>select(option)}>Explain my fare</a>
            {quote.data&&<p>Estimate minus observed fare <strong>{money(option.fare-quote.data.fare)}</strong></p>}
          </>}
        </section>
        <section className={s.panel}>
          <div className={s.segment} aria-label="Calendar view">{(['day','week','month'] as const).map(item=><button key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}</div>
          <div className={s.panelHeading}><h2>{view==='day'?'Departure date fares':'Lowest fare by departure date'}</h2>{result.data&&<small>{result.data.daysLeft} {result.data.daysLeft===1?"day":"days"} ahead</small>}</div>
          {view!=='day'&&result.data&&<div className={s.calendar} aria-label="Departure dates">{result.data.days.map(day=><button key={day.date} aria-pressed={day.date===query.departure} onClick={()=>{change({...query,departure:day.date});}}><span>{day.fare===null?'—':money(day.fare)}</span><i style={{height:(day.fare===null?4:Math.max(9,day.fare/max*54))+'px'}}/><small>{shortDate(day.date)}</small></button>)}</div>}
          {options.length>0&&<details key={query.departure+mode+view} open><summary>{options.length} reference options for {shortDate(query.departure)}</summary><OptionList options={options} choose={mode==='flight'?(position)=>select(options[position]):undefined} selected={index}/></details>}
          {view!=='day'&&!result.data&&!result.error&&<Status>Loading departure dates…</Status>}
        </section>
      </div>
    </div>
    <div className={s.footer}><a href="/research">Research findings and model evaluation</a><a href="/">Edit your search</a></div>
  </main>;
}

function App(){
  const {route,follow}=useRoute();
  const [attempt,retry]=useState(0);
  const [online,setOnline]=useState(navigator.onLine);
  useEffect(()=>{
    const update=()=>{setOnline(navigator.onLine);if(navigator.onLine)retry(i=>i+1);};
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  const page=route.path;
  const config=useResource<Config>(page==='missing'||page==='/research/paper'?null:'/api/config',attempt);
  const watchMode=useResource<PublicMode>(page==='/explain'||page==='/watches'?'/api/public-mode':null,attempt);
  const watchAvailability:WatchAvailability=watchMode.data
    ? watchMode.data.personalWatchesAvailable?'available':'public'
    : watchMode.error?'unknown':'checking';
  const [selection,setSelection]=useState<{option:Option;from:'home'|'explore'}>();
  const [draft,setDraft]=useState<Query|null>(null);
  const [submitted,setSubmitted]=useState<Query|null>(null);
  const initial:Query|null=config.data?{origin:'Delhi',destination:'Mumbai',cabin:'Economy',searched:config.data.today,departure:config.data.defaultDeparture,adults:'1'}:null;
  const query=draft??initial;
  const search=submitted??query;
  return <div onClick={follow} className={page==='/'?s.day:s.night}><Header route={route}/>
    {page.startsWith('/research')&&<ResearchNav paper={page==='/research/paper'}/>}
    {!online&&<p role="status">You are offline. Reconnect to load new fares.</p>}
    <Content route={route} ready={!!config.data||!!config.error||page==='missing'||page==='/research/paper'}>
    {page==='missing'?<Missing/>:page==='/research/paper'?<Paper/>:!config.data||!query||!search?<main className={s.nightMain}><Status error={config.error}>Loading research data…</Status>{config.error&&<button onClick={()=>retry(i=>i+1)}>Retry connection</button>}</main>:
      page==='/watches'?<Watches option={selection?.option} query={search} availability={watchAvailability} retry={()=>retry(i=>i+1)}/>:page==='/explain'?<Explain option={selection?.option} query={search} from={selection?.from??'home'} horizon={config.data.horizon} watchAvailability={watchAvailability}/>:page==='/'?<Home selected={selection?.option} select={option=>setSelection({option,from:'home'})} config={config.data} query={query} change={value=>{setSelection(undefined);setDraft(value);setSubmitted(null);}} submitted={submitted} submit={setSubmitted}/>:
      page==='/research'?<Research config={config.data}/>:<Explore selected={selection?.option} select={option=>setSelection({option,from:'explore'})} historical={search.searched===config.data.researchDate} query={search} change={value=>{setSelection(undefined);setDraft(value);setSubmitted(value);}}/>}
    </Content><Footer/>
  </div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
