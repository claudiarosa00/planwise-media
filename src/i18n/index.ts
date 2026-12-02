import { useSyncExternalStore } from 'react';

/** Interface language. Portuguese (Portugal) is the source language of the app. */
export type Lang = 'pt-PT' | 'en-US';
export const LANGS: { id: Lang; label: string }[] = [{ id: 'pt-PT', label: 'Português (PT)' }, { id: 'en-US', label: 'English (US)' }];
const KEY = 'planwise-lang';

let lang: Lang = (() => { try { return localStorage.getItem(KEY) === 'en-US' ? 'en-US' : 'pt-PT'; } catch { return 'pt-PT'; } })();
const listeners = new Set<() => void>();

export const getLang = () => lang;
/** Locale for numbers and dates (follows the interface language). */
export const loc = () => lang;

export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* per visit */ }
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
}
export function onLang(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
export const useLang = () => useSyncExternalStore(onLang, getLang);
