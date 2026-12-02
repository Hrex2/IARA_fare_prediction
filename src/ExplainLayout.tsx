import type {ReactNode} from 'react';
import s from './app.module.css';

const pages = [
  {id: 'ai', title: 'Explainable AI', description: 'See what moved one fare estimate and check how well a simpler model follows it.'},
  {id: 'code', title: 'Explainable Code', description: 'Read IARA’s Python in notebook-style cells, from setting up the libraries to explaining a prediction.'},
] as const;

export function ExplainLayout({page, children}: {page: 'ai' | 'code'; children: ReactNode}) {
  const current = page === 'ai' ? pages[0] : pages[1];
  const search = window.location.search;

  return <main id="page-content" tabIndex={-1} className={s.page}>
    <header className={s.explainIntro}>
      <p className={s.eyebrow}>Explainable · Stage 3 L7</p>
      <h1>{current.title}</h1>
      <p>{current.description}</p>
    </header>
    <nav aria-label="Explainable pages" className={s.explainNav}>
      {pages.map(item => <a key={item.id} href={'/explain/' + item.id + search} aria-current={page === item.id ? 'page' : undefined}>
        {item.title}
      </a>)}
    </nav>
    {children}
  </main>;
}
