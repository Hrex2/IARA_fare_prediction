import {useEffect,useRef,useState,type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {Menu,Plane} from 'lucide-react';
import {Dialog} from '../components/common/Dialog';
import {motionMs,usePrefersReducedMotion} from '../hooks/useMotion';
import type {Route} from './navigation';
import s from './shell.module.css';

function researchEntry(){
  try{return sessionStorage.getItem('iara-research-tab')==='paper'?'/research/paper':'/research';}
  catch{return '/research';}
}
export function Header({route}:{route:Route}){
  const [open,setOpen]=useState(false);
  const research=route.path.startsWith('/research');
  const links=[['/','Home'],['/explore','Explore'],[researchEntry(),'Research'],['/watches','Watches']];
  const quick=route.path==='/'?'Explore':route.path==='/explore'?'Research':'Home';
  const nav=(mobile:boolean)=>links.map(([href,label])=><a key={label} href={href}
    data-quick={label===quick} aria-current={(label==='Research'?research:href===route.path)?'page':undefined}
    onClick={mobile?()=>flushSync(()=>setOpen(false)):undefined}>{label}</a>);
  useEffect(()=>{
    const desktop=window.matchMedia('(min-width: 41rem)');
    const resize=()=>{if(desktop.matches)setOpen(false);};
    desktop.addEventListener('change',resize);
    return ()=>desktop.removeEventListener('change',resize);
  },[]);
  return <header className={s.header}>
    <a className={s.skip} href="#page-content" onClick={e=>{e.preventDefault();document.getElementById('page-content')?.focus();}}>Skip to content</a>
    <a href="/" className={s.brand} aria-label="IARA home"><Plane aria-hidden="true"/> IARA</a>
    <nav className={s.nav} aria-label="Main navigation">{nav(false)}</nav>
    <button className={s.menu} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><Menu size={18}/> Menu</button>
    <Dialog placement="edge" title="Navigation" open={open} onDismiss={()=>setOpen(false)}>
      <nav className={s.menuLinks} aria-label="Mobile navigation">{nav(true)}</nav>
    </Dialog>
  </header>;
}
export function Content({route,ready,children}:{route:Route;ready:boolean;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  const previous=useRef('');
  const reduced=usePrefersReducedMotion();
  useEffect(()=>{
    if(!ready)return;
    const key=route.path+route.hash;
    if(previous.current===key)return;
    const changed=previous.current!=='';
    previous.current=key;
    const target=(route.hash && document.getElementById(route.hash.slice(1))) || ref.current?.querySelector('h1');
    if(target && (changed || route.hash)){
      target.tabIndex=-1;target.focus({preventScroll:true});
      if(route.hash)target.scrollIntoView();else window.scrollTo(0,0);
    }
    if(changed && !reduced && !('startViewTransition' in document) && ref.current){
      const ms=motionMs('--dur-fast');
      const fade=ref.current.animate([{opacity:0},{opacity:1}],{duration:ms});
      return ()=>fade.cancel();
    }
  },[route.path,route.hash,ready,reduced]);
  return <div id="page-content" ref={ref} tabIndex={-1}>{children}</div>;
}
export function ResearchNav({paper}:{paper:boolean}){
  useEffect(()=>{try{sessionStorage.setItem('iara-research-tab',paper?'paper':'experiment');}catch{/* Storage can be disabled. */}},[paper]);
  return <nav aria-label="Research sections" className={s.researchNav}>
    <a href="/research" aria-current={!paper?'page':undefined}>Experiment</a>
    <a href="/research/paper" aria-current={paper?'page':undefined}>Research paper</a>
  </nav>;
}
export function Paper(){
  return <main className={s.notice}><h1>Research paper</h1>
    <p>The IEEE manuscript was not included in this checkout, so its text and figures are not reproduced here.</p>
    <p>When the original manuscript is supplied, this page can link to that source and provide an accessible reading view. The held-out experiment remains available separately.</p>
    <a href="/research">View the held-out experiment</a></main>;
}
export function Footer(){
  return <footer className={s.footer}><span>IARA · Airfare research</span>
    <a href="/research#evaluation">Model evaluation</a>
    <a href="https://www.kaggle.com/datasets/yashdharme36/airfare-ml-predicting-flight-fares">Dataset source</a>
  </footer>;
}
export function Missing(){
  return <main className={s.notice}><h1>Page not found</h1><p>This address has no IARA page.</p><a href="/">Return to fare search</a></main>;
}
