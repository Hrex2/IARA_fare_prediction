import {useState, type FormEvent} from 'react';
import {useApi} from './api';
import {PredictionPlot, type FarePrediction} from './Charts';
import {money, signedMoney} from './journey';
import s from './ModelLab.module.css';
import page from './app.module.css';

const controls = [
  {key: 'test_percent', label: 'Test share (%)', hint: 'Percent of flight groups held out.'},
  {key: 'n_estimators', label: 'Number of trees', hint: 'How many predictions the forest averages.'},
  {key: 'max_depth', label: 'Maximum tree depth', hint: 'How many levels a tree can grow.'},
  {key: 'min_samples_split', label: 'Minimum rows to split', hint: 'Rows a node needs before it can branch.'},
  {key: 'min_samples_leaf', label: 'Minimum rows per leaf', hint: 'Rows a tree needs to keep at each endpoint.'},
  {key: 'max_features_percent', label: 'Features considered (%)', hint: 'Share of encoded inputs each split can consider.'},
] as const;

type Key = typeof controls[number]['key'];
type Settings = Record<Key, number>;
type Draft = Record<Key, string>;
type Dataset = 'archive' | 'upload';
type Config = {
  original: Settings;
  limits: Record<Key, {min: number; max: number}>;
  features: string[];
  example_rows: number;
  example_preview: {Source: string; Destination: string; Class: string; Days_left: number; Fare: number}[];
  max_upload_bytes: number;
  min_upload_rows: number;
  max_upload_rows: number;
  min_groups: number;
};
type Score = {
  settings: Settings;
  train_rows: number;
  holdout_rows: number;
  metrics: {mae: number; rmse: number; r2: number | null};
};
type Experiment = {
  dataset: Dataset;
  rows: number;
  groups: number;
  shared_test_rows: number;
  baseline: Score;
  trial: Score;
  predictions?: FarePrediction[];
};

const asDraft = (settings: Settings) => Object.fromEntries(
  controls.map(({key}) => [key, String(settings[key])]),
) as Draft;
const count = (n: number) => n.toLocaleString('en-IN');
const split = (n: number) => `${100 - n}% / ${n}%`;
const formatR2 = (n: number | null) => n === null ? 'Unavailable' : n.toFixed(3);
const signedR2 = (n: number) => (n > 0 ? '+' : '') + n.toFixed(3);
const metricRows = [
  {key: 'mae', label: 'Mean absolute error', hint: 'Average error in rupees. Lower is better.'},
  {key: 'rmse', label: 'Root mean squared error', hint: 'Gives larger misses more weight. Lower is better.'},
  {key: 'r2', label: 'R²', hint: 'How well predictions explain price differences. Higher is better.'},
] as const;

function Results({run, filename}: {run: Experiment; filename?: string}) {
  const baseline = run.baseline;
  const trial = run.trial;
  return <section className={s.results} aria-labelledby="lab-results">
    <h2 id="lab-results">Experiment results</h2>
    <p>{run.dataset === 'archive' ? 'Archived example' : filename} · {count(run.rows)} rows · {count(run.groups)} groups</p>
    <p className={s.shared}>Both runs were scored on the same <strong>{count(run.shared_test_rows)} test rows</strong>.</p>
    {run.predictions?.length ? <PredictionPlot points={run.predictions}/> : null}
    <table className={s.comparison}>
      <thead><tr><th scope="col">Metric</th><th scope="col">Original</th><th scope="col">Your run</th><th scope="col">Change</th></tr></thead>
      <tbody>{metricRows.map(({key, label, hint}) => {
        const before = baseline.metrics[key];
        const after = trial.metrics[key];
        const difference = before === null || after === null ? null : after - before;
        const format = key === 'r2' ? formatR2 : (n: number | null) => n === null ? 'Unavailable' : money(n);
        return <tr key={key}>
          <th scope="row">{label}<small>{hint}</small></th>
          <td>{format(before)}</td><td>{format(after)}</td>
          <td>{difference === null ? '—' : key === 'r2' ? signedR2(difference) : signedMoney(difference)}</td>
        </tr>;
      })}</tbody>
    </table>
    <details className={s.runDetails}>
      <summary>Compare settings and row counts</summary>
      <table className={s.comparison}>
        <thead><tr><th scope="col">Setting</th><th scope="col">Original</th><th scope="col">Your run</th></tr></thead>
        <tbody>
          <tr><th scope="row">Train / test share</th><td>{split(baseline.settings.test_percent)}</td><td>{split(trial.settings.test_percent)}</td></tr>
          <tr><th scope="row">Training rows</th><td>{count(baseline.train_rows)}</td><td>{count(trial.train_rows)}</td></tr>
          <tr><th scope="row">Held-out rows</th><td>{count(baseline.holdout_rows)}</td><td>{count(trial.holdout_rows)}</td></tr>
          {controls.filter(({key}) => key !== 'test_percent').map(({key, label}) =>
            <tr key={key}><th scope="row">{label}</th><td>{baseline.settings[key]}</td><td>{trial.settings[key]}</td></tr>)}
        </tbody>
      </table>
    </details>
    <p className={page.note}>The Lab fits both runs on the selected data. The original Stage 3 research used additional validation and calibration sets. <a href="/model#evaluation">See the archived research results</a>.</p>
  </section>;
}

function SplitPreview({testPercent}: {testPercent: number}) {
  return <figure className={s.splitPreview}>
    <figcaption>How the Lab divides the flight groups</figcaption>
    <div className={s.splitBar} aria-hidden="true">
      <span style={{width: 100 - testPercent + '%'}}/>
      <span style={{width: testPercent + '%'}}/>
    </div>
    <div className={s.splitLabels}>
      <span>Train <strong>{100 - testPercent}%</strong></span><span>Test <strong>{testPercent}%</strong></span>
    </div>
    <p className={page.note}>Training groups teach the model. Test groups are set aside to measure how well it predicts fares it hasn’t seen.</p>
  </figure>;
}

function LabForm({config}: {config: Config}) {
  const [dataset, setDataset] = useState<Dataset>('archive');
  const [settings, setSettings] = useState<Draft>(() => asDraft(config.original));
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [run, setRun] = useState<Experiment>();
  const testPercent = Number(settings.test_percent);
  const previewSplit = Number.isInteger(testPercent) && testPercent >= config.limits.test_percent.min
    && testPercent <= config.limits.test_percent.max ? testPercent : null;

  function clearResults() {
    setError('');
    setRun(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearResults();
    if (dataset === 'upload') {
      if (!file || !file.name.toLowerCase().endsWith('.csv')) {
        setError('Choose a .csv file to run the comparison.');
        return;
      }
      if (file.size > config.max_upload_bytes) {
        setError(`Choose a CSV at most ${config.max_upload_bytes / 1024} KiB.`);
        return;
      }
    }

    setBusy(true);
    try {
      const params = new URLSearchParams({...settings, dataset});
      const response = await fetch('/api/model-lab/run?' + params, {
        method: 'POST',
        headers: {'Content-Type': 'text/csv'},
        body: dataset === 'upload' ? file : undefined,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Check the settings and try again.');
      setRun(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The experiment could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <form className={s.form} onSubmit={submit} aria-label="Model Lab settings" aria-busy={busy}>
      <fieldset className={s.fields} disabled={busy}>
        <legend>Dataset</legend>
        <div className={s.sources}>
          <label className={s.source}>
            <input type="radio" name="dataset" checked={dataset === 'archive'} onChange={() => {setDataset('archive'); clearResults();}}/>
            <span><strong>Use the archived example</strong><small>{count(config.example_rows)} historical records with known fares.</small></span>
          </label>
          <label className={s.source}>
            <input type="radio" name="dataset" checked={dataset === 'upload'} onChange={() => {setDataset('upload'); clearResults();}}/>
            <span><strong>Upload your CSV</strong><small>{config.min_upload_rows}–{count(config.max_upload_rows)} rows · up to {config.max_upload_bytes / 1024} KiB.</small></span>
          </label>
        </div>
        {dataset === 'archive' && <table className={s.preview}>
          <caption>Example rows from the archive</caption>
          <thead><tr><th scope="col">Route and cabin</th><th scope="col">Days ahead</th><th scope="col">Recorded fare</th></tr></thead>
          <tbody>{config.example_preview.map((record, index) => <tr key={index}>
            <td>{record.Source} → {record.Destination}<small>{record.Class}</small></td>
            <td>{record.Days_left}</td><td>{money(record.Fare)}</td>
          </tr>)}</tbody>
        </table>}
        <div className={s.upload} hidden={dataset !== 'upload'}>
          <label className={page.field}>CSV file
            <input type="file" accept=".csv,text/csv" required={dataset === 'upload'}
              onChange={event => {setFile(event.target.files?.[0]); clearResults();}}/>
          </label>
          <p className={page.note}>The file is used in memory for this run. Include at least {config.min_groups} distinct sets of flight inputs.</p>
        </div>
        <details className={s.csvHelp}>
          <summary>CSV columns and sample file</summary>
          <p>Use the column names below and one recorded price column, <code>Fare</code> or <code>actual_fare</code>, in INR.</p>
          <p className={s.columns}>{config.features.map(feature => <code key={feature}>{feature}</code>)}</p>
          <p className={page.note}><code>Days_left</code> must be a whole number from 1 to 40. Use a weekday name for <code>Journey_day</code> and hours for <code>Duration_in_hours</code>.</p>
          <a href="/api/model-lab/sample.csv" download="iara-lab-sample.csv">Download an upload-ready sample CSV</a>
        </details>
      </fieldset>

      <fieldset className={s.fields} disabled={busy}>
        <legend>Train/test split and model settings</legend>
        <div className={s.controls}>
          {controls.map(({key, label, hint}) => <div key={key} className={s.control}>
            <label htmlFor={'lab-' + key}>{label}</label>
            <input id={'lab-' + key} type="number" step={1} min={config.limits[key].min} max={config.limits[key].max}
              required value={settings[key]} aria-describedby={'hint-' + key}
              onChange={event => {setSettings({...settings, [key]: event.target.value}); clearResults();}}/>
            <small id={'hint-' + key}>{hint} Original: {config.original[key]}{key.endsWith('percent') ? '%' : ''}.</small>
          </div>)}
        </div>
        {previewSplit !== null && <SplitPreview testPercent={previewSplit}/>}
        <p className={page.note}>Both runs use the original preprocessing. Only the rows held out by both runs count toward the comparison.</p>
      </fieldset>

      <div className={s.actions}>
        <button type="submit" className={s.run} disabled={busy}>{busy ? 'Training models…' : 'Run comparison'}</button>
        <button type="button" disabled={busy} onClick={() => {setSettings(asDraft(config.original)); clearResults();}}>Reset to original settings</button>
      </div>
    </form>
    {busy && <p className={s.status} role="status">Fitting the runs and comparing their test predictions…</p>}
    {error && <p className={s.status} role="alert">{error}</p>}
    {run && <><p className={s.status} role="status">Comparison ready.</p><Results run={run} filename={file?.name}/></>}
  </>;
}

export function ModelLab() {
  const {data, error, retry} = useApi<Config>('/api/model-lab');
  return <main id="page-content" tabIndex={-1} className={page.page}>
    <header className={s.intro}>
      <a href="/model">← Back to Model</a>
      <h1>Model Lab</h1>
      <p>Train a Random Forest for fare prediction. Change the settings, then see how your run compares with the original IARA settings on the same data.</p>
    </header>
    {error ? <div className={page.feedback}><p role="alert">Model Lab is unavailable. {error}</p><button onClick={retry}>Retry settings</button></div>
      : !data ? <p role="status">Loading the original settings…</p> : <LabForm config={data}/>}
  </main>;
}
