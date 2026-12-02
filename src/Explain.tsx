import {useState} from 'react';
import {useApi} from './api';
import {Breakdown} from './Breakdown';
import {ComparisonBars} from './Charts';
import {ExplainLayout} from './ExplainLayout';
import {addDays, displayDate, explainLink, farePath, isJourneyDate, money, signedMoney, type FareResults, type Journey, type Option} from './journey';
import s from './app.module.css';

const example: Journey = {origin: 'Delhi', destination: 'Mumbai', cabin: 'Economy', searched: '2026-11-28', departure: '2026-12-04'};
const verifiedOption = 1528;
type Scenario = {date: string; days: number; fare: number};
type Comparison = {original: Scenario; comparison: Scenario; difference: number};
type Selection = {kind: 'example' | 'linked'; journey: Journey; optionId: number} | {kind: 'invalid'};

function readSelection(): Selection {
  const params = new URLSearchParams(window.location.search);
  const keys = ['origin', 'destination', 'cabin', 'searched', 'departure', 'option_id'];
  if (!keys.some(key => params.has(key))) return {kind: 'example', journey: example, optionId: verifiedOption};
  if (keys.some(key => params.getAll(key).length !== 1)) return {kind: 'invalid'};
  const [origin, destination, cabin, searched, departure, id] = keys.map(key => params.get(key) ?? '');
  const optionId = Number(id);
  if (!origin.trim() || !destination.trim() || !cabin.trim() || origin === destination ||
      !isJourneyDate(searched) || !isJourneyDate(departure) || departure <= searched ||
      !/^\d+$/.test(id) || !Number.isSafeInteger(optionId)) return {kind: 'invalid'};
  return {kind: 'linked', journey: {origin, destination, cabin, searched, departure}, optionId};
}

function Sample({journey, option, daysLeft, horizon}: {journey: Journey; option: Option; daysLeft: number; horizon: number}) {
  const [comparisonDate, setComparisonDate] = useState(journey.searched);
  const first = addDays(journey.departure, -horizon);
  const last = addDays(journey.departure, -1);
  const validDate = comparisonDate >= first && comparisonDate <= last;
  const body = {...journey, option_id: option.optionId, comparison_date: comparisonDate};
  const {data, error, retry} = useApi<Comparison>(validDate ? '/api/explanations/booking-time' : '', body);
  const change = data ? signedMoney(data.difference) : '';
  const direction = !data || change === money(0) ? 'Same at display precision' : data.difference > 0 ? 'Higher than original' : 'Lower than original';

  return <>
    <dl className={s.flightFacts}>
      <div><dt>Route</dt><dd>{journey.origin} → {journey.destination}</dd></div>
      <div><dt>Cabin</dt><dd>{journey.cabin}</dd></div>
      <div><dt>Airline / flight</dt><dd>{option.airline}{option.flight ? ' · ' + option.flight : ''}</dd></div>
      <div><dt>Booking horizon</dt><dd>{daysLeft} {daysLeft === 1 ? 'day' : 'days'} before departure</dd></div>
    </dl>
    <p className={s.note}>Departure {displayDate(journey.departure)} · Archived reference {displayDate(option.referenceDate)} · Historical model estimate</p>

    <section className={s.subsection} aria-labelledby="what-if-title">
      <div className={s.sectionIntro}>
        <h3 id="what-if-title">Booking-date what-if</h3>
        <p>Try a different booking date for the same flight reference. Only the number of days before departure (<code>Days_left</code>) changes. That shows how the model responds to booking earlier or later.</p>
      </div>
      <label className={s.field}>
        Comparison booking date
        <input type="date" min={first} max={last} required value={comparisonDate}
          aria-invalid={!validDate} aria-describedby="date-hint"
          onChange={event => setComparisonDate(event.target.value)}/>
      </label>
      <p className={s.note} id="date-hint">Choose from {displayDate(first)} to {displayDate(last)} (1–{horizon} days before departure).</p>
      <dl className={s.estimates} aria-live="polite">
        <div>
          <dt>Original estimate</dt><dd>{money(data?.original.fare ?? option.fare)}</dd>
          <dd className={s.estimateDetail}>{displayDate(journey.searched)} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} ahead</dd>
        </div>
        <div>
          <dt>Comparison estimate</dt><dd>{data ? money(data.comparison.fare) : '—'}</dd>
          {data && <dd className={s.estimateDetail}>{displayDate(data.comparison.date)} · {data.comparison.days} {data.comparison.days === 1 ? 'day' : 'days'} ahead</dd>}
        </div>
        <div><dt>Difference</dt><dd>{data ? change : '—'}</dd>{data && <dd className={s.estimateDetail}>{direction}</dd>}</div>
      </dl>
      {data && <ComparisonBars title="Effect of booking date on the model estimate" format={money}
        rows={[
          {label: 'Original booking · ' + displayDate(data.original.date), value: data.original.fare},
          {label: 'Comparison booking · ' + displayDate(data.comparison.date), value: data.comparison.fare},
        ]}/>}
      {!validDate ? <p role="alert">Choose a comparison date in the supported range.</p>
        : error ? <div className={s.feedback}><p role="alert">Comparison unavailable. {error}</p><button onClick={retry}>Retry comparison</button></div>
          : !data && <p role="status">Calculating the comparison…</p>}
    </section>

    <Breakdown key={JSON.stringify(body)} body={body} ready={Boolean(data)}
      date={comparisonDate} fare={data?.comparison.fare}/>
  </>;
}

export function Explain() {
  const [selection] = useState(readSelection);
  const journey = selection.kind === 'invalid' ? undefined : selection.journey;
  const {data, error, retry} = useApi<FareResults>(journey ? farePath(journey) : '');
  const config = useApi<{horizon: number}>('/api/config');
  const [selectedId, setSelectedId] = useState(selection.kind === 'invalid' ? undefined : selection.optionId);
  const match = data?.options.find(item => item.optionId === selectedId);
  const option = match ?? (selection.kind === 'example' ? data?.options[0] : undefined);
  const unavailableLink = selection.kind === 'invalid' || (selection.kind === 'linked' && Boolean(error || (data && !option)));

  function selectReference(value: string) {
    if (!journey) return;
    const id = Number(value);
    setSelectedId(id);
    window.history.replaceState(null, '', explainLink(journey, id));
  }

  return <ExplainLayout page="ai">
    <section id="explainable-ai" tabIndex={-1} aria-labelledby="ai-title" className={s.section}>
      <div className={s.sectionIntro}>
        <h2 id="ai-title">Try a fare explanation</h2>
        <p>{selection.kind === 'example'
          ? 'Start with G8-346, an archived Delhi to Mumbai reference in Economy, or choose another for this journey.'
          : 'Inspect the selected fare or choose another archived reference for the same journey.'}</p>
      </div>
      {selection.kind === 'invalid' ? <p role="alert">This fare link is incomplete or invalid.</p>
        : error ? <div className={s.feedback}><p role="alert">Could not load the example. {error}</p><button onClick={retry}>Retry example</button></div>
        : !data ? <p role="status">Loading archived references…</p>
          : !option || !journey ? <p role="status">{selection.kind === 'linked'
            ? 'The selected flight reference is unavailable for this journey.'
            : 'No historical references are available for this journey.'}</p>
            : <>
              <label className={s.field}>
                Historical reference
                <select value={option.optionId} onChange={event => selectReference(event.target.value)}>
                  {data.options.map(item => <option key={item.optionId} value={item.optionId}>
                    {item.airline} · {item.flight ?? 'Airline reference'} · {item.duration} h · #{item.optionId}
                  </option>)}
                </select>
              </label>
              {selectedId === verifiedOption && option.optionId !== verifiedOption &&
                <p role="status">G8-346 is unavailable. Showing a supported reference for the same journey.</p>}
              <Sample key={option.optionId} journey={journey} option={option} daysLeft={data.daysLeft} horizon={config.data?.horizon ?? 40}/>
            </>}
      {unavailableLink && <p><a href="/explain/ai">Open the archived example</a> or <a href="/">check another fare</a>.</p>}
      {!option && <Breakdown ready={false}/>}
    </section>
  </ExplainLayout>;
}
