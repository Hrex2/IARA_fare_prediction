export type Query = {origin:string; destination:string; cabin:string; searched:string; departure:string; adults:string};
export type Option = {optionId:number; airline:string; flight:string|null; duration:number; fare:number; referenceDate:string};
export const money = (amount:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(amount);
export function addDays(value:string, days:number){const date=new Date(value);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);}
