import {useCallback,useEffect,useState} from 'react';
import {money,type Option,type Query} from './journey';
import s from './app.module.css';
type Watch={id:number;state:string;kind:string;criteria:{flight:string};fixed_search_id:string|null;first_date:string;last_date:string;deadline:string;timezone:string;target_minor:number|null};
type Delivery={watch_id:number;type:string;quote:{flight:string;departure_date:string;amount_minor:number}|null;last_success_at:string|null;deadline:string};
type History={observation:{flight:string;date:string;amount:number;source:string;observed_at:string}|null;latest_attempt:{status:string;checked_at:string}|null};
async function api<T>(path:string,init?:RequestInit):Promise<T>{
  const response=await fetch('/api/'+path,init);
  if(!response.ok){const detail=(await response.json().catch(()=>({}))).detail;throw new Error(typeof detail==='string'?detail:'Could not load local demo data. Check the SQLite migration.');}
  return response.json();
}
const localTime=(stamp:string,zone:string)=>new Date(stamp).toLocaleString('en-IN',{timeZone:zone})+' '+zone;
export default function Watches({option,query,availability,retry}:{option?:Option;query:Query;availability:'checking'|'available'|'public'|'unknown';retry:()=>void}){
  const [demo,setDemo]=useState(false),[kind,setKind]=useState('target'),[range,setRange]=useState(false);
  const [amount,setAmount]=useState('4500'),[first,setFirst]=useState('2026-12-04'),[last,setLast]=useState('2026-12-05');
  const [deadline,setDeadline]=useState('2026-12-01T18:00'),[busy,setBusy]=useState(false);
  const [watches,setWatches]=useState<Watch[]>([]),[events,setEvents]=useState<Delivery[]>([]);
  const [history,setHistory]=useState<History>(),[status,setStatus]=useState('');
  const refresh=useCallback(async()=>{
    const [list,deliveries,observed]=await Promise.all([api<Watch[]>('watches'),api<Delivery[]>('watches/deliveries'),api<History>('observations/latest?search_id=dec04-del-bom&dataset=fixture')]);
    setWatches(list);setEvents(deliveries);setHistory(observed);
  },[]);
  useEffect(()=>{if(availability==='available')refresh().catch(e=>setStatus(e.message));},[refresh,availability]);
  async function change(path:string,init:RequestInit,message:string){
    setBusy(true);
    try{await api(path,init);await refresh();setStatus(message);}
    catch(e){setStatus((e as Error).message);}finally{setBusy(false);}
  }
  const quote=history?.observation;
  if(availability==='checking')return <main className={s.nightMain}><h1>Fare watches</h1><section className={s.panel}><p role="status">Checking demo capabilities…</p></section></main>;
  if(availability==='unknown')return <main className={s.nightMain}><h1>Fare watches</h1><section className={s.panel}><h2>Unavailable</h2><p role="alert">Watch availability could not be verified. No personal alerts are being monitored.</p><button onClick={retry}>Retry</button></section></main>;
  if(availability==='public')return <main className={s.nightMain}><h1>Fare watches</h1><section className={s.panel}><h2>Unavailable in the public demo</h2><p>Personal fare watches are disabled. This demo does not create or manage personal alerts, and no notifications are being monitored or delivered.</p><p>Historical estimates and archived reference fares remain available for research.</p></section></main>;
  return <main className={s.nightMain}><h1>Fare watches</h1><section className={s.panel}>
    <p>Fixture demo · notifications are delivered to the local test sink.</p>
    {option&&<p>Selected reference {option.flight??option.airline} · {query.origin} → {query.destination} · {query.departure}. No comparable observation is linked to this archived option. <a href="#explain">Return to selected fare</a></p>}
    {!demo?<button onClick={()=>setDemo(true)}>Use AI805 fixture</button>:<>
      <h2>AI805 fixture · Delhi → Mumbai</h2><p>Economy · Departs 4 December 2026</p>
      <h3>Observed fare</h3>{quote?<p>{money(quote.amount)} · {quote.flight} · {quote.date} · {quote.source} · {localTime(quote.observed_at,'Asia/Kolkata')} · Fixture</p>:<p>No successful comparable observation.</p>}
      {history?.latest_attempt&&<p>Latest check {history.latest_attempt.status} · {localTime(history.latest_attempt.checked_at,'Asia/Kolkata')}</p>}
      <form className={s.watchForm} onSubmit={e=>{e.preventDefault();
        const [whole,part='']=amount.split('.');
        void change('watches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          search_id:'dec04-del-bom',kind,deadline:deadline+':00+05:30',timezone:'Asia/Kolkata',
          ...(range?{first_date:first,last_date:last}:{}),...(kind==='target'?{target_minor:Number(whole)*100+Number(part.padEnd(2,'0'))}:{})
        })},'Watch created.');
      }}>
      <label>Watch condition<select value={kind} onChange={e=>setKind(e.target.value)}><option value="target">At or below a target</option><option value="drop">Strict drop from starting observation</option><option value="reminder">Date-only reminder</option></select></label>
      {kind==='target'&&<label>Target price (₹)<input inputMode="decimal" required pattern="[0-9]+([.][0-9]{1,2})?" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
      {kind==='drop'&&<p>The watch waits for a comparable starting observation, then checks for a strictly lower fare.</p>}
      <label><input type="checkbox" checked={range} onChange={e=>setRange(e.target.checked)}/> Flexible departure dates for this route</label>
      {range&&<><label>First departure<input type="date" required value={first} onChange={e=>setFirst(e.target.value)}/></label><label>Last departure<input type="date" required min={first} value={last} onChange={e=>setLast(e.target.value)}/></label></>}
      <label>Monitoring deadline (Asia/Kolkata)<input type="datetime-local" required value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
      <small>A qualifying fare available at the deadline takes priority over the reminder.</small>
      <button disabled={busy}>Create watch</button></form></>}
    </section><section className={s.panel}><h2>Manage watches</h2><button onClick={()=>refresh().catch(e=>setStatus(e.message))}>Refresh watches</button>
    {!watches.length&&<p>No watches yet.</p>}{watches.map(w=><article key={w.id}><h3>#{w.id} · {w.fixed_search_id?w.criteria.flight:'Flexible Delhi → Mumbai'} · {w.state}</h3>
      <p>{w.kind} {w.target_minor!==null&&money(w.target_minor/100)} · Departure {w.first_date}{w.last_date!==w.first_date?' through '+w.last_date:''}</p><p>Deadline {localTime(w.deadline,w.timezone)}</p>
      {['active','pending_baseline'].includes(w.state)&&<button disabled={busy} onClick={()=>change('watches/'+w.id,{method:'DELETE'},'Watch cancelled.')}>Cancel watch #{w.id}</button>}
      {events.filter(e=>e.watch_id===w.id).map(e=><p key={e.watch_id}>Local test sink · {e.quote?'Price alert · '+e.quote.flight+' · '+e.quote.departure_date+' · '+money(e.quote.amount_minor/100):'Book-by reminder · '+localTime(e.deadline,w.timezone)}{e.last_success_at?' · Last observed '+localTime(e.last_success_at,w.timezone):''}</p>)}
    </article>)}</section><p role="status">{status}</p></main>;
}
