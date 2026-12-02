import {useSyncExternalStore} from 'react';

const preference = () => window.matchMedia('(prefers-reduced-motion: reduce)');
function subscribePreference(notify: () => void) {
  const query = preference();
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribePreference, () => preference().matches, () => true);
}
function subscribeVisibility(notify: () => void) {
  document.addEventListener('visibilitychange', notify);
  return () => document.removeEventListener('visibilitychange', notify);
}
export function useDocumentVisible() {
  return useSyncExternalStore(subscribeVisibility, () => document.visibilityState === 'visible', () => false);
}
type Duration = '--dur-instant' | '--dur-fast' | '--dur-base' | '--dur-slow' | '--dur-hero-hold' | '--dur-hero-fade' | '--stagger';
export function motionMs(token: Duration) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const match = /^([0-9]*\.?[0-9]+)(ms|s)$/.exec(value);
  if (!match) throw new Error('Invalid CSS duration for '+token);
  return Number(match[1]) * (match[2] === 's' ? 1000 : 1);
}
