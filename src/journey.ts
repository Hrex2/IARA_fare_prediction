export type Option = {
  optionId: number;
  airline: string;
  flight: string | null;
  duration: number;
  fare: number;
  referenceDate: string;
};

export type Journey = {
  origin: string;
  destination: string;
  cabin: string;
  searched: string;
  departure: string;
};

export type FareResults = {
  options: Option[];
  daysLeft: number;
  days: {date: string; fare: number | null}[];
};

export function farePath(journey: Journey, view: 'day' | 'week' = 'day') {
  return '/api/fares?' + new URLSearchParams({...journey, view});
}

export function explainLink(journey: Journey, optionId: number) {
  return '/explain/ai?' + new URLSearchParams({...journey, option_id: String(optionId)});
}

export function isJourneyDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

const currency = new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR'});
const day = new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});

export const money = (amount: number) => currency.format(amount);
export const displayDate = (iso: string) => day.format(new Date(iso));
export const signedMoney = (amount: number) => money(Math.abs(amount)) === money(0)
  ? money(0)
  : (amount < 0 ? '−' : '+') + money(Math.abs(amount));

export function addDays(value: string, days: number) {
  const date = new Date(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
