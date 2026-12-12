// « Envoyer vers » : the texts sent, and the links that open each application with the message already written.
import { Platform } from 'react-native';
import type { Alert, Animal, CvResult, Farm, Reading, Thresholds } from '@/types';
import { tk } from './alerts';

type Tr = (key: string, p?: Record<string, string | number>) => string;
type Wil = (w?: string) => string;
type Fmt = { dateTime: (d: string | number) => string };
const ICON = { critical: '🔴', watch: '🟠', normal: '🟢' } as const;
const lines = (xs: (string | false | undefined | null)[]) => xs.filter(Boolean).join('\n');
const maps = (f?: Farm) => (f?.lat && f.lng ? `📍 https://maps.google.com/?q=${f.lat.toFixed(5)},${f.lng.toFixed(5)}` : undefined);
const place = (f: Farm | undefined, wil: Wil) => (f ? `🏠 ${[f.name, f.commune, wil(f.wilaya)].filter(Boolean).join(', ')}` : undefined);

export function alertText(al: Alert, a: Animal | undefined, farm: Farm | undefined, t: Tr, fmt: Fmt, wil: Wil) {
  return lines([
    `${ICON[al.level]} ${t(`level.${al.level}`)} — ${a ? `${a.name} (${a.tag})` : farm?.name ?? ''}`,
    tk(t, al.message),
    al.value && al.value !== '—' && `${t(`param.${al.param}`)} : ${al.value}`,
    `🕒 ${fmt.dateTime(al.date)}`,
    al.action && `👉 ${t(al.action)}`,
    place(farm, wil), maps(farm), '— VetPulse',
  ]);
}

export function animalText(a: Animal, r: Reading | undefined, th: Thresholds, farm: Farm | undefined, age: string, t: Tr, fmt: Fmt, wil: Wil) {
  const treat = a.treatments.filter((x) => x.status === 'active').map((x) => `${x.drug} ${x.dose}`).join(', ');
  return lines([
    `🐾 ${a.name} (${a.tag})`,
    `${t(`species.${a.species}`)} ${a.breed} · ${t(`sex.${a.sex}`)} · ${age} · ${a.weightKg} kg`,
    r && `🌡️ ${t('param.temp')} : ${r.temp.toFixed(1)} °C (${th.tempMin}–${th.tempMax})`,
    r && `❤️ ${t('param.hr')} : ${r.hr} ${t('unit.bpm')} (${th.hrMin}–${th.hrMax})`,
    r && `🕒 ${fmt.dateTime(r.t)}`,
    treat && `💊 ${treat}`,
    a.allergies.length > 0 && `⚠️ ${t('animal.allergies')} : ${a.allergies.join(', ')}`,
    place(farm, wil), '— VetPulse',
  ]);
}

export function photoText(r: CvResult, a: Animal | undefined, t: Tr, fmt: Fmt) {
  const h = r.health;
  const dangers = [...(r.dangers ?? []).map((d) => ({ title: d.title, level: d.level })), ...(h?.dangers ?? []).map((d) => ({ title: d.what, level: d.level }))];
  return lines([
    `📷 ${t('cam.result')}${a ? ` — ${a.name} (${a.tag})` : ''}`,
    `🕒 ${fmt.dateTime(r.date)}`,
    ...dangers.map((d) => `${ICON[d.level]} ${d.title}`),
    h?.summary,
    ...(h?.signs ?? []).map((s) => `• ${s.part} : ${s.seen}`),
    ...(h?.possible ?? []).map((s) => `? ${s.name}`),
    ...r.findings.map((f) => `${ICON[f.level]} ${f.title}`),
    t('ai.disclaimer'), '— VetPulse',
  ]);
}

/** 0550 12 34 56 → 213550123456 (number without + for wa.me). */
export function intl(phone?: string) {
  const d = (phone ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  return d.startsWith('0') ? `213${d.slice(1)}` : d;
}

const q = encodeURIComponent;
const ios = Platform.OS === 'ios' || (Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent));
export const LINKS = {
  whatsapp: (text: string, phone?: string) => `https://wa.me/${intl(phone)}?text=${q(text)}`,
  sms: (text: string, phone?: string) => `sms:${phone ? `+${intl(phone)}` : ''}${ios ? '&' : '?'}body=${q(text)}`,
  email: (text: string, subject: string) => `mailto:?subject=${q(subject)}&body=${q(text.replace(/\n/g, '\r\n'))}`,
  telegram: (text: string, link: string) => `https://t.me/share/url?url=${q(link)}&text=${q(text)}`,
  viber: (text: string) => `viber://forward?text=${q(text)}`,
};
