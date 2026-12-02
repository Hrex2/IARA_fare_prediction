import {useEffect,useState} from 'react';
import {Archive,Database,Download,FileCode2,PackageCheck} from 'lucide-react';
import s from './app.module.css';

type Artifact={key:'model'|'dataset'|'notebook'|'bundle';filename:string;mediaType:string;description:string;version:string;snapshotDate:string|null;sizeBytes:number;sha256:string};
type Catalog={version:string;partition:string;features:string[];artifacts:Artifact[]};
const icons={model:PackageCheck,dataset:Database,notebook:FileCode2,bundle:Archive};
const titles={model:'Trained Model',dataset:'Dataset',notebook:'Google Colab Notebook',bundle:'Download All'};
const actions={model:'Download model',dataset:'Download CSV',notebook:'Download notebook',bundle:'Download ZIP'};
const formatSize=(bytes:number)=>bytes>=1_000_000?`${(bytes/1_000_000).toFixed(1)} MB`:`${Math.ceil(bytes/1000)} KB`;

export default function ResearchArtifacts(){
  const [catalog,setCatalog]=useState<Catalog>();
  const [error,setError]=useState('');
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{const controller=new AbortController();fetch('/api/research/artifacts',{signal:controller.signal}).then(async response=>{if(!response.ok)throw new Error('Research downloads are temporarily unavailable.');return response.json() as Promise<Catalog>}).then(value=>{if(!controller.signal.aborted)setCatalog(value)}).catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:'Research downloads are unavailable.')}).finally(()=>{if(!controller.signal.aborted)setLoaded(true)});return()=>controller.abort()},[]);
  return <section className={s.artifactSection} aria-labelledby="research-artifacts-title" aria-label="Download model and research resources">
    <div className={s.artifactIntro}><div><p className={s.artifactEyebrow}>Open research resources</p><h2 id="research-artifacts-title">Download model and research resources</h2><p>Reproduce the saved Stage 3 L7 pipeline and inspect its held-out archive data.</p></div></div>
    {!loaded&&<p role="status" className={s.artifactMessage}>Loading research downloads…</p>}
    {error&&<p role="alert" className={s.artifactMessage}>{error} You can retry the page later.</p>}
    {catalog&&<><p className={s.artifactProvenance}>{catalog.version} · {catalog.partition}. The CSV is held-out interpolation data, not training data.</p><div className={s.artifactGrid}>{catalog.artifacts.map(item=>{const Icon=icons[item.key];return <article className={s.artifactCard} key={item.key}>
      <span className={s.artifactIcon} aria-hidden="true"><Icon size={21}/></span><div><p className={s.artifactFormat}>{item.filename.split('.').pop()?.toUpperCase()} · {formatSize(item.sizeBytes)}</p><h3>{titles[item.key]}</h3><p className={s.artifactDescription}>{item.description}</p><small>{item.version}{item.snapshotDate?` · ${item.snapshotDate}`:''}</small></div>
      <a className={s.artifactDownload} href={`/api/research/artifacts/${item.key}`} download={item.filename} aria-label={`${actions[item.key]} (${item.filename}, ${formatSize(item.sizeBytes)})`}><Download size={17} aria-hidden="true"/>{actions[item.key]}</a>
    </article>})}</div><p className={s.artifactSecurity}><strong>Trusted file warning:</strong> Python pickle files can execute code when loaded. Only open this model file from a trusted IARA release and verify its SHA-256 value.</p><p className={s.artifactSuccess} role="status">Downloads are ready. SHA-256 checksums are included in the ZIP.</p></>}
  </section>;
}

