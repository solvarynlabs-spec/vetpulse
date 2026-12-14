import { PDF_FOOTER } from '@/data/team';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Share } from 'react-native';
import { Button, Card, Header, Notice, Row, Screen, SectionTitle, Segmented, T } from '@/components/ui';
import { BarChart, LineChart } from '@/components/charts';
import { useHerdStats } from '@/components/herd';
import { SendButton } from '@/components/SendSheet';
import { PlanCard } from '@/components/PlanGate';
import { useRights } from '@/services/billing';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useLive } from '@/store';
import { fetchHistory } from '@/services/api';
import { exportPdf, html, reportShell } from '@/services/pdf';
import { insuranceCertificate, qrCards } from '@/services/certificates';

type Range = '7d' | '30d';
interface Point { t: number; hr: number; temp: number; activity: number }

export default function Reports() {
  const p = useTheme();
  const { t, fmt, isRTL } = useI18n();
  const { animals, levels, alerts, total, healthy, watch, critical } = useHerdStats();
  const consultations = useApp((s) => s.consultations);
  const farmsAll = useApp((s) => s.farms);
  const users = useApp((s) => s.users);
  const userId = useApp((s) => s.userId);
  const latestAll = useLive((s) => s.latest);
  const { lang } = useI18n();
  const { can } = useRights();
  const makeCertificate = async () => {
    const me = users.find((u) => u.id === userId);
    const farm = farmsAll.find((f) => me?.farmIds.includes(f.id)) ?? farmsAll.find((f) => animals.some((a) => a.farmId === f.id));
    if (!farm) return;
    const vet = users.find((u) => u.role === 'vet');
    const doc = await insuranceCertificate({ farm, owner: me?.role === 'breeder' ? me : users.find((u) => u.id === farm.ownerId), vet, animals: animals.filter((a) => a.farmId === farm.id), alerts, latest: latestAll, t, lang, rtl: isRTL, fmtDate: (d) => fmt.date(d) });
    exportPdf(doc, 'attestation-sanitaire.pdf');
  };
  const makeCards = async () => {
    exportPdf(await qrCards({ animals, t, lang, rtl: isRTL, fmtDate: (d) => fmt.date(d) }), 'cartes-qr-sante.pdf');
  };
  const thMap = useApp((s) => s.thresholds);
  const live = useLive((s) => s.buffer);
  const [range, setRange] = useState<Range>('7d');
  const hours = range === '7d' ? 168 : 720;
  const monitored = animals.filter((a) => a.deviceId);
  const ids = monitored.map((a) => a.id).join(',');
  const [stored, setStored] = useState<Record<string, Point[]>>({});
  useEffect(() => {
    let alive = true;
    if (ids) Promise.all(ids.split(',').map(async (id) => [id, (await fetchHistory(id, hours).catch(() => [])).flatMap((x) => (x.hr != null && x.temp_c != null ? [{ t: new Date(x.ts).getTime(), hr: x.hr, temp: x.temp_c, activity: x.activity ?? 0 }] : []))] as const))
      .then((all) => { if (alive) setStored(Object.fromEntries(all)); });
    return () => { alive = false; };
  }, [ids, hours]);
  const buffer = useMemo(() => Object.fromEntries(ids.split(',').map((id) => [id, (stored[id]?.length ? stored[id] : live[id] ?? []) as Point[]])), [ids, stored, live]);

  // herd health index from the readings received: share of monitored animals within thresholds, per hour
  const evolution = useMemo(() => {
    const byHour = new Map<number, { ok: number; n: number }>();
    for (const a of monitored) {
      const th = thresholdsFor(a, thMap);
      for (const r of buffer[a.id] ?? []) {
        const h = Math.floor(r.t / 3.6e6) * 3.6e6;
        const e = byHour.get(h) ?? { ok: 0, n: 0 };
        e.n++; if (r.temp <= th.tempMax && r.hr <= th.hrMax) e.ok++;
        byHour.set(h, e);
      }
    }
    const pts = [...byHour.entries()].sort((x, y) => x[0] - y[0]).map(([t0, e]) => ({ t: t0, v: Math.round((e.ok / e.n) * 100) }));
    return pts.length > 1 ? pts : null;
  }, [monitored.length, thMap, buffer]); // eslint-disable-line react-hooks/exhaustive-deps

  const perAnimal = useMemo(() => monitored.filter((a) => buffer[a.id]?.length).map((a) => {
    const h = (buffer[a.id] ?? []).map((r) => ({ temp: r.temp, hr: r.hr, activity: r.activity }));
    const avg = (k: 'temp' | 'hr' | 'activity') => (h.length ? h.reduce((s, x) => s + x[k], 0) / h.length : 0);
    return { a, temp: avg('temp'), hr: avg('hr'), act: avg('activity') };
  }), [monitored.length, hours, buffer]); // eslint-disable-line react-hooks/exhaustive-deps

  const byParam = ['temp', 'hr', 'gait', 'activity', 'geofence'].map((k) => ({ label: t(`param.${k}`).slice(0, 9), value: alerts.filter((x) => x.param === k && x.level !== 'normal').length }));

  const csv = () => {
    const rows = [['tag', 'name', 'species', 'breed', 'status', 'avg_temp_c', 'avg_hr_bpm', 'avg_activity', 'alerts', 'data_source'], ...perAnimal.map(({ a, temp, hr, act }) => [a.tag, a.name, a.species, a.breed, levels[a.id], temp.toFixed(2), hr.toFixed(0), act.toFixed(0), String(alerts.filter((x) => x.animalId === a.id).length), 'real'])];
    return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  };
  const exportCsv = async (excel: boolean) => {
    const content = excel ? '﻿' + csv().replace(/,/g, ';') : csv();
    const name = `vetpulse-rapport-${new Date().toISOString().slice(0, 10)}.${excel ? 'xls.csv' : 'csv'}`;
    if (Platform.OS === 'web') {
      const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
    } else {
      await Share.share({ title: name, message: content });
    }
    useApp.getState().log(`export:${name}`);
  };
  const summary = () => [
    `📋 ${t('rep.title')} — ${fmt.date(Date.now())}`, `${t('home.animals')} : ${total}`, `🟢 ${t('home.healthy')} : ${healthy}`, `🟠 ${t('home.watch')} : ${watch}`, `🔴 ${t('home.critical')} : ${critical}`,
    ...animals.filter((a) => levels[a.id] !== 'normal').slice(0, 15).map((a) => `${levels[a.id] === 'critical' ? '🔴' : '🟠'} ${a.name} (${a.tag})`), '— VetPulse'].join('\n');
  const exportReport = () => {
    const lv = (l: 'normal' | 'watch' | 'critical') => html.badge(l, t(`level.${l}`));
    const body = `<h2>${t('rep.summary')}</h2>${html.kpis([
        { v: total, l: t('home.animals') },
        { v: healthy, l: t('home.healthy'), cls: 'ok' },
        { v: watch, l: t('home.watch'), cls: 'warn' },
        { v: critical, l: t('home.critical'), cls: 'crit' },
      ])}
      ${evolution ? html.chart(t('rep.evolution') + ' (%)', evolution.map((x) => x.v), { min: 0, max: 100, color: '#059669', unit: '%' }) : ''}
      <div class="grid2">
        ${html.bars(t('rep.compareTemp'), perAnimal.map(({ a, temp }) => ({ label: a.name.slice(0, 7), value: temp, color: temp > thresholdsFor(a, thMap).tempMax ? '#DC2626' : '#059669' })), '°')}
        ${html.bars(t('rep.compareHr'), perAnimal.map(({ a, hr }) => ({ label: a.name.slice(0, 7), value: hr, color: hr > thresholdsFor(a, thMap).hrMax ? '#DC2626' : '#2563EB' })))}
      </div>
      <h2>${t('rep.compare')}</h2>${html.table([t('animal.name'), t('animal.tag'), t('rep.avgTemp'), t('rep.avgHr'), t('rep.avgAct'), t('rep.status')], perAnimal.map(({ a, temp, hr, act }) => [a.name, a.tag, `${temp.toFixed(1)} °C`, `${hr.toFixed(0)} bpm`, act.toFixed(0), lv(levels[a.id] ?? 'normal')]))}
      ${html.bars(t('rep.anomaliesByParam'), byParam.map((x) => ({ ...x, color: '#D97706' })))}
      <h2>${t('rep.anomalies')}</h2>${html.table([t('alerts.date'), t('animal.name'), t('alerts.param'), t('alerts.severity'), t('alerts.measured')], alerts.slice(0, 40).map((x) => [fmt.dateTime(x.date), animals.find((a) => a.id === x.animalId)?.name ?? '', t(`param.${x.param}`), lv(x.level), x.value]))}
      <h2>${t('rep.interventions')}</h2>${html.table([t('alerts.date'), t('animal.name'), t('consult.diagnosis')], consultations.map((c) => [fmt.date(c.date), animals.find((a) => a.id === c.animalId)?.name ?? '', c.diagnosis ?? c.reason]))}
      ${html.note(t('ai.disclaimer'))}`;
    exportPdf(reportShell(t('rep.title'), body, { rtl: isRTL, footer: PDF_FOOTER, subtitle: `${t(`range.${range}`)} · ${fmt.date(Date.now())}` }), 'rapport.pdf');
  };

  return (
    <Screen>
      <Header title={t('rep.title')} />
      <Segmented<Range> value={range} onChange={setRange} options={[{ key: '7d', label: t('range.7d') }, { key: '30d', label: t('range.30d') }]} />
      <SectionTitle title={t('rep.evolution')} />
      <Card>
        {evolution ? <LineChart data={evolution.map((x) => x.v)} times={evolution.map((x) => x.t)} unit="%" minY={0} maxY={100} /> : <Notice text={t('rep.realHistory')} />}
        <T v="caption" style={{ marginTop: 6 }}>{t('rep.evolutionHint')}</T>
      </Card>
      <SectionTitle title={t('rep.compareTemp')} />
      <Card><BarChart data={perAnimal.map(({ a, temp }) => ({ label: a.name.slice(0, 6), value: temp, color: temp > thresholdsFor(a, thMap).tempMax ? p.danger : p.primary }))} unit="°" /></Card>
      <SectionTitle title={t('rep.compareHr')} />
      <Card><BarChart data={perAnimal.map(({ a, hr }) => ({ label: a.name.slice(0, 6), value: hr, color: hr > thresholdsFor(a, thMap).hrMax ? p.danger : '#EF4444' }))} /></Card>
      <SectionTitle title={t('rep.anomaliesByParam')} />
      <Card><BarChart data={byParam} color={p.warning} /></Card>
      {!can('reports') ? <PlanCard feat="reports" /> : <>
      <SectionTitle title={t('rep.export')} />
      <Row gap={10}>
        <Button title={t('pdf.view')} icon="document-text-outline" onPress={exportReport} style={{ flex: 1.4 }} />
        <Button title="Excel" icon="grid-outline" variant="secondary" onPress={() => exportCsv(true)} style={{ flex: 1 }} />
        <Button title="CSV" icon="code-download-outline" variant="outline" onPress={() => exportCsv(false)} style={{ flex: 1 }} />
      </Row>
      <SendButton content={() => ({ title: t('rep.title'), text: summary(), onPdf: exportReport })} style={{ marginTop: 10 }} />
      <T v="caption" style={{ marginTop: 10 }}>{t('rep.exportNote')}</T>

      <SectionTitle title={t('cert.section')} />
      <Card>
        <T v="small" style={{ marginBottom: 12 }}>{t('cert.sectionSub')}</T>
        <Button icon="shield-checkmark-outline" title={t('cert.make')} onPress={makeCertificate} />
        <Button icon="qr-code-outline" variant="outline" title={t('cert.cards')} onPress={makeCards} style={{ marginTop: 10 }} />
      </Card>
      </>}
    </Screen>
  );
}
