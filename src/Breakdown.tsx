import {useEffect, useRef, useState} from 'react';
import {api as run} from './api';
import {ComparisonBars, ContributionBars} from './Charts';
import {features, type Feature} from './features';
import {displayDate, money, signedMoney} from './journey';
import s from './app.module.css';

type Method = 'shap' | 'lime';
type Shap = {fare: number; reference: number; contributions: Record<Feature, number>};
type Lime = {
  fare: number;
  adequate: boolean;
  reason: string | null;
  estimate?: number;
  difference?: number;
  score?: number;
  neighbors?: number;
  factors: [Feature, number][];
};
type Analysis = Shap | Lime;

function ShapResult({data}: {data: Shap}) {
  return <div className={s.analysisResult}>
    <p>Starting fare (baseline) <strong>{money(data.reference)}</strong> <span className={s.note}>· based on the model’s training records</span></p>
    <ContributionBars label="Feature contributions in INR"
      rows={features.map(feature => ({label: feature.label, value: data.contributions[feature.name]}))}/>
    <p>Final estimate <strong>{money(data.fare)}</strong></p>
    <p className={s.note}>Read it like a receipt. Add the plus amounts and subtract the minus amounts from the starting fare to get this estimate, allowing for rounding.</p>
  </div>;
}

function LimeResult({data}: {data: Lime}) {
  return <div className={s.analysisResult}>
    <p><strong>{data.adequate ? 'Local fit passed the reliability checks.' : data.reason ?? 'The local fit is inadequate.'}</strong></p>
    {data.estimate !== undefined && <ComparisonBars title="IARA estimate vs LIME approximation" format={money}
      rows={[{label: 'IARA estimate', value: data.fare}, {label: 'LIME approximation', value: data.estimate}]}
      note="This compares the two estimates for this fare. The local fit score below checks agreement across similar flights."/>}
    {data.score !== undefined && <dl className={s.fitStats}>
      <div><dt>Difference from IARA</dt><dd>{signedMoney(data.difference!)}</dd></div>
      <div><dt>Local R²</dt><dd>{data.score.toFixed(3)}</dd></div>
      <div><dt>Nearby records</dt><dd>{data.neighbors}</dd></div>
    </dl>}
    {data.score !== undefined && <p className={s.note}>A Local R² score closer to 1 means LIME followed IARA’s estimates more closely on similar flights it had set aside to check its work.</p>}
    {data.adequate && <>
      <p>Biggest influences in LIME’s explanation for this fare</p>
      <ContributionBars label="LIME feature contributions in INR"
        rows={data.factors.map(([key, value]) => ({label: features.find(feature => feature.name === key)?.label ?? key, value}))}/>
    </>}
  </div>;
}

const methods = [
  {id: 'lime', title: 'LIME', description: 'Think of this as a quick rule of thumb. LIME looks at similar flights and builds a simpler model that tries to copy IARA’s estimates for those flights. It shows the biggest influences only if that simpler model agrees closely enough.', action: 'Run LIME approximation'},
  {id: 'shap', title: 'SHAP', description: 'Think of this as a fare receipt. It starts from a baseline, then shows how much each detail, such as the cabin or booking time, moved the estimate up or down in rupees.', action: 'Show SHAP breakdown'},
] as const;

export function Breakdown({body, ready, date, fare}: {body?: object; ready: boolean; date?: string; fare?: number}) {
  const [busy, setBusy] = useState<Method>();
  const [data, setData] = useState<Partial<{shap: Shap; lime: Lime}>>({});
  const [errors, setErrors] = useState<Partial<Record<Method, string>>>({});
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function analyze(method: Method) {
    if (!ready || !body || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(method);
    setErrors(previous => ({...previous, [method]: undefined}));
    try {
      const result = await run<Analysis>(
        '/api/explanations/' + method, controller.signal, body,
      );
      if (controller.signal.aborted) return;
      if (method === 'shap' && 'contributions' in result) setData(previous => ({...previous, shap: result}));
      if (method === 'lime' && 'adequate' in result) setData(previous => ({...previous, lime: result}));
    } catch (error) {
      if (!controller.signal.aborted) setErrors(previous => ({...previous, [method]: (error as Error).message}));
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(undefined);
      }
    }
  }

  return <div className={s.methods}>
    {ready && date && fare !== undefined
      ? <p className={s.scenarioLine}>Explaining <strong>{money(fare)}</strong> for the {displayDate(date)} booking scenario.</p>
      : <p className={s.scenarioLine}>Explanation controls become available when a comparison estimate is ready.</p>}
    {methods.map(method => <section className={s.method} key={method.id} aria-labelledby={method.id + '-title'}>
      <div className={s.methodHeader}>
        <div><h3 id={method.id + '-title'}>{method.title}</h3><p>{method.description}</p></div>
        <button type="button" disabled={!ready || Boolean(busy)} onClick={() => void analyze(method.id)}>{method.action}</button>
      </div>
      <div aria-live="polite">
        {busy === method.id ? <p role="status">Calculating {method.title}…</p>
          : errors[method.id] ? <p role="alert">{method.title} unavailable. {errors[method.id]} Try again.</p>
            : method.id === 'shap' ? data.shap && <ShapResult data={data.shap}/>
              : data.lime && <LimeResult data={data.lime}/>}
      </div>
    </section>)}
  </div>;
}
