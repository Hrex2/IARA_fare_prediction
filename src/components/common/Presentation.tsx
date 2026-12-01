import {BadgeCheck, History, Layers} from 'lucide-react';
import type {ComponentProps, ReactNode} from 'react';
import s from './common.module.css';

const provenance = {
  estimate: {label:'Model estimate',icon:Layers},
  historical: {label:'Historical reference',icon:History},
  verified: {label:'Verified live price',icon:BadgeCheck},
} as const;

export function FareBadge({kind}:{kind:keyof typeof provenance}) {
  const {icon:Icon,label}=provenance[kind];
  return <span className={s.badge} data-kind={kind}><Icon aria-hidden="true" size={16}/>{label}</span>;
}
export function Card({className='',...props}:ComponentProps<'div'>) {
  return <div className={s.card+' '+className} {...props}/>;
}
export function Table({label,children,className=''}:{label:string;children:ReactNode;className?:string}) {
  return <div role="region" aria-label={label} tabIndex={0} className={s.tableScroll+' '+className}>
    <table aria-label={label}>{children}</table>
  </div>;
}
