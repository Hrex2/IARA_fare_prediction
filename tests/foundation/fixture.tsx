import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/styles/tokens.css';
import {Button, Input} from '../../src/components/common/controls';
import {Dialog} from '../../src/components/common/Dialog';
import {motionMs,useDocumentVisible,usePrefersReducedMotion} from '../../src/hooks/useMotion';

function Fixture(){
  const [open,setOpen]=useState(false);
  const reduced=usePrefersReducedMotion();
  const visible=useDocumentVisible();
  return <><Button onClick={()=>setOpen(true)}>Open panel</Button>
    <output>{String(reduced)} / {String(visible)} / {motionMs('--dur-base')}</output>
    <Dialog title="Test panel" placement={location.hash==='#drawer'?'edge':'center'} open={open} onDismiss={()=>setOpen(false)}>
      <label>Example<Input/></label>
    </Dialog></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
