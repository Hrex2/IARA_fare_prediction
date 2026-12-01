import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useDocumentVisible,usePrefersReducedMotion} from './hooks/useMotion';
import s from './app.module.css';

const slides=[
  ['/hero-slot-1.svg','Aircraft at the gate'],
  ['/hero-slot-2.svg','Aircraft climbing after takeoff'],
  ['/hero-slot-3.svg','Aircraft approaching the runway']
] as const;

export function HeroSlideshow({children}:{children:ReactNode}){
  const section=useRef<HTMLElement>(null);
  const reduced=usePrefersReducedMotion();
  const visible=useDocumentVisible();
  const [index,setIndex]=useState(0);
  const [paused,setPaused]=useState(false);
  const [inView,setInView]=useState(true);
  const [ready,setReady]=useState<Set<number>>(()=>new Set([0]));
  const [failed,setFailed]=useState<Set<number>>(()=>new Set());

  useEffect(()=>{
    const node=section.current;
    if(!node||!('IntersectionObserver' in window))return;
    const observer=new IntersectionObserver(entries=>setInView(entries[0]?.isIntersecting??false),{threshold:.05});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    if(reduced)setIndex(0);
  },[reduced]);

  useEffect(()=>{
    if(reduced)return;
    const next=(index+1)%slides.length;
    const image=new Image();
    image.onload=()=>setReady(previous=>new Set(previous).add(next));
    image.onerror=()=>{
      setFailed(previous=>new Set(previous).add(next));
      setReady(previous=>new Set(previous).add(next));
    };
    image.src=slides[next][0];
    if(image.complete)image.decode().then(()=>setReady(previous=>new Set(previous).add(next))).catch(()=>{});
  },[index,reduced]);

  useEffect(()=>{
    const next=(index+1)%slides.length;
    if(reduced||paused||!visible||!inView||!ready.has(next))return;
    const timer=window.setTimeout(()=>setIndex(next),7000);
    return ()=>window.clearTimeout(timer);
  },[index,paused,visible,inView,reduced,ready]);

  const running=!reduced&&!paused&&visible&&inView;
  return <section ref={section} data-hero-slideshow className={s.hero} aria-label="IARA flight search">
    <div className={s.heroImages} aria-hidden="true">
      {slides.map(([src,label],i)=><img key={src} src={src} alt="" data-active={index===i} data-running={index===i&&running} onLoad={()=>setReady(previous=>new Set(previous).add(i))} onError={()=>{setFailed(previous=>new Set(previous).add(i));setReady(previous=>new Set(previous).add(i));}}/>)}
      <span>{failed.has(index)?'Image unavailable · ':''}{slides[index][1]} · labelled placeholder</span>
    </div>
    {children}
    {!reduced&&<button className={s.pauseSlide} type="button" aria-pressed={paused} onClick={()=>setPaused(value=>!value)}>{paused?'Resume slides':'Pause slides'}</button>}
  </section>;
}
