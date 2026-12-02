import {useEffect,useState} from 'react';
import {money,addDays,type Query,type Option} from './journey';
import Breakdown from './Breakdown';
import Direction from './Direction';
import ResearchArtifacts from './ResearchArtifacts';
import s from './app.module.css';

type Scenario = {date:string; days:number; fare:number};
type Result = {original:Scenario; comparison:Scenario; difference:number};
type Props = {query:Query; option?:Option; from:'home'|'explore'; horizon:number; watchAvailability:'checking'|'available'|'public'|'unknown'};

export default function Explain({query,option,from,horizon,watchAvailability}:Props){
  const first=query.departure && addDays(query.departure,-horizon);
  const last=query.departure && addDays(query.departure,-1);
  const [date,setDate]=useState(query.searched);
  const [state,setState]=useState<{key:string;result?:Result;error?:string}>();
  const valid=date>=first && date<=last;
  const body=option && valid ? JSON.stringify({origin:query.origin,destination:query.destination,cabin:query.cabin,searched:query.searched,departure:query.departure,option_id:option.optionId,comparison_date:date}) : '';
  useEffect(()=>{
    if(!body)return;
    const controller=new AbortController();
    async function load(){
      try{
        const response=await fetch('/api/explanations/booking-time',{
          method:'POST',headers:{'Content-Type':'application/json'},body,signal:controller.signal
        });
        const data=await response.json();
        if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Could not calculate the comparison.');
        if(!controller.signal.aborted)setState({key:body,result:data});
      }catch(error){
        if(!controller.signal.aborted)setState({key:body,error:error instanceof Error?error.message:'Comparison unavailable.'});
      }
    }
    void load();
    return ()=>controller.abort();
  },[body]);
  const current=state?.key===body?state:undefined;
  const result=current?.result;
  return <main className={s.nightMain}><div className={s.title}><h1>Explain my fare</h1></div>
    {option?<section className={s.panel}><h2>Model what-if</h2>
      <p>This comparison shows how the historical fare model responds to booking time for your selected flight.</p>
      <div className={s.exampleInfo}><strong>{query.origin} → {query.destination}</strong><span>{option.airline} · {option.flight??'Airline reference'} · {query.cabin}</span>
        <small>Departure {query.departure} · {option.duration} h · Historical reference {option.referenceDate}</small></div>
      <p>Original booking date <strong>{query.searched}</strong></p>
      <div className={s.exampleControls}><label>Comparison booking date<input type="date" value={date} min={first} max={last} onChange={e=>setDate(e.target.value)}/></label></div>
      <div aria-live="polite">{!valid?<p role="alert">Choose a booking date between {first} and {last}.</p>:current?.error?<p role="alert">{current.error}</p>:result?<div>
        <p>Original estimate ({result.original.days} {result.original.days===1?'day':'days'} ahead) <strong>{money(result.original.fare)}</strong></p>
        <p>Comparison estimate ({result.comparison.days} {result.comparison.days===1?'day':'days'} ahead) <strong>{money(result.comparison.fare)}</strong></p>
        <p>{money(Math.abs(result.difference))===money(0)?'Difference '+money(0)+' · Same to the displayed precision.':
          (result.difference>0?'+':'−')+money(Math.abs(result.difference))+' · '+(result.difference>0?'Higher':'Lower')+' than the original estimate.'}</p>
      </div>:<p role="status">Calculating estimates…</p>}</div>
    {result&&<Breakdown key={body} body={body} date={date} departure={query.departure} flight={option.flight??option.airline} fare={result.comparison.fare}/>}
      <Direction/><p>No comparable observed fare linked to this reference option.</p>
      {watchAvailability==='available'?<a href="#watches">Create or manage a fare watch</a>:<p>Personal fare notifications are unavailable in this public demo. No alerts are being monitored.</p>}
    <ResearchArtifacts/></section>:<p>Select a historical reference option to compare booking dates.</p>}
    <a href={'#'+from}>{option?'Back to '+(from==='home'?'Home':'Explore'):'Back to fare search'}</a>
  </main>;
}

