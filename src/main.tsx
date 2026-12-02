import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Explain} from './Explain';
import {ExplainCode} from './ExplainCode';
import {Home} from './Home';
import {Model} from './Model';
import {ModelLab} from './ModelLab';
import {Footer, Header, Missing} from './shell/Shell';
import {routeForLocation} from './shell/navigation';
import './styles/tokens.css';
import s from './app.module.css';

const page = routeForLocation();
const titles = {home: 'Check a flight fare', model: 'Model', 'model-lab': 'Model Lab', 'explain-ai': 'Explainable AI', 'explain-code': 'Explainable Code', missing: 'Page not found'};
document.title = titles[page] + ' | IARA';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className={s.site}>
      <Header page={page}/>
      {page === 'home' ? <Home/> : page === 'model' ? <Model/> : page === 'model-lab' ? <ModelLab/> : page === 'explain-ai' ? <Explain/>
        : page === 'explain-code' ? <ExplainCode/> : <Missing/>}
      <Footer/>
    </div>
  </StrictMode>
);
