export type Page = 'home' | 'model' | 'model-lab' | 'explain-ai' | 'explain-code' | 'missing';

export function routeForLocation(): Page {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const researchHashes: Record<string, string> = {
    '#research': '#evaluation',
    '#research/evaluation': '#evaluation',
    '#findings': '#evaluation',
  };

  if (path === '/research/paper') {
    url.pathname = '/model';
    url.hash = '#data-and-sources';
  } else if (path === '/research' || (path === '/' || path === '/model') && Object.hasOwn(researchHashes, url.hash)) {
    url.pathname = '/model';
    url.hash = researchHashes[url.hash] ?? '#evaluation';
  } else if (path === '/explain' || (path === '/' || path === '/model') && url.hash === '#explain') {
    url.pathname = url.hash === '#explainable-code' ? '/explain/code' : '/explain/ai';
    if (['#explain', '#explainable-ai', '#explainable-code'].includes(url.hash)) url.hash = '';
  } else if (path === '/explain/ai' || path === '/explain/code' || path === '/model/lab') {
    url.pathname = path;
  } else if (path === '/' || path === '/model') {
    url.pathname = path;
    if (url.hash === '#home') url.hash = '';
  } else {
    return 'missing';
  }

  if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  if (url.pathname === '/explain/ai') return 'explain-ai';
  if (url.pathname === '/explain/code') return 'explain-code';
  if (url.pathname === '/model/lab') return 'model-lab';
  return url.pathname === '/model' ? 'model' : 'home';
}
