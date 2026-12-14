// Report of one measurement session on the station. Only what was measured is written; a missing value stays "—".
import { fetchEcgStrip, fetchHistory } from './api';
import { exportPdf, html, reportShell } from './pdf';
import { stationVitals, type StationLive } from './station';
import { tk } from './alerts';
import { PDF_FOOTER } from '@/data/team';
import { thresholdsFor, useApp } from '@/store';
import type { Animal, Level } from '@/types';

type TFn = (k: string, p?: Record<string, string | number>) => string;
interface Ctx { t: TFn; rtl: boolean; date: (d: string | number) => string; time: (d: string | number) => string }
const DASH = '—';
const num = (x: number | null | undefined, n = 0) => (x == null || !Number.isFinite(x) ? DASH : x.toFixed(n));

export const hasMeasures = (live?: StationLive) => {
  const v = live?.json ? stationVitals(live.json) : undefined;
  return v?.hr != null || v?.skin != null;
};

export async function openMeasureReport({ animal, live, c }: { animal?: Animal; live?: StationLive; c: Ctx }) {
  const { t } = c;
  const s = useApp.getState();
  const j = live?.json;
  const v = j ? stationVitals(j) : undefined;
  const [history, strip] = animal
    ? await Promise.all([fetchHistory(animal.id, 24).catch(() => []), fetchEcgStrip(animal.id).catch(() => null)])
    : [[], null];
  const last = [...history].reverse().find((x) => x.hr != null || x.temp_c != null);
  // the station in front of us, otherwise the last measure received: never a mix of two moments
  const now = v && (v.hr != null || v.skin != null);
  const hr = now ? v.hr : last?.hr ?? null;
  const skin = now ? v.skin : last?.temp_c ?? null;
  const at = now ? live!.at! : last ? last.ts : null;

  const th = animal ? thresholdsFor(animal, s.thresholds) : undefined;
  const hrLevel: Level = hr == null || !th ? 'normal' : hr > th.hrMax * 1.25 ? 'critical' : hr > th.hrMax || hr < th.hrMin ? 'watch' : 'normal';
  const skinLevel: Level = skin == null || !th ? 'normal' : skin >= th.tempMax + 0.6 ? 'critical' : skin > th.tempMax ? 'watch' : 'normal';
  const level: Level = [hrLevel, skinLevel].includes('critical') ? 'critical' : [hrLevel, skinLevel].includes('watch') ? 'watch' : 'normal';
  const cls = { normal: 'ok', watch: 'warn', critical: 'crit' };
  const verdict = (x: number | null, l: Level) => (x == null || !th ? DASH : html.badge(l, t(`level.${l}`)));

  const rhythm = now ? j?.sensors.ad8232.rhythm : undefined;
  const kpa = now ? j?.sensors.fsr.pressure_kpa : undefined;
  const air = now ? j?.sensors.mlx90614.ambient_c : undefined;
  const farm = s.farms.find((f) => f.id === animal?.farmId);
  const owner = s.users.find((u) => u.id === farm?.ownerId);

  const rows: string[][] = [
    [t('param.hr'), `${num(hr)} bpm`, th ? `${th.hrMin} – ${th.hrMax} bpm` : DASH, verdict(hr, hrLevel)],
    [t('st.skin'), `${num(skin, 1)} °C`, th ? `≤ ${th.tempMax} °C` : DASH, verdict(skin, skinLevel)],
  ];
  if (air != null) rows.push([t('st.air'), `${num(air, 1)} °C`, DASH, DASH]);
  if (kpa != null) rows.push([t('st.m.fsr'), `${num(kpa, 2)} kPa`, DASH, DASH]);
  if (hr != null && rhythm?.heart_rate_min_bpm != null) rows.push([t('st.hrRange'), `${num(rhythm.heart_rate_min_bpm)} – ${num(rhythm.heart_rate_max_bpm)} bpm`, DASH, DASH]);
  if (hr != null && rhythm && rhythm.beats_analysed > 1) rows.push([t('st.regularity'), t(`st.r.${rhythm.regularity}`), DASH, DASH]);

  // the strip in front of us, otherwise the last one stored, with its own time
  const ecg = live?.online && live.ecg.length > live.fs
    ? { mv: live.ecg, fs: live.fs, at: live.at! }
    : strip && strip.samples.length > strip.fs ? { mv: strip.samples.map((x) => x / 1000), fs: strip.fs, at: strip.ts } : null;

  const pick = (k: 'hr' | 'temp_c', l: 'hr' | 'skin') => {
    const stored = history.map((x) => x[k]).filter((x): x is number => x != null);
    return stored.length > 2 ? { v: stored, from: t('mr.day') } : { v: (live?.trend ?? []).map((x) => x[l]).filter((x): x is number => x != null), from: t('mr.session') };
  };
  const hrs = pick('hr', 'hr'), temps = pick('temp_c', 'skin');
  const charts = [
    hrs.v.length > 2 ? html.chart(`${t('param.hr')} — ${hrs.from}`, hrs.v, { color: '#EF4444', limit: th?.hrMax, unit: 'bpm' }) : '',
    temps.v.length > 2 ? html.chart(`${t('st.skin')} — ${temps.from}`, temps.v, { color: '#F59E0B', limit: th?.tempMax, unit: '°C' }) : '',
  ].join('');
  const alerts = animal ? s.alerts.filter((x) => x.animalId === animal.id && Date.now() - new Date(x.date).getTime() < 864e5 && x.level !== 'normal').slice(0, 12) : [];

  const body = `
    ${animal ? `<h2>${html.esc(t('mr.animal'))}</h2>${html.table([t('animal.name'), t('animal.tag'), t('animal.breed'), t('animal.weight'), t('mr.farm')],
      [[animal.name, animal.tag, `${t(`species.${animal.species}`)} · ${animal.breed}`, animal.weightKg ? `${animal.weightKg} kg` : DASH, [farm?.name, owner?.name].filter(Boolean).join(' · ') || DASH]])}` : ''}
    <h2>${html.esc(t('mr.result'))}</h2>
    ${html.kpis([
      { v: num(hr), l: `${t('param.hr')} (bpm)`, cls: hr != null && th ? cls[hrLevel] : '' },
      { v: num(skin, 1), l: `${t('st.skin')} (°C)`, cls: skin != null && th ? cls[skinLevel] : '' },
      { v: num(air, 1), l: `${t('st.air')} (°C)` },
      { v: num(kpa, 2), l: `${t('st.m.fsr')} (kPa)` },
    ])}
    <p><b>${at ? html.esc(t('mr.at', { d: c.date(at), h: c.time(at) })) : ''}</b> ${html.esc(hr == null && skin == null ? t('mr.none') : !th ? t('mr.noAnimal') : t(`mr.${level}`))}</p>
    ${html.table([t('alerts.param'), t('alerts.measured'), t('mon.normalRange'), t('rep.status')], rows)}
    ${ecg ? `<h2>${html.esc(t('mon.ecg'))}</h2>${html.ecg(`${c.date(ecg.at)} ${c.time(ecg.at)} · ${(ecg.mv.length / ecg.fs).toFixed(0)} s`, ecg.mv, ecg.fs)}` : ''}
    ${charts ? `<h2>${html.esc(t('mr.trend'))}</h2><div class="grid2">${charts}</div>` : ''}
    ${live?.photo ? `<h2>${html.esc(t('st.camera'))}</h2><img src="${html.esc(live.photo)}" alt="" style="max-width:320px;width:100%;border-radius:14px"/>` : ''}
    ${alerts.length ? `<h2>${html.esc(t('mr.alerts'))}</h2>${html.table([t('alerts.date'), t('alerts.param'), t('alerts.severity'), t('alerts.measured')],
      alerts.map((x) => [`${c.date(x.date)} ${c.time(x.date)}`, tk(t, x.message), html.badge(x.level, t(`level.${x.level}`)), x.value]))}` : ''}
    ${html.note(`${t('st.skinNote')} ${t('mr.note')}`)}
    <div class="sig"><div>${html.esc(t('mr.sign'))}</div></div>`;
  await exportPdf(reportShell(animal ? `${t('mr.title')} — ${animal.name}` : t('mr.title'), body, { rtl: c.rtl, footer: PDF_FOOTER, subtitle: animal?.tag }), `${t('mr.file')}-${(animal?.name ?? 'station').replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`);
}
