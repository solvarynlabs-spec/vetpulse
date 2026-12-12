import { PDF_FOOTER } from '@/data/team';
import { useApp } from '@/store';
import { exportPdf, html, reportShell } from '@/services/pdf';
import type { Consultation } from '@/types';

/** Consultation report / prescription as a printable PDF. */
export function consultationPdf(c: Consultation, t: (k: string, p?: Record<string, string | number>) => string, fmtDate: (d: string) => string, rtl: boolean) {
  const s = useApp.getState();
  const a = s.animals.find((x) => x.id === c.animalId);
  const vet = s.users.find((u) => u.id === c.vetId);
  const farm = s.farms.find((f) => f.id === a?.farmId);
  const body = `${html.table([t('animal.field'), t('animal.value')], [[t('animal.name'), a?.name ?? ''], [t('animal.tag'), a?.tag ?? ''], [t('animal.species'), a ? `${t(`species.${a.species}`)} — ${a.breed}` : ''], [t('animal.weight'), `${a?.weightKg ?? ''} kg`], [t('animal.farm'), `${farm?.name ?? ''} (${farm?.wilaya ?? ''})`], [t('consult.date'), fmtDate(c.date)], [t('consult.vet'), `${vet?.name ?? ''} — ${vet?.clinic ?? ''}`]])}
    <h2>${t('consult.reason')}</h2><p>${html.esc(c.reason)}</p>
    <h2>${t('consult.diagnosis')}</h2><p>${html.esc(c.diagnosis ?? '—')}</p>
    ${c.notes ? `<h2>${t('consult.notes')}</h2><p>${html.esc(c.notes)}</p>` : ''}
    <h2>${t('consult.prescription')}</h2>${html.table([t('animal.drug'), t('animal.dose'), t('consult.frequency'), t('consult.duration'), t('animal.withdrawal')], c.prescriptions.map((x) => [x.drug, x.dose, x.frequency, `${x.durationDays} j`, x.withdrawalDays ? `${x.withdrawalDays} j` : '—']))}
    ${a?.allergies.length ? `<p class="crit">${t('animal.allergies')} : ${html.esc(a.allergies.join(', '))}</p>` : ''}
    <div class="sig"><div>${html.esc(vet?.name ?? '')}<br/>${t('consult.signature')}</div></div>`;
  return exportPdf(reportShell(t('consult.pdfTitle'), body, { rtl, footer: PDF_FOOTER, subtitle: fmtDate(c.date) }), 'ordonnance.pdf');
}

