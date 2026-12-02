import {useEffect,useMemo,useState} from 'react';
import {ChevronDown,ChartNoAxesColumnIncreasing} from 'lucide-react';
import {money} from './journey';
import s from './app.module.css';

type Point={daysLeft:number;meanFare:number;medianFare:number;count:number};
type Series={airline:string;label:string;points:Point[]};
type Data={observationDate:string;currency:'INR';partition:string;daysRange:{minDays:number;maxDays:number};filters:{source:string;destination:string;cabin:string;airline:string|null};airlines:string[];series:Series[];unavailableReason:string|null;note:string};
type Filters={source:string;destination:string;cabin:string;airline:string};
const leadRanges={
  interpolation:{all:[1,40],near:[1,7],middle:[8,20],far:[21,40]},
  extrapolation:{all:[41,50],near:[41,45],far:[46,50]}
} as const;
type Partition=keyof typeof leadRanges;
type Range=keyof typeof leadRanges.interpolation | keyof typeof leadRanges.extrapolation;

export default function HomeInsights({query,cities,cabins}:{query:{origin:string;destination:string;cabin:string};cities:string[];cabins:string[]}){
  const [open,setOpen]=useState(false);
  const [partition,setPartition]=useState<Partition>('interpolation');
  const [range,setRange]=useState<Range>('all');
  const [filters,setFilters]=useState<Filters>({source:query.origin,destination:query.destination,cabin:query.cabin,airline:''});
  const [state,setState]=useState<{key:string;data?:Data;error?:string}>();
  useEffect(()=>setFilters(current=>({...current,source:query.origin,destination:query.destination,cabin:query.cabin,airline:''})),[query.origin,query.destination,query.cabin]);

  const bounds=leadRanges[partition][range as keyof typeof leadRanges[typeof partition]]??leadRanges[partition].all;
  const key=useMemo(()=>{
    const params=new URLSearchParams({source:filters.source,destination:filters.destination,cabin:filters.cabin,min_days:String(bounds[0]),max_days:String(bounds[1])});
    if(filters.airline)params.set('airline',filters.airline);
    return params.toString();
  },[filters,bounds]);

  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setState({key});
    fetch('/api/insights/airline-fares?'+key,{signal:controller.signal})
      .then(async response=>{if(!response.ok){const body=await response.json().catch(()=>null);throw new Error(body?.detail??'Airline insights are unavailable.');}return response.json() as Promise<Data>;})
      .then(data=>{if(!controller.signal.aborted)setState({key,data});})
      .catch(error=>{if(!controller.signal.aborted)setState({key,error:error.message});});
    return ()=>controller.abort();
  },[key,open]);

  const result=state?.key===key?state:undefined;
  const data=result?.data;
  const series=data?.series??[];
  const chosen=series.find(item=>item.airline===filters.airline)??(!filters.airline?series[0]:undefined);
  const points=chosen?.points??[];
  const chart=useMemo(()=>{
    if(!points.length)return null;
    const lo=bounds[0],hi=bounds[1],left=42,right=582,top=18,bottom=174;
    const fares=points.flatMap(point=>[point.meanFare,point.medianFare]);
    const min=Math.min(...fares),max=Math.max(...fares),span=max-min||1;
    const x=(day:number)=>left+(day-lo)/(hi-lo||1)*(right-left);
    const y=(fare:number)=>bottom-(fare-min)/span*(bottom-top);
    const path=(field:'meanFare'|'medianFare')=>points.map((point,index)=>`${index?'L':'M'} ${x(point.daysLeft)} ${y(point[field])}`).join(' ');
    return {left,right,top,bottom,min,max,path,x,y};
  },[points,bounds]);

  const setFilter=(name:keyof Filters,value:string)=>setFilters(current=>({...current,[name]:value,...(name!=='airline'?{airline:''}:{})}));
  function choosePartition(value:Partition){setPartition(value);setRange('all');setFilter('airline','');}
  const rangeOptions=Object.keys(leadRanges[partition]) as Range[];
  const labelForRange=(value:Range)=>{
    const [from,to]=leadRanges[partition][value as keyof typeof leadRanges[typeof partition]];
    return `${from}–${to} days`;
  };

  return <section className={s.insights} aria-labelledby="insights-title">
    <button className={s.insightsToggle} type="button" aria-expanded={open} aria-controls="airline-insights-panel" onClick={()=>setOpen(value=>!value)}>
      <span><ChartNoAxesColumnIncreasing size={22}/><span><strong>Explore airlines and price history</strong><small>Recorded archive fares · historical reference</small></span></span>
      <ChevronDown size={20} aria-hidden="true"/>
    </button>
    {open&&<div id="airline-insights-panel" className={s.insightsPanel}>
      <div className={s.insightsIntro}><h2 id="insights-title">Airline Insights</h2><p>Compare recorded archive fares by days left for one route and cabin.</p><p className={s.insightsNote}>Archived held-out data from a single observation date, not price tracking.</p></div>
      <div className={s.insightsFilters}>
        <label>From<select value={filters.source} onChange={event=>setFilter('source',event.target.value)}>{cities.map(city=><option key={city}>{city}</option>)}</select></label>
        <label>To<select value={filters.destination} onChange={event=>setFilter('destination',event.target.value)}>{cities.map(city=><option key={city}>{city}</option>)}</select></label>
        <label>Cabin<select value={filters.cabin} onChange={event=>setFilter('cabin',event.target.value)}>{cabins.map(cabin=><option key={cabin}>{cabin}</option>)}</select></label>
        <label>Archive range<select value={partition} onChange={event=>choosePartition(event.target.value as Partition)}><option value="interpolation">Held-out interpolation · 1–40 days</option><option value="extrapolation">Held-out extrapolation · 41–50 days</option></select></label>
        <label>Days before departure<select value={range} onChange={event=>setRange(event.target.value as Range)}>{rangeOptions.map(option=><option key={option} value={option}>{option==='all'?'All · ':''}{labelForRange(option)}</option>)}</select></label>
        {data&&<label>Airline<select value={filters.airline} onChange={event=>setFilter('airline',event.target.value)}><option value="">All airlines with data</option>{data.airlines.map(airline=><option key={airline}>{airline}</option>)}</select></label>}
      </div>
      {result?.error?<p className={s.insightsMessage} role="alert">{result.error}</p>:!data?<p className={s.insightsMessage} role="status">Loading recorded archive fares…</p>:<>
        <p className={s.insightsProvenance}><strong>{SERIES_LABEL}</strong><span>{data.partition} · {data.daysRange.minDays}–{data.daysRange.maxDays} days · INR · observed {data.observationDate}</span></p>
        {data.unavailableReason&&<p className={s.insightsMessage} role="status">{data.unavailableReason}</p>}
        <div className={s.insightsLayout}>
          <div className={s.airlineList} aria-label="Airlines with archive data"><h3>Airlines with data</h3>{data.airlines.map(airline=>{
            const available=series.some(item=>item.airline===airline);
            return <button key={airline} type="button" aria-pressed={filters.airline===airline||(!filters.airline&&chosen?.airline===airline)} onClick={()=>setFilter('airline',filters.airline===airline?'':airline)}>{airline}<small>{available?'Chart available':filters.airline?'Select to check':'Insufficient data'}</small></button>;
          })}</div>
          <div className={s.insightChart}>
            {chosen&&chart&&<>
              <h3>{chosen.airline} · {chosen.label}</h3>
              <div className={s.chartLegend}><span><i className={s.meanKey}/>Mean fare</span><span><i className={s.medianKey}/>Median fare</span></div>
              <div className={s.chartWrap}>
                <svg viewBox="0 0 600 240" role="img" aria-labelledby="fare-chart-title fare-chart-desc">
                  <title id="fare-chart-title">{chosen.airline} recorded fares by days before departure</title>
                  <desc id="fare-chart-desc">Vertical axis: fare in Indian rupees. Horizontal axis: days before departure. Mean and median recorded fares for {filters.source} to {filters.destination}, {filters.cabin}. Each point uses at least five archive records; each line has at least five lead-time points. The table lists every plotted value and record count.</desc>
                  <path d={chart.path('meanFare')} className={s.meanLine}/><path d={chart.path('medianFare')} className={s.medianLine}/>
                  {points.map(point=><g key={point.daysLeft}><circle cx={chart.x(point.daysLeft)} cy={chart.y(point.meanFare)} r="4" className={s.meanPoint}><title>{point.daysLeft} days · Mean {money(point.meanFare)} · {point.count} recorded fares</title></circle><circle cx={chart.x(point.daysLeft)} cy={chart.y(point.medianFare)} r="3" className={s.medianPoint}><title>{point.daysLeft} days · Median {money(point.medianFare)} · {point.count} recorded fares</title></circle></g>)}
                  <text x={chart.left} y="205">{bounds[0]} days left</text><text x={chart.right} y="205" textAnchor="end">{bounds[1]} days left</text>
                  <text x="10" y="25">{money(chart.max)}</text><text x="10" y="176">{money(chart.min)}</text>
                  <text x={chart.left} y="12">Fare · INR</text>
                  <text x="300" y="230" textAnchor="middle">Days before departure</text>
                </svg>
              </div>
              <DataTable points={points} airline={chosen.airline}/>
              <small className={s.insightsNote}>{data.note}</small>
            </>}
          </div>
        </div>
      </>}
    </div>}
  </section>;
}

const SERIES_LABEL='Recorded archive fares · Historical reference';
function DataTable({points,airline}:{points:Point[];airline:string}){
  return <div className={s.insightTable}><table><caption>{airline} recorded fare values · INR</caption><thead><tr><th>Days left</th><th>Mean fare</th><th>Median fare</th><th>Records</th></tr></thead><tbody>{points.map(point=><tr key={point.daysLeft}><th>{point.daysLeft}</th><td>{money(point.meanFare)}</td><td>{money(point.medianFare)}</td><td>{point.count}</td></tr>)}</tbody></table></div>;
}
