import type { Lang } from './data';

const LANGS: Lang[] = ['en', 'ru', 'uz'];
const KEY = 'fitai-lang';

/** ?lang= in the address, else the last choice, else the browser language (uz / ru), else English. */
export function initialLang(): Lang {
  const q = new URLSearchParams(window.location.search).get('lang');
  if (LANGS.includes(q as Lang)) return q as Lang;
  try {
    const saved = localStorage.getItem(KEY);
    if (LANGS.includes(saved as Lang)) return saved as Lang;
  } catch { /* storage unavailable */ }
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = String(l).slice(0, 2).toLowerCase();
    if (LANGS.includes(code as Lang)) return code as Lang;
  }
  return 'en';
}

export function saveLang(lang: Lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
}
