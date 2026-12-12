import type { TFn } from '@/i18n';

/** Algerian dinars with grouped thousands, in the user's language ("12 500 DA" / "12 500 دج"). */
export const money = (t: TFn, n: number) => `${group(n)} ${t('unit.da')}`;
export const group = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
/** Demo records store "@key" instead of text so they follow the language. */
export const tx = (t: TFn, s?: string) => (s && s.startsWith('@') ? t(s.slice(1)) : s ?? '');
