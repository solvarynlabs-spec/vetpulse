// Documents for third parties:
//  - herd health certificate for insurers (monitoring coverage, vaccinations, alerts, vet signature block, QR to verify);
//  - printable QR health cards to stick near each animal: the vet scans it and opens the record.
import type { Alert, Animal, Farm, Lang, Reading, User } from '@/types';
import { vaccinePlan } from '@/data/vaccines';
import { html, reportShell } from './pdf';
import { PDF_FOOTER } from '@/data/team';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const QR: { toString: (text: string, opts: object, cb: (err: Error | null, svg: string) => void) => void } = require('qrcode');
const qrSvg = (text: string) => new Promise<string>((res) => QR.toString(text, { type: 'svg', margin: 0, color: { dark: '#0F172A', light: '#FFFFFF' } }, (e, svg) => res(e ? '' : svg)));

type TFn = (k: string, p?: Record<string, string | number>) => string;
const ageY = (d: string) => ((Date.now() - new Date(d).getTime()) / (365.25 * 864e5)).toFixed(1);
const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36).toUpperCase().padStart(7, '0'); };

export async function insuranceCertificate(o: { farm: Farm; owner?: User; vet?: User; animals: Animal[]; alerts: Alert[]; latest: Record<string, Reading>; t: TFn; lang: Lang; rtl: boolean; fmtDate: (d: string | number) => string }) {
  const { farm, animals, t } = o;
  const since = Date.now() - 90 * 864e5;
  const alerts = o.alerts.filter((a) => new Date(a.date).getTime() > since && animals.some((x) => x.id === a.animalId));
  const monitored = animals.filter((a) => a.deviceId).length;
  const plans = animals.map((a) => ({ a, plan: vaccinePlan(a) }));
  const upToDate = plans.filter((x) => !x.plan.some((l) => l.status === 'overdue' || l.status === 'missing')).length;
  const critical = alerts.filter((a) => a.level === 'critical').length;
  const date = new Date().toISOString();
  const certId = `VP-${hash(farm.id + date.slice(0, 10) + animals.length)}`;
  const qr = await qrSvg(`VETPULSE-CERT:${certId}:${farm.id}:${date.slice(0, 10)}:${animals.length}:${upToDate}`);
  const rows = plans.map(({ a, plan }) => {
    const r = o.latest[a.id];
    const late = plan.filter((l) => l.status === 'overdue' || l.status === 'missing').length;
    return [a.tag, a.name, t(`species.${a.species}`), `${ageY(a.birthDate)} ${t('cert.years')}`, a.deviceId ? '✓' : '—',
      late ? html.badge('watch', t('cert.late', { n: late })) : html.badge('normal', t('cert.ok')), r ? `${r.temp.toFixed(1)} °C · ${r.hr} bpm` : '—'];
  });
  const body = `
    <h2>${html.esc(t('cert.farm'))}</h2>
    <table><tr><th>${html.esc(t('cert.name'))}</th><td>${html.esc(farm.name)}</td><th>${html.esc(t('cert.wilaya'))}</th><td>${html.esc(farm.wilaya)}${farm.commune ? ' · ' + html.esc(farm.commune) : ''}</td></tr>
    <tr><th>${html.esc(t('cert.owner'))}</th><td>${html.esc(o.owner?.name ?? '—')}</td><th>${html.esc(t('cert.area'))}</th><td>${farm.areaHa} ha</td></tr></table>
    ${html.kpis([
      { v: animals.length, l: t('cert.k.animals') },
      { v: `${Math.round((monitored / Math.max(1, animals.length)) * 100)} %`, l: t('cert.k.monitored') },
      { v: `${Math.round((upToDate / Math.max(1, animals.length)) * 100)} %`, l: t('cert.k.vaccines'), cls: upToDate === animals.length ? 'ok' : 'watch' },
      { v: critical, l: t('cert.k.critical90'), cls: critical ? 'crit' : 'ok' },
    ])}
    <h2>${html.esc(t('cert.herd'))}</h2>
    ${html.table([t('cert.c.tag'), t('cert.c.name'), t('cert.c.species'), t('cert.c.age'), t('cert.c.collar'), t('cert.c.vaccines'), t('cert.c.last')], rows)}
    <h2>${html.esc(t('cert.measures'))}</h2>
    <ul><li>${html.esc(t('cert.m1'))}</li><li>${html.esc(t('cert.m2'))}</li><li>${html.esc(t('cert.m3', { n: alerts.length }))}</li></ul>
    <div style="display:flex;gap:16px;margin-top:18px;align-items:stretch">
      <div style="flex:1;border:1px solid #CBD5E1;border-radius:12px;padding:12px;min-height:110px"><b>${html.esc(t('cert.sigOwner'))}</b><br/>${html.esc(o.owner?.name ?? '')}<br/><br/>${html.esc(t('cert.date'))} : ${html.esc(o.fmtDate(date))}</div>
      <div style="flex:1;border:1px solid #CBD5E1;border-radius:12px;padding:12px;min-height:110px"><b>${html.esc(t('cert.sigVet'))}</b><br/>${html.esc(o.vet?.name ?? '……………………')}<br/>${html.esc(o.vet?.clinic ?? '')}<br/>${html.esc(t('cert.stamp'))}</div>
      <div style="width:130px;text-align:center"><div style="width:120px;height:120px">${qr}</div><div style="font-size:10px;margin-top:4px">${html.esc(certId)}</div></div>
    </div>
    ${html.note(t('cert.disclaimer'))}`;
  return reportShell(t('cert.title'), body, { rtl: o.rtl, footer: PDF_FOOTER, subtitle: `${farm.name} · ${o.fmtDate(date)} · ${certId}` });
}

export async function qrCards(o: { animals: Animal[]; t: TFn; lang: Lang; rtl: boolean; fmtDate: (d: string | number) => string }) {
  const { t } = o;
  const cards = await Promise.all(o.animals.map(async (a) => {
    const qr = await qrSvg(`VETPULSE:${a.id}:${a.tag}`);
    const plan = vaccinePlan(a).filter((l) => l.status === 'overdue' || l.status === 'missing' || l.status === 'soon');
    const treat = a.treatments.filter((x) => x.status === 'active');
    return `<div style="border:2px solid #10B981;border-radius:16px;padding:12px;display:flex;gap:12px;break-inside:avoid;margin-bottom:12px">
      <div style="width:110px;height:110px;flex:none">${qr}</div>
      <div style="flex:1;font-size:11px">
        <div style="font-size:16px;font-weight:800">${html.esc(a.name)}</div>
        <div style="color:#475569">${html.esc(a.tag)} · ${html.esc(t(`species.${a.species}`))} · ${html.esc(a.breed)}</div>
        ${a.allergies.length ? `<div style="color:#B91C1C;margin-top:4px">⚠ ${html.esc(t('cert.allergies'))} : ${html.esc(a.allergies.join(', '))}</div>` : ''}
        ${treat.length ? `<div style="margin-top:4px">💊 ${treat.map((x) => html.esc(`${x.drug}${x.withdrawalDays ? ` (${t('cert.withdrawal', { d: x.withdrawalDays })})` : ''}`)).join(', ')}</div>` : ''}
        <div style="margin-top:4px">💉 ${plan.length ? plan.map((l) => html.esc(`${l.rule.name[o.lang]} — ${l.status === 'overdue' || l.status === 'missing' ? t('cert.late', { n: 1 }) : o.fmtDate(l.due!)}`)).join(' · ') : html.esc(t('cert.ok'))}</div>
        <div style="margin-top:6px;color:#059669;font-weight:700">${html.esc(t('cert.scan'))}</div>
      </div></div>`;
  }));
  return reportShell(t('cert.cardsTitle'), `<div style="columns:2;column-gap:12px">${cards.join('')}</div>`, { rtl: o.rtl, footer: PDF_FOOTER, subtitle: o.fmtDate(Date.now()) });
}
