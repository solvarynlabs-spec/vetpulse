import { useCallback, useMemo } from 'react';
import { I18nManager, Platform } from 'react-native';
import { useApp } from '@/store';
import type { Lang } from '@/types';
import fr from './fr';
import en from './en';
import ar from './ar';
import { wilayaName } from '@/data/wilayas';

export const DICTS: Record<Lang, Record<string, string>> = { fr, en, ar };
export const LANGS: { code: Lang; label: string; native: string }[] = [
  { code: 'fr', label: 'Français', native: 'Français' },
  { code: 'ar', label: 'Arabe', native: 'العربية' },
  { code: 'en', label: 'English', native: 'English' },
];

export type TFn = (key: string, params?: Record<string, string | number>) => string;

export function translate(lang: Lang, key: string, params?: Record<string, string | number>) {
  let s = DICTS[lang][key] ?? DICTS.fr[key] ?? key;
  if (params) for (const k of Object.keys(params)) s = s.split(`{${k}}`).join(String(params[k]));
  return s;
}

export function useI18n() {
  const lang = useApp((s) => s.settings.lang);
  const t = useCallback<TFn>((k, p) => translate(lang, k, p), [lang]);
  const isRTL = lang === 'ar';
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-GB' : 'fr-DZ';
  const fmt = useMemo(
    () => ({
      date: (d: string | number | Date) => new Date(d).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
      dateShort: (d: string | number | Date) => new Date(d).toLocaleDateString(locale, { day: '2-digit', month: 'short' }),
      time: (d: string | number | Date) => new Date(d).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
      dateTime: (d: string | number | Date) => new Date(d).toLocaleString(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
      weekday: (d: string | number | Date) => new Date(d).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
      ago: (d: string | number | Date) => {
        const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
        if (m < 1) return translate(lang, 'time.now');
        if (m < 60) return translate(lang, 'time.min', { n: m });
        if (m < 1440) return translate(lang, 'time.h', { n: Math.round(m / 60) });
        return translate(lang, 'time.d', { n: Math.round(m / 1440) });
      },
    }),
    [locale, lang],
  );
  const wil = useCallback((name?: string) => wilayaName(name, lang), [lang]);
  return { t, lang, isRTL, fmt, locale, wil };
}

/** Applies layout direction. Web switches instantly; native requires an app restart (OS constraint). */
export function applyDirection(lang: Lang): boolean {
  const rtl = lang === 'ar';
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = lang; // also stops the browser from offering its own translation
    }
    return false;
  }
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    return true; // restart needed
  }
  return false;
}
