import {appCells, trainingCells, type CodeCell} from './codeCells';
import {ExplainLayout} from './ExplainLayout';
import s from './app.module.css';

const source = 'https://github.com/Hrex2/IARA_fare_prediction/blob/codex/redesign-audit/';

function Cells({cells, offset = 0}: {cells: CodeCell[]; offset?: number}) {
  return <ol className={s.notebook} start={offset + 1}>
    {cells.map((cell, index) => <li key={cell.id}>
      <article className={s.notebookCell} aria-labelledby={cell.id + '-title'}>
        <header className={s.cellTitle}>
          <span>Cell {String(offset + index + 1).padStart(2, '0')}</span>
          <h3 id={cell.id + '-title'}>{cell.title}</h3>
        </header>
        <figure className={s.cellCode}>
          <figcaption>{cell.file ? <a href={source + cell.file}>{cell.source}</a> : cell.source}</figcaption>
          <pre tabIndex={0} aria-label={cell.title + ' code'}><code>{cell.code}</code></pre>
        </figure>
        <div className={s.cellNotes}>
          <p><strong>What this cell does</strong> {cell.explanation}</p>
          <p><strong>What it produces</strong> {cell.output}</p>
        </div>
      </article>
    </li>)}
  </ol>;
}

export function ExplainCode() {
  return <ExplainLayout page="code">
    <section className={s.section} id="explainable-code" aria-labelledby="training-title">
      <div className={s.sectionIntro}>
        <h2 id="training-title">Training the fare model</h2>
        <p>These excerpts follow the Stage 3 research notebook that produced the saved model. Each box pairs the code with what it does and what comes out of it.</p>
      </div>
      <Cells cells={trainingCells}/>
    </section>
    <section className={s.section} aria-labelledby="inference-title">
      <div className={s.sectionIntro}>
        <h2 id="inference-title">Using the saved model in IARA</h2>
        <p>These cells show the code the website runs when you ask for a fare estimate or an explanation.</p>
      </div>
      <Cells cells={appCells} offset={trainingCells.length}/>
      <p className={s.note}><a href="/model#data-and-sources">See model and research downloads</a></p>
    </section>
  </ExplainLayout>;
}
