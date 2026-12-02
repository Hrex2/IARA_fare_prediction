import {useState} from 'react';
import {money} from './journey';

const labels:Record<string,string>={Class:'Cabin',Source:'Origin',Destination:'Destination',Days_left:'Days before departure',Journey_day:'Departure weekday',Duration_in_hours:'Duration',Airline:'Airline'};
const signed=(n:number)=>(n>=0?'+':'−')+money(Math.abs(n));
type Method='shap'|'lime';
type Analysis={fare:number;reference:number;contributions:Record<string,number>;estimate:number;difference:number;score:number;adequate:boolean;reason:string;factors:[string,number][]};
function MethodResult({method,body}:{method:Method;body:string}){
  const [data,setData]=useState<Analysis>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function run(){
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/explanations/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body});
      if(!response.ok)throw new Error('Explanation unavailable. You can retry.');
      setData(await response.json());
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section><button disabled={busy} onClick={run}>{method==='shap'?'Show SHAP breakdown':'Explain locally with LIME'}</button>
    <div aria-live="polite">{busy?'Calculating…':error||(!data?null:method==='shap'?<>
      <p>Reference fare {money(data.reference)} · training journeys weighted by their paths through the fitted trees.</p>
      <ul>{Object.entries(data.contributions).map(([key,value])=><li key={key}>{labels[key]} {signed(value)}</li>)}</ul><strong>Final estimate {money(data.fare)}</strong>
    </>:<>{data.score!==undefined&&<><p>LIME estimate {money(data.estimate)} · difference from model {signed(data.difference)}</p>
      <p>Local fit score {data.score.toFixed(3)}. A score near 1 means the approximation closely follows the forest on nearby journeys held out from the local fit.</p></>}
      {data.adequate?<><p>Strongest factors relative to the weighted neighborhood average</p><ul>{data.factors.map(([key,value])=><li key={key}>{labels[key]} {signed(value)}</li>)}</ul></>:<p>{data.reason}</p>}</>)}</div>
  </section>;
}
export default function Breakdown({body,date,departure,flight,fare}:{body:string;date:string;departure:string;flight:string;fare:number}){
  return <section><h2>Explain this estimate</h2><p>{flight} · Booking {date} · Departure {departure} · {money(fare)}</p>
    <MethodResult method="shap" body={body}/><MethodResult method="lime" body={body}/></section>;
}
