import readiness from '../research/price_direction/readiness.json';

export default function Direction(){
  return <section><h2>Price direction</h2>{readiness.horizons.map(h=><p key={h.days}>{h.days}-day forecast · {h.status}</p>)}</section>;
}
