import {useState, type FormEvent} from 'react';
import {useApi} from './api';
import {addDays, displayDate, explainLink, farePath, isJourneyDate, money, type FareResults, type Journey, type Option} from './journey';
import s from './app.module.css';

type SearchConfig = {cities: string[]; cabins: string[]; today: string; researchDate: string; defaultDeparture: string; horizon: number};
type Validation = {field: 'destination' | 'departure'; message: string};
type Quote = {fare: number; source: string; observedAt: string};

const visibleResults = 8;
const quoteTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

function PriceCheck({journey, option}: {journey: Journey; option?: Option}) {
  const [check, setCheck] = useState(false);
  const search = new URLSearchParams({
    q: `Flights from ${journey.origin} to ${journey.destination} on ${journey.departure} ${journey.cabin} for 1 adult(s)`,
    curr: 'INR',
  });
  const quotePath = '/api/observation?' + new URLSearchParams({...journey, option: '0'});
  const {data, error, retry} = useApi<Quote | null>(check ? quotePath : '');

  return <aside className={s.priceCheck} aria-labelledby="price-check-title">
    <h3 id="price-check-title">Current fare check</h3>
    <a href={'https://www.google.com/travel/flights?' + search} target="_blank" rel="noreferrer">
      Check on Google Flights <span aria-hidden="true">↗</span>
    </a>
    {option?.flight && <div className={s.quoteCheck}>
      {!check && <button type="button" onClick={() => setCheck(true)}>Check matched quote for {option.flight}</button>}
      {check && <div aria-live="polite">
        {error ? <div className={s.feedback}><p role="alert">The quote check failed.</p><button onClick={retry}>Retry quote</button></div>
          : data === undefined ? <p role="status">Checking for a verified quote…</p>
            : data === null ? <p>No verified quote returned for {option.flight}.</p>
              : <p>Verified fare for {option.flight} <strong>{money(data.fare)}</strong> · {data.source} · {quoteTime.format(new Date(data.observedAt))} IST</p>}
      </div>}
    </div>}
  </aside>;
}

function ResultRows({options, journey, lowest}: {options: Option[]; journey: Journey; lowest?: Option}) {
  return <ul className={s.fareList}>{options.map(option =>
    <li key={option.optionId} className={s.fareRow}>
      <div>
        <h3>{option.airline}</h3>
        <p className={s.note}>{option.flight ?? 'Airline reference'} · {option.duration.toLocaleString('en-IN', {maximumFractionDigits: 2})} h · Archived {displayDate(option.referenceDate)}</p>
      </div>
      <div className={s.farePrice}>
        <strong>{money(option.fare)}</strong>
        {option === lowest && <span>Lowest model estimate</span>}
      </div>
      <a className={s.explainFare} href={explainLink(journey, option.optionId)}
        aria-label={`Explain this fare for ${option.airline}${option.flight ? ' ' + option.flight : ''}, ${money(option.fare)}, ${option.duration} hours`}>
        Explain this fare <span aria-hidden="true">↗</span>
      </a>
    </li>
  )}</ul>;
}

function Results({search, departure, isReplay, onDate}: {search: Journey; departure: string; isReplay: boolean; onDate: (value: string) => void}) {
  const journey = {...search, departure};
  const week = useApi<FareResults>(farePath(search, 'week'));
  // The weekly response already includes the originally submitted day's options.
  const useDay = departure !== search.departure || Boolean(week.error);
  const day = useApi<FareResults>(useDay ? farePath(journey) : '');
  const results = useDay ? day : week;
  const options = results.data?.options ?? [];
  const lowest = options[0];
  const maxNearbyFare = Math.max(1, ...(week.data?.days.map(item => item.fare ?? 0) ?? []));

  return <>
    <section className={s.nearby} aria-labelledby="nearby-title">
      <div className={s.nearbyIntro}>
        <h2 id="nearby-title">Nearby dates</h2>
        <p className={s.note}>Lowest model estimate for each departure</p>
      </div>
      {week.error ? <div className={s.feedback}><p role="alert">Nearby dates unavailable. {week.error}</p><button onClick={week.retry}>Retry dates</button></div>
        : !week.data ? <p role="status">Loading nearby dates…</p>
          : week.data.days.length === 0 ? <p role="status">No nearby dates returned for this search.</p>
            : <ul className={s.dateChoices} aria-label="Departure dates">{week.data.days.map(item =>
              <li key={item.date}>
                <button type="button" aria-pressed={item.date === departure} disabled={item.fare === null && item.date !== departure}
                  onClick={() => onDate(item.date)}>
                  <time dateTime={item.date}>{displayDate(item.date)}</time>
                  <strong>{item.fare === null ? 'No estimate' : money(item.fare)}</strong>
                  {item.fare !== null && <span className={s.nearbyTrack} aria-hidden="true">
                    <i style={{width: 100 * item.fare / maxNearbyFare + '%'}}/>
                  </span>}
                </button>
              </li>
            )}</ul>}
    </section>

    <section className={s.homeResults} aria-labelledby="results-title">
      <div className={s.resultsHeading}>
        <div>
          <h2 id="results-title">Model estimates</h2>
          <p>{journey.origin} → {journey.destination} · {journey.cabin} · {displayDate(departure)}</p>
        </div>
        {results.data && <p className={s.note} role="status">{options.length} {options.length === 1 ? 'reference' : 'references'}</p>}
      </div>
      {results.error ? <div className={s.feedback}><p role="alert">{results.error}</p><button onClick={results.retry}>Retry estimates</button></div>
        : !results.data ? <p role="status">Loading fare estimates…</p>
          : !lowest ? <p role="status">No archived references for this departure. Try another date or cabin.</p>
            : <>
              <ResultRows options={options.slice(0, visibleResults)} journey={journey} lowest={lowest}/>
              {options.length > visibleResults && <details key={departure} className={s.moreFares}>
                <summary>Show {options.length - visibleResults} more reference fares</summary>
                <ResultRows options={options.slice(visibleResults)} journey={journey}/>
              </details>}
            </>}
      {!isReplay && <PriceCheck key={departure} journey={journey} option={lowest}/>}
    </section>
  </>;
}

function FareSearch({config}: {config: SearchConfig}) {
  const [draft, setDraft] = useState<Journey>(() => ({
    origin: config.cities.includes('Delhi') ? 'Delhi' : config.cities[0],
    destination: config.cities.includes('Mumbai') ? 'Mumbai' : config.cities[1],
    cabin: config.cabins.includes('Economy') ? 'Economy' : config.cabins[0],
    searched: config.today,
    departure: config.defaultDeparture,
  }));
  const [submitted, setSubmitted] = useState<{journey: Journey; version: number}>();
  const [departure, setDeparture] = useState('');
  const [validation, setValidation] = useState<Validation>();
  const first = addDays(draft.searched, 1);
  const last = addDays(draft.searched, config.horizon);
  const replay = draft.searched === config.researchDate;

  function update(values: Partial<Journey>) {
    setDraft(current => ({...current, ...values}));
    setValidation(undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let invalid: Validation | undefined;
    if (draft.origin === draft.destination) invalid = {field: 'destination', message: 'Choose two different cities.'};
    else if (!draft.departure) invalid = {field: 'departure', message: 'Choose a departure date.'};
    else if (!isJourneyDate(draft.departure) || draft.departure < first || draft.departure > last) {
      invalid = {field: 'departure', message: `Choose a departure between ${displayDate(first)} and ${displayDate(last)}.`};
    }
    if (invalid) {
      setValidation(invalid);
      (event.currentTarget.elements.namedItem(invalid.field) as HTMLElement | null)?.focus();
      return;
    }
    setValidation(undefined);
    setDeparture(draft.departure);
    setSubmitted(current => ({journey: draft, version: (current?.version ?? 0) + 1}));
  }

  function chooseDate(value: string) {
    if (!submitted) return;
    setDeparture(value);
    const search = submitted.journey;
    if (draft.origin === search.origin && draft.destination === search.destination && draft.cabin === search.cabin
        && draft.searched === search.searched && draft.departure === departure) {
      update({departure: value});
    }
  }

  return <>
    <form className={s.fareForm} onSubmit={submit} noValidate>
      <label className={s.field}>From
        <select name="origin" value={draft.origin} onChange={event => update({origin: event.target.value})}>
          {config.cities.map(city => <option key={city}>{city}</option>)}
        </select>
      </label>
      <button className={s.swapCities} type="button" aria-label="Swap origin and destination"
        onClick={() => update({origin: draft.destination, destination: draft.origin})}><span aria-hidden="true">⇄</span></button>
      <label className={s.field}>To
        <select name="destination" value={draft.destination} onChange={event => update({destination: event.target.value})}
          aria-invalid={validation?.field === 'destination'} aria-describedby={validation?.field === 'destination' ? 'search-error' : undefined}>
          {config.cities.map(city => <option key={city}>{city}</option>)}
        </select>
      </label>
      <label className={s.field}>Departure date
        <input name="departure" type="date" required value={draft.departure} min={first} max={last}
          onChange={event => update({departure: event.target.value})} aria-invalid={validation?.field === 'departure'}
          aria-describedby={validation?.field === 'departure' ? 'search-error' : 'search-window'}/>
      </label>
      <label className={s.field}>Cabin
        <select name="cabin" value={draft.cabin} onChange={event => update({cabin: event.target.value})}>
          {config.cabins.map(cabin => <option key={cabin}>{cabin}</option>)}
        </select>
      </label>
      <button type="submit" className={s.searchSubmit}>Estimate fares</button>
      {validation && <p role="alert" className={s.searchError} id="search-error">{validation.message}</p>}
      <div className={s.searchMeta}>
        <p id="search-window" className={s.note}>{replay ? 'Historical replay' : 'Booking date'} {displayDate(draft.searched)} · Departures {displayDate(first)} to {displayDate(last)}</p>
        <button className={s.textButton} type="button" onClick={() => update(replay
          ? {searched: config.today, departure: config.defaultDeparture}
          : {searched: config.researchDate, departure: addDays(config.researchDate, 12)})}>
          {replay ? 'Use current dates' : 'Replay the archive snapshot'}
        </button>
      </div>
    </form>
    {submitted && <Results key={submitted.version} search={submitted.journey} departure={departure}
      isReplay={submitted.journey.searched === config.researchDate} onDate={chooseDate}/>}
  </>;
}

export function Home() {
  const {data, error, retry} = useApi<SearchConfig>('/api/config');

  return <main id="page-content" tabIndex={-1} className={`${s.page} ${s.farePage}`}>
    <header className={s.fareIntro}>
      <h1>Check a flight fare</h1>
      <p>Get an estimated fare in rupees for an Indian domestic route. IARA uses historical flight references, so these estimates do not confirm flight availability.</p>
    </header>
    {error ? <div className={s.feedback}><p role="alert">Search options unavailable. {error}</p><button onClick={retry}>Retry search options</button></div>
      : !data ? <p role="status">Loading search options…</p>
        : !data.cabins.length || data.cities.length < 2 ? <p role="status">No routes or cabins are available.</p>
          : <FareSearch config={data}/>}
  </main>;
}
