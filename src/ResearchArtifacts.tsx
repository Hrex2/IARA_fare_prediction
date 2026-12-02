import {useApi} from './api';
import s from './app.module.css';

type Artifact = {
  key: 'model' | 'dataset' | 'notebook' | 'bundle';
  filename: string;
  sizeBytes: number;
};
const titles = {model: 'Saved Random Forest pipeline', dataset: 'Held-out interpolation CSV', notebook: 'Reproducibility notebook', bundle: 'Research artifact ZIP'};
const formatSize = (bytes: number) => bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;

export default function ResearchArtifacts() {
  const {data, error, retry} = useApi<{artifacts: Artifact[]}>('/api/research/artifacts');

  return <section className={s.downloads} aria-labelledby="downloads-title">
    <h3 id="downloads-title">Research downloads</h3>
    {error ? <div className={s.feedback}><p role="alert">Research downloads are temporarily unavailable.</p><button onClick={retry}>Retry downloads</button></div>
      : !data ? <p role="status">Loading research downloads…</p> : <>
        <ul>
          {data.artifacts.map(item => <li key={item.key}>
            <a href={`/api/research/artifacts/${item.key}`} download={item.filename}>{titles[item.key]}</a>
            <span>{formatSize(item.sizeBytes)}</span>
          </li>)}
        </ul>
        <p className={s.note}>The CSV contains held-out records. The ZIP includes SHA-256 checksums. Only load a pickle model from a source you trust.</p>
      </>}
  </section>;
}
