import {useApi} from './api';
import {ComparisonBars} from './Charts';
import {features} from './features';
import {displayDate, money} from './journey';
import ResearchArtifacts from './ResearchArtifacts';
import s from './app.module.css';

type Metric = {partition: 'interpolation' | 'extrapolation'; records: number; MAE: number; R2: number};
type ModelConfig = {researchDate: string; horizon: number; metrics: Metric[]};
const partitionNames = {'interpolation': '1–40 days · Interpolation', 'extrapolation': '41–50 days · Extrapolation'};

const stages = [
  {title: 'Flight characteristics', detail: 'Route, cabin, timing, duration and airline', label: '7 inputs'},
  {title: 'Fitted preprocessing', detail: 'One-hot encode categories. Keep numbers as supplied.', label: '5 categorical · 2 numeric'},
  {title: 'Random Forest', detail: 'Each regression tree estimates a fare. The forest averages them.', label: 'Stage 3 · L7'},
  {title: 'Historical estimate', detail: 'One estimated fare, in Indian rupees.', label: 'INR / ₹'},
];

function Pipeline() {
  return <figure className={s.pipeline}>
    <figcaption><span className={s.eyebrow}>Inference pipeline</span><span>Flight inputs → Fare in INR</span></figcaption>
    <ol>
      {stages.map((stage, index) => <li key={stage.title}>
        <span className={s.stageIndex} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        <h3>{stage.title}</h3>
        <p>{stage.detail}</p>
        <span className={s.stageLabel}>{stage.label}</span>
        {index < stages.length - 1 && <span className={s.stageArrow} aria-hidden="true">→</span>}
      </li>)}
    </ol>
  </figure>;
}

export function Model() {
  const {data, error, retry} = useApi<ModelConfig>('/api/config');
  const snapshot = data ? displayDate(data.researchDate) : '15 Jan 2023';
  const horizon = data?.horizon ?? 40;
  const evaluation = (['interpolation', 'extrapolation'] as const).flatMap(partition =>
    data?.metrics.filter(row => row.partition === partition) ?? []);

  return <main id="page-content" tabIndex={-1} className={s.page}>
    <div className={s.hero}>
      <div>
        <p className={s.eyebrow}>Domestic airfare research</p>
        <h1>How IARA estimates<br className={s.desktopBreak}/> a flight fare</h1>
        <p className={s.lead}>IARA learned from historical Indian flight records with known fares. That is supervised regression: the model uses seven flight characteristics to estimate a numeric price in rupees.</p>
        <a className={s.primary} href="/model/lab">Try the interactive example <span aria-hidden="true">↗</span></a>
      </div>
      <dl className={s.metadata}>
        <div><dt>Served model</dt><dd>Stage 3 L7<br/>Random Forest</dd></div>
        <div><dt>Data snapshot</dt><dd>{snapshot}</dd></div>
        <div><dt>Interactive horizon</dt><dd>1–{horizon} days before departure</dd></div>
      </dl>
    </div>

    <section className={s.section} aria-labelledby="pipeline-title">
      <div className={s.sectionIntro}>
        <h2 id="pipeline-title">From flight details to fare</h2>
        <p>The app runs the saved pipeline for each prediction. One-hot encoding gives each fitted category its own indicator. The two numeric features pass through unchanged.</p>
      </div>
      <Pipeline/>
      <table className={s.table}>
        <caption>Seven inputs in model order</caption>
        <thead><tr><th scope="col">Feature</th><th scope="col">Type</th><th scope="col">Meaning</th></tr></thead>
        <tbody>{features.map(feature => <tr key={feature.name}>
          <th scope="row"><code>{feature.name}</code></th><td>{feature.kind}</td><td>{feature.detail}</td>
        </tr>)}</tbody>
      </table>
    </section>

    <section id="evaluation" tabIndex={-1} className={s.section} aria-labelledby="evaluation-title">
      <div className={s.sectionIntro}>
        <h2 id="evaluation-title">Held-out evaluation</h2>
        <p>These are retrospective results for records held out of fitting. The 41–50 day partition tests a longer booking horizon than the interactive example supports.</p>
      </div>
      {error ? <div className={s.feedback}><p role="alert">Evaluation unavailable. {error}</p><button onClick={retry}>Retry metrics</button></div>
        : !data ? <p role="status">Loading archived metrics…</p> : evaluation.length ? <>
          <div className={s.metricCharts}>
            <ComparisonBars title="Average prediction error" format={money}
              rows={evaluation.map(metric => ({label: partitionNames[metric.partition], value: metric.MAE}))}
              note="Mean absolute error measures how far the estimates were from recorded fares. A shorter bar is better."/>
            <ComparisonBars title="Fit on held-out data (R²)" format={value => value.toFixed(3)} scaleEnd={1}
              rows={evaluation.map(metric => ({label: partitionNames[metric.partition], value: metric.R2}))}
              note="A score closer to 1 means the model explains more of the variation in fares."/>
          </div>
          <table className={s.table}>
            <caption>Stage 3 L7 Random Forest · archived results</caption>
            <thead><tr><th scope="col">Partition</th><th scope="col" className={s.number}>Records</th><th scope="col" className={s.number}>MAE (INR)</th><th scope="col" className={s.number}>R²</th></tr></thead>
            <tbody>{evaluation.map(metric =>
              <tr key={metric.partition}>
                <th scope="row">{partitionNames[metric.partition]}</th>
                <td className={s.number}>{metric.records.toLocaleString('en-IN')}</td>
                <td className={s.number}>{money(metric.MAE)}</td>
                <td className={s.number}>{metric.R2.toFixed(4)}</td>
              </tr>
            )}</tbody>
          </table>
        </> : <p role="status">No archived metrics were returned.</p>}
      <dl className={s.metricsNotes}>
        <div><dt>MAE</dt><dd>The average size of a prediction error, ignoring whether the estimate was high or low.</dd></div>
        <div><dt>R²</dt><dd>How much of the variation in recorded fares the model explains relative to predicting the mean fare.</dd></div>
      </dl>
    </section>

    <section id="data-and-sources" tabIndex={-1} className={s.section} aria-labelledby="sources-title">
      <div className={s.sectionIntro}>
        <h2 id="sources-title">Data and sources</h2>
        <p>The source is <a href="https://www.kaggle.com/datasets/yashdharme36/airfare-ml-predicting-flight-fares">Airfare ML: Predicting Flight Fares</a>, an Indian domestic airfare dataset observed on {snapshot}.</p>
      </div>
      <p>All interactive results are historical model estimates using archived flight characteristics. A single snapshot cannot track how live prices change. Flight availability and checkout prices are outside the dataset.</p>
      <ResearchArtifacts/>
    </section>
  </main>;
}
