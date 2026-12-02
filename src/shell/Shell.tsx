import {useEffect} from 'react';
import type {Page} from './navigation';
import s from '../app.module.css';

export function Header({page}: {page: Page}) {
  useEffect(() => {
    // The React content is rendered after the browser first resolves the URL fragment.
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return <header className={s.header}>
    <div className={s.headerInner}>
      <a className={s.skip} href="#page-content">Skip to content</a>
      <a className={s.wordmark} href="/" aria-label="IARA home"><span aria-hidden="true">↗</span>IARA</a>
      <nav aria-label="Main navigation">
        <a href="/" aria-current={page === 'home' ? 'page' : undefined}>Home</a>
        <a href="/model" aria-current={page === 'model' ? 'page' : page === 'model-lab' ? 'location' : undefined}>Model</a>
        <a href="/explain/ai" aria-current={page === 'explain-ai' || page === 'explain-code' ? 'page' : undefined}>Explainable</a>
      </nav>
    </div>
  </header>;
}

export function Footer() {
  return <footer className={s.footer}>
    <span>IARA <span aria-hidden="true">/</span> Airfare research</span>
    <a href="https://github.com/Hrex2/IARA_fare_prediction">Source repository <span aria-hidden="true">↗</span></a>
  </footer>;
}

export function Missing() {
  return <main id="page-content" tabIndex={-1} className={s.page}>
    <h1>Page not found</h1>
    <p><a href="/">Return to Home</a></p>
  </main>;
}
