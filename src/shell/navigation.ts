import {useEffect, useState, type MouseEvent} from 'react';

import {flushSync} from 'react-dom';
import {usePrefersReducedMotion} from '../hooks/useMotion';

const paths=['/','/explore','/research','/research/paper','/explain','/watches'] as const;
type Path=typeof paths[number];
export type Route={path:Path|'missing';hash:string};
const aliases:Record<string,string>={'#home':'/','#explore':'/explore','#research':'/research',
  '#research/evaluation':'/research#evaluation','#explain':'/explain','#watches':'/watches'};
function address(url:URL) {
  const pathname=url.pathname.replace(/\/$/,'')||'/';
  if(paths.some(p=>p===pathname) && Object.hasOwn(aliases,url.hash))return new URL(aliases[url.hash],url);
  return url;
}
function readRoute():Route {
  const url=address(new URL(location.href));
  const path=url.pathname.replace(/\/$/,'')||'/';
  return {path:paths.find(p=>p===path)??'missing',hash:url.hash};
}
export function useRoute(){
  const [route,setRoute]=useState(readRoute);
  const reduced=usePrefersReducedMotion();
  useEffect(()=>{
    const sync=()=>{
      const url=address(new URL(location.href));
      if(url.href!==location.href)history.replaceState(null,'',url);
      const next=readRoute();
      setRoute(prev=>prev.path===next.path && prev.hash===next.hash?prev:next);
    };
    sync();
    window.addEventListener('hashchange',sync);
    window.addEventListener('popstate',sync);
    return ()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);};
  },[]);
  function follow(e:MouseEvent<HTMLElement>){
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    const link=e.target instanceof Element?e.target.closest('a'):null;
    if(!link || link.target || link.hasAttribute('download'))return;
    const url=address(new URL(link.href));
    if(url.origin!==location.origin||!paths.some(path=>path===url.pathname))return;
    if(url.pathname==='/explore' && route.path==='/'){
      const form=document.querySelector<HTMLFormElement>('#fare-search');
      if(form && !form.reportValidity()){e.preventDefault();return;}
    }
    if(url.pathname===location.pathname && url.hash && url.href===link.href)return;
    e.preventDefault();
    if(url.href!==location.href)history.pushState(null,'',url);
    const next=readRoute();
    if(next.path!==route.path && !reduced && document.startViewTransition){
      document.startViewTransition(()=>flushSync(()=>setRoute(next)));
    }else setRoute(next);
  }
  return {route,follow};
}
