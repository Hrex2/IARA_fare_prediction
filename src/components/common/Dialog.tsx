import {useId,useLayoutEffect,useRef,type ReactNode} from 'react';
import {Button} from './controls';
import s from './common.module.css';

export function Dialog({open,onDismiss,title,children,placement='center'}:{
  open:boolean;onDismiss:()=>void;title:string;children:ReactNode;placement?:'center'|'edge'
}) {
  const ref=useRef<HTMLDialogElement>(null);
  const heading=useId();
  useLayoutEffect(()=>{
    const dialog=ref.current;
    if(!open || !dialog)return;
    const trigger=document.activeElement;
    dialog.showModal();
    return ()=>{
      dialog.close();
      if(trigger instanceof HTMLElement && trigger.isConnected)trigger.focus();
    };
  },[open]);
  return <dialog className={s.dialog} data-placement={placement} ref={ref} aria-labelledby={heading}
    onCancel={event=>{event.preventDefault();onDismiss();}}>
    <h2 id={heading}>{title}</h2>{children}
    <Button variant="secondary" onClick={onDismiss}>Close</Button>
  </dialog>;
}
