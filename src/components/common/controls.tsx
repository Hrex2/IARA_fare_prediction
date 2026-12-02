import type {ComponentProps, ReactNode} from 'react';
import s from './common.module.css';

export function Button({variant='primary', className='', type='button', ...props}: ComponentProps<'button'> & {variant?:'primary'|'secondary'|'ghost'|'destructive'}) {
  return <button type={type} className={[s.button,s[variant],className].join(' ')} {...props}/>;
}
export function Input({className='',...props}:ComponentProps<'input'>) {
  return <input className={s.control+' '+className} {...props}/>;
}
export function DatePicker(props:Omit<ComponentProps<'input'>,'type'>) {
  return <Input {...props} type="date"/>;
}
export function Select({className='',...props}:ComponentProps<'select'>) {
  return <select className={s.control+' '+className} {...props}/>;
}
export function Status({error,children}:{error?:string;children:ReactNode}) {
  return <p className={s.status} role={error?'alert':'status'}>{error||children}</p>;
}
export function Disclosure({heading,children,...props}:ComponentProps<'details'> & {heading:ReactNode}) {
  return <details {...props}><summary className={s.summary}>{heading}</summary>{children}</details>;
}
