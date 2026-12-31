import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '../db';
import { en, hi } from './strings';

// Language is a per-device choice, so it lives in localStorage and not in the salon record.
const LANG_KEY = 'kainchi.lang';

function savedLang(): Lang {
  return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en';
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng: savedLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});
document.documentElement.lang = savedLang();

export function setLang(lang: Lang): void {
  localStorage.setItem(LANG_KEY, lang);
  document.documentElement.lang = lang;
  void i18n.changeLanguage(lang);
}

export function currentLang(): Lang {
  return i18n.language === 'hi' ? 'hi' : 'en';
}

/** Picks the service name for the current language, falling back to the English name. */
export function localName(item: { name: string; nameHi: string }): string {
  return currentLang() === 'hi' && item.nameHi ? item.nameHi : item.name;
}

export default i18n;
