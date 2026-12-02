import {useId, useState} from 'react';
import {money, signedMoney} from './journey';
import s from './Charts.module.css';

type Bar = {label: string; value: number};
export type FarePrediction = {recorded: number; baseline: number; trial: number};

export function ComparisonBars({title, rows, format, scaleEnd = 0, note}: {
  title: string;
  rows: Bar[];
  format: (value: number) => string;
  scaleEnd?: number;
  note?: string;
}) {
  const id = useId();
  const lower = Math.min(0, ...rows.map(row => row.value));
  const upper = Math.max(scaleEnd, 1, ...rows.map(row => row.value));
  const position = (value: number) => 100 * (value - lower) / (upper - lower);

  return <figure className={s.figure} aria-labelledby={id}>
    <figcaption id={id}><strong>{title}</strong>{note && <p>{note}</p>}</figcaption>
    <ul className={s.bars}>
      {rows.map(({label, value}) => <li key={label}>
        <span>{label}</span>
        <span className={s.track} aria-hidden="true">
          {lower < 0 && <i className={s.zero} style={{left: position(0) + '%'}}/>}
          <i className={s.fill} style={{
            left: position(Math.min(0, value)) + '%',
            width: Math.abs(position(value) - position(0)) + '%',
          }}/>
        </span>
        <strong>{format(value)}</strong>
      </li>)}
    </ul>
    <div className={s.scale} aria-hidden="true"><div><span>{format(lower)}</span><span>{format(upper)}</span></div></div>
  </figure>;
}

export function ContributionBars({rows, label}: {rows: Bar[]; label: string}) {
  const maximum = Math.max(1, ...rows.map(row => Math.abs(row.value)));
  return <ul className={s.bars} aria-label={label}>
    {rows.map(({label: feature, value}) => <li key={feature}>
      <span>{feature}</span>
      <span className={s.track} aria-hidden="true">
        <i className={s.zero} style={{left: '50%'}}/>
        <i className={value < 0 ? s.down : s.up} style={{
          left: (value < 0 ? 50 + 50 * value / maximum : 50) + '%',
          width: 50 * Math.abs(value) / maximum + '%',
        }}/>
      </span>
      <strong>{signedMoney(value)}</strong>
    </li>)}
  </ul>;
}

const compactMoney = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1,
});

function axisStep(maximum: number) {
  const approximate = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(approximate));
  const normalized = approximate / magnitude;
  const rounded = [1, 2, 2.5, 5, 10].find(step => step >= normalized) ?? 10;
  return rounded * magnitude;
}

export function PredictionPlot({points}: {points: FarePrediction[]}) {
  const [series, setSeries] = useState<'trial' | 'baseline'>('trial');
  const label = series === 'trial' ? 'Your run' : 'Original settings';
  const id = useId();
  const maximum = Math.max(100, ...points.flatMap(row => [row.recorded, row.baseline, row.trial]));
  const step = axisStep(maximum);
  const ticks = Array.from({length: 5}, (_, index) => index * step);
  const left = 65;
  const top = 12;
  const span = 232;
  const bottom = top + span;
  const x = (fare: number) => left + fare * span / (4 * step);
  const y = (fare: number) => bottom - fare * span / (4 * step);
  const over = points.filter(row => Math.round(row[series] * 100) > Math.round(row.recorded * 100)).length;
  const under = points.filter(row => Math.round(row[series] * 100) < Math.round(row.recorded * 100)).length;
  const matches = points.length - over - under;

  if (!points.length) return null;

  return <figure className={s.figure} aria-labelledby={id}>
    <figcaption id={id}>
      <strong>Recorded vs predicted fares</strong>
      <p>Each dot is one shared test record. Estimates above the dashed line were too high. Estimates below it were too low. Both views use the same scale.</p>
    </figcaption>
    <div className={s.plotOptions} role="group" aria-label="Prediction plot model">
      <button type="button" aria-pressed={series === 'baseline'} onClick={() => setSeries('baseline')}>Original settings</button>
      <button type="button" aria-pressed={series === 'trial'} onClick={() => setSeries('trial')}>Your run</button>
    </div>
    <div className={s.plotWrap}>
      <svg className={s.plot} viewBox="0 0 321 293" role="img" aria-label={label + ': model estimate by recorded fare, both in INR'}>
        <g aria-hidden="true">
          <rect className={s.plotArea} x={left} y={top} width={span} height={span}/>
          {ticks.map(value => <g key={value}>
            <path className={s.gridLine} d={`M${left},${y(value)}h${span} M${x(value)},${top}v${span}`}/>
            <text x={x(value)} y={bottom + 17} textAnchor="middle">{compactMoney.format(value)}</text>
            <text x={left - 7} y={y(value) + 4} textAnchor="end">{compactMoney.format(value)}</text>
          </g>)}
          <path className={s.axisLine} d={`M${left},${top}V${bottom}h${span}`}/>
          <path className={s.identity} d={`M${left},${bottom}L${left + span},${top}`}/>
          <text x={left + span / 2} y={287} textAnchor="middle">Recorded fare</text>
          <text x={-(top + span / 2)} y={12} textAnchor="middle" transform="rotate(-90)">Model estimate</text>
        </g>
        {points.map((row, index) => <circle key={index} cx={x(row.recorded)} cy={y(row[series])} r={2.6}
          className={series === 'trial' ? s.trialDot : s.baselineDot}>
          <title>Recorded {money(row.recorded)} · Estimated {money(row[series])}</title>
        </circle>)}
      </svg>
      <p className={s.plotSummary} aria-live="polite">
        <span><strong>{label}</strong></span>
        <span>{over} above recorded</span><span>{under} below recorded</span><span>{matches} match to the paisa</span>
        <span className={s.guide}>Dashed line: estimate equals recorded fare</span>
      </p>
    </div>
  </figure>;
}
