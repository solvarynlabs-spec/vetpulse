import { PDF_FOOTER } from '@/data/team';
import { ActivityIndicator } from 'react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Image } from 'expo-image';
import { AnimatedNumber, Button, Card, FadeIn, LevelPill, Notice, ProgressBar, Row, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { PlanGate } from '@/components/PlanGate';
import { AnimalPicker } from '@/components/animal';
import { LineChart, Ring } from '@/components/charts';
import { useTheme, levelColor } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useAnimals, useApp, useCurrentUser, useLive } from '@/store';
import { analyzeAnimal, ML_ENGINE_ID, type Analysis, type Finding } from '@/services/ai/analyzer';
import { fetchServerAnalysis, type ServerAnalysis } from '@/services/api';
import { tk } from '@/services/alerts';
import { PageHero } from '@/components/PageHero';
import { PHOTOS } from '@/data/photos';
import { photoSource } from '@/data/photos';
import { exportPdf, html, reportShell } from '@/services/pdf';
import type { Animal } from '@/types';
import { contactVet } from '@/services/contact';
import { SendButton } from '@/components/SendSheet';

const ICON: Record<Finding['type'], keyof typeof Ionicons.glyphMap> = { temperature: 'thermometer', cardiac: 'heart', gait: 'footsteps', activity: 'walk', behavior: 'eye', ecg: 'pulse', multivariate: 'git-network' };

export default function AiScreen() {
  return <PlanGate feat="ai" tab><AiScreenBody /></PlanGate>;
}

function AiScreenBody() {
  const params = useLocalSearchParams<{ id?: string }>();
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const animals = useAnimals();
  const latest = useLive((s) => s.latest);
  const buffer = useLive((s) => s.buffer);
  const thMap = useApp((s) => s.thresholds);
  const [id, setId] = useState<string | undefined>(params.id);
  useEffect(() => { if (params.id) setId(params.id); }, [params.id]);
  const minute = Math.floor(Date.now() / 60000);

  const herd = useMemo(
    () => animals.filter((a) => a.deviceId && (buffer[a.id]?.length ?? 0) >= 10).map((a) => ({ a, r: analyzeAnimal(a, thresholdsFor(a, thMap), latest[a.id], t, buffer[a.id]) })).sort((x, y) => y.r.overallRisk - x.r.overallRisk),
    // recompute once per minute, not on every live tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [animals.length, thMap, minute, t, Object.keys(latest).length > 0],
  );
  const sel = herd.find((x) => x.a.id === id);
  const selRealAnimal = id ? animals.find((a) => a.id === id) : undefined;

  return (
    <Screen>
      <PageHero source={PHOTOS.vet_auscultation} eyebrow={t('plan.f.ai')} title={t('ai.heroTitle')} subtitle={t('ai.sub')}>
      </PageHero>
      <Notice tone="warning" icon="shield-half-outline" text={t('ai.disclaimer')} style={{ marginTop: 14, marginBottom: 10 }} />
      <Card pad={10} style={{ marginBottom: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
        <AnimalPicker value={id} onChange={setId} allowNone withDevice />
      </ScrollView>
      </Card>

      <Row gap={10} style={{ marginTop: 10 }}>
        <Card style={{ flex: 1 }} pad={12} onPress={() => router.push('/camera')}>
          <Ionicons name="scan" size={20} color="#8B5CF6" />
          <T v="bodyStrong" style={{ marginTop: 6 }}>{t('ai.vision')}</T>
          <T v="caption">{t('ai.visionSub')}</T>
        </Card>
        <Card style={{ flex: 1 }} pad={12} onPress={() => router.push({ pathname: '/assistant', params: { id: id ?? '' } })}>
          <Ionicons name="chatbubble-ellipses" size={20} color={p.primary} />
          <T v="bodyStrong" style={{ marginTop: 6 }}>{t('quick.assistant')}</T>
          <T v="caption">{t('ai.assistantSub')}</T>
        </Card>
      </Row>

      {selRealAnimal ? <ServerAnalysisView animal={selRealAnimal} fallback={sel?.r} onBack={() => setId(undefined)} /> : sel ? <AnimalAnalysis animal={sel.a} analysis={sel.r} onBack={() => setId(undefined)} /> : (
        <>
          <SectionTitle title={t('ai.herdRisk')} />
          {herd.map(({ a, r }, i) => (
            <FadeIn key={a.id} delay={i * 40}>
              <Pressable onPress={() => { haptic.tap(); setId(a.id); }} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, backgroundColor: p.surface, borderRadius: 18, marginBottom: 10, borderWidth: 1, borderColor: p.border }}>
                <Image source={photoSource(a.photo)} style={{ width: 48, height: 48, borderRadius: 14 }} contentFit="cover" />
                <View style={{ flex: 1, gap: 4 }}>
                  <Row gap={6}><T v="bodyStrong">{a.name}</T><LevelPill level={r.overallLevel} small /></Row>
                  <T v="caption" numberOfLines={1}>{r.findings[0] && r.findings[0].risk >= 35 ? `${t(r.findings[0].titleKey)} · ${r.findings[0].risk}%` : t('ai.noAnomaly')}</T>
                  <ProgressBar value={r.overallRisk} color={levelColor(p, r.overallLevel)} height={5} />
                </View>
                <AnimatedNumber v="h3" color={levelColor(p, r.overallLevel)} value={r.overallRisk} />
              </Pressable>
            </FadeIn>
          ))}
          {herd.length === 0 && <Card><T v="small">{t('ai.noData')}</T></Card>}
        </>
      )}
    </Screen>
  );
}

function ServerAnalysisView({ animal, fallback, onBack }: { animal: Animal; fallback?: Analysis; onBack: () => void }) {
  const p = useTheme();
  const { t } = useI18n();
  const [state, setState] = useState<{ s: 'loading' } | { s: 'ok'; a: ServerAnalysis } | { s: 'error' }>({ s: 'loading' });
  const load = () => {
    setState({ s: 'loading' });
    fetchServerAnalysis(animal.id).then((a) => setState({ s: 'ok', a })).catch(() => setState({ s: 'error' }));
  };
  useEffect(load, [animal.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (state.s === 'loading') return <Card style={{ marginTop: 18, alignItems: 'center', paddingVertical: 30 }}><ActivityIndicator color={p.primary} /><T v="small" style={{ marginTop: 10 }}>{t('ai.serverLoading')}</T></Card>;
  if (state.s === 'error') {
    return (
      <View>
        <Notice tone="warning" icon="cloud-offline-outline" text={t('ai.serverDown')} style={{ marginTop: 18 }} />
        {fallback ? <AnimalAnalysis animal={animal} analysis={fallback} onBack={onBack} /> : <Button small variant="outline" title={t('ai.retry')} icon="refresh" onPress={load} style={{ marginTop: 10 }} />}
      </View>
    );
  }
  const a = state.a;
  if (a.insufficient) return <View><Notice icon="time-outline" text={t('ai.insufficient')} style={{ marginTop: 18 }} /><Button small variant="outline" title={t('ai.retry')} icon="refresh" onPress={load} style={{ marginTop: 10 }} /></View>;
  const analysis: Analysis = {
    animalId: a.animalId, date: a.date, engine: a.engine, overallRisk: a.overallRisk, overallLevel: a.overallLevel,
    findings: a.findings.map((f) => ({
      id: f.id, type: f.type as Finding['type'], level: f.level, risk: f.risk, confidence: f.confidence, titleKey: f.titleKey, params: f.params,
      explanation: tk(t, f.explanation) + (f.forecastNote ? ' ' + tk(t, f.forecastNote) : ''),
      recommendations: f.recommendations.map((r) => t(r)),
      series: { key: f.series.key as Finding['series']['key'], points: f.series.points.map((v) => (v == null ? NaN : v)).filter((v) => Number.isFinite(v)), limit: f.series.limit, baseline: f.series.baseline },
    })),
  };
  return <AnimalAnalysis animal={animal} analysis={analysis} onBack={onBack} server={a} />;
}

function ForecastCard({ a }: { a: ServerAnalysis }) {
  const p = useTheme();
  const { t } = useI18n();
  const items = (['temp', 'hr', 'activity'] as const).filter((k) => a.forecast[k]);
  if (!items.length) return null;
  const step = (a.stepMin ?? 15) * 60000;
  const lastT = a.times?.[a.times.length - 1] ?? Date.now();
  const past = (k: 'temp' | 'hr' | 'activity') => (a.findings.find((f) => f.series.key === (k === 'activity' ? 'activity' : k))?.series.points ?? []).filter((v): v is number => v != null).slice(-16);
  return (
    <Card style={{ marginTop: 12 }}>
      <Row gap={10} style={{ marginBottom: 4 }}>
        <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: p.infoSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="time-outline" size={18} color={p.info} /></View>
        <View style={{ flex: 1 }}>
          <T v="title">{t('ai.forecast')}</T>
          <T v="caption">{t('ai.forecastSub')}</T>
        </View>
      </Row>
      {items.map((k) => {
        const f = a.forecast[k]!;
        const hist = past(k);
        const data = [...hist, ...f.mean];
        const times = [...hist.map((_, i) => lastT - (hist.length - 1 - i) * step), ...f.mean.map((_, i) => lastT + (i + 1) * step)];
        const unit = k === 'temp' ? '°C' : k === 'hr' ? 'bpm' : '/100';
        const c = k === 'temp' ? '#F59E0B' : k === 'hr' ? '#EF4444' : '#10B981';
        return (
          <View key={k} style={{ marginTop: 14 }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <T v="bodyStrong" style={{ fontSize: 14 }}>{t(`param.${k}`)}</T>
              <T v="caption" color={f.etaMin ? p.danger : p.success}>{f.etaMin ? t('ai.eta', { h: (f.etaMin / 60).toFixed(1) }) : t('ai.noEta')}</T>
            </Row>
            <LineChart data={data} times={times} color={c} limit={k === 'activity' ? undefined : f.limit} limitLow={k === 'activity' ? f.limit : undefined} unit={unit} decimals={k === 'temp' ? 1 : 0} height={130} />
            <T v="caption">{t('ai.interval6h', { lo: f.lo[f.lo.length - 1].toFixed(k === 'temp' ? 1 : 0), hi: f.hi[f.hi.length - 1].toFixed(k === 'temp' ? 1 : 0), u: unit })}</T>
          </View>
        );
      })}
    </Card>
  );
}

function AnimalAnalysis({ animal, analysis, onBack, server }: { animal: Animal; analysis: Analysis; onBack: () => void; server?: ServerAnalysis }) {
  const p = useTheme();
  const { t, fmt, isRTL } = useI18n();
  const router = useRouter();
  const me = useCurrentUser();
  const [open, setOpen] = useState<string | null>(analysis.findings[0]?.id ?? null);
  const c = levelColor(p, analysis.overallLevel);

  const report = () => {
    const body = `${html.kpis([
        { v: `${analysis.overallRisk}/100`, l: t('ai.overall'), cls: analysis.overallLevel === 'critical' ? 'crit' : analysis.overallLevel === 'watch' ? 'warn' : 'ok' },
        { v: analysis.findings.filter((f) => f.level === 'critical').length, l: t('level.critical'), cls: 'crit' },
        { v: analysis.findings.filter((f) => f.level === 'watch').length, l: t('level.watch'), cls: 'warn' },
        { v: analysis.findings.length, l: t('ai.findings'), cls: 'info' },
      ])}
      <p>${fmt.dateTime(analysis.date)}</p>
      ${analysis.findings.map((f) => `<h2>${html.esc(t(f.titleKey))} ${html.badge(f.level, `${f.risk}/100`)}</h2>
        ${html.table([t('ai.param'), t('ai.value'), t('ai.baseline'), t('ai.limit')], f.params.map((x) => [t(`param.${x.key}`), x.value, x.baseline, x.limit]))}
        ${html.chart(t('ai.evidence7d'), f.series.points, { limit: f.series.limit, color: f.level === 'critical' ? '#DC2626' : f.level === 'watch' ? '#D97706' : '#059669' })}
        <p>${html.esc(f.explanation)}</p><ul>${f.recommendations.map((r) => `<li>${html.esc(r)}</li>`).join('')}</ul>`).join('')}
      ${html.note(t('ai.disclaimer'))}`;
    exportPdf(reportShell(`${t('ai.report')} — ${animal.name}`, body, { rtl: isRTL, footer: PDF_FOOTER, subtitle: animal.tag }), 'analyse.pdf');
  };

  return (
    <View>
      <Row style={{ marginTop: 18, marginBottom: 10, justifyContent: 'space-between' }}>
        <T v="caption" color={p.primary} onPress={onBack}>{isRTL ? '›' : '‹'} {t('ai.herdRisk')}</T>
      </Row>
      <Card>
        <Row gap={16}>
          <Ring value={analysis.overallRisk} size={96} stroke={10} color={c}>
            <T v="h2" color={c}>{analysis.overallRisk}</T>
            <T v="caption" style={{ fontSize: 10 }}>/100</T>
          </Ring>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="label" upper>{t('ai.overall')}</T>
            <T v="h2">{animal.name}</T>
            <LevelPill level={analysis.overallLevel} />
          </View>
        </Row>
      </Card>

      {server && <ForecastCard a={server} />}

      <SectionTitle title={t('ai.findings')} />
      {analysis.findings.map((f) => {
        const fc = levelColor(p, f.level);
        const on = open === f.id;
        return (
          <Card key={f.id} style={{ marginBottom: 12 }} onPress={() => setOpen(on ? null : f.id)}>
            <Row gap={10}>
              <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: fc + '1F', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={ICON[f.type]} size={18} color={fc} /></View>
              <View style={{ flex: 1 }}>
                <T v="title">{t(f.titleKey)}</T>
                <T v="caption">{t('ai.risk')} {f.risk}/100 · {t('ai.confidence')} {f.confidence}%</T>
              </View>
              <LevelPill level={f.level} small />
            </Row>
            <View style={{ marginTop: 10 }}><ProgressBar value={f.risk} color={fc} /></View>
            {on && (
              <View style={{ marginTop: 14 }}>
                <T v="body">{f.explanation}</T>
                <View style={{ marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, overflow: 'hidden' }}>
                  <Row style={{ backgroundColor: p.surface2, padding: 8 }}>
                    {[t('ai.param'), t('ai.value'), t('ai.baseline'), t('ai.limit')].map((h) => <T key={h} v="caption" style={{ flex: 1 }}>{h}</T>)}
                  </Row>
                  {f.params.map((x) => (
                    <Row key={x.key} style={{ padding: 8 }}>
                      <T v="small" style={{ flex: 1 }}>{t(`param.${x.key}`)}</T>
                      <T v="bodyStrong" style={{ flex: 1, fontSize: 13 }} color={fc}>{x.value}</T>
                      <T v="small" style={{ flex: 1 }}>{x.baseline}</T>
                      <T v="small" style={{ flex: 1 }}>{x.limit}</T>
                    </Row>
                  ))}
                </View>
                <T v="caption" style={{ marginTop: 14, marginBottom: 6 }}>{t('ai.evidence7d')}</T>
                <LineChart data={f.series.points} color={fc} limit={f.series.limit} baseline={f.series.baseline} height={130} decimals={f.series.key === 'temp' || f.series.key === 'asym' || f.series.key === 'ecg' ? 1 : f.series.key === 'score' ? 2 : 0} />
                <T v="bodyStrong" style={{ marginTop: 14, marginBottom: 6 }}>{t('ai.recommendations')}</T>
                {f.recommendations.map((r) => (
                  <Row key={r} gap={8} center={false} style={{ marginBottom: 6 }}>
                    <Ionicons name="checkmark-circle" size={16} color={p.primary} style={{ marginTop: 2 }} />
                    <T v="small" color={p.text} style={{ flex: 1 }}>{r}</T>
                  </Row>
                ))}
              </View>
            )}
          </Card>
        );
      })}
      {me?.role !== 'vet' && <Button title={t('ai.contactVet')} icon="medkit" variant="danger" onPress={() => contactVet(router, animal)} style={{ marginTop: 6 }} />}
      <SendButton content={() => ({
        title: `${t('tab.ai')} — ${animal.name}`, animalId: animal.id, farmId: animal.farmId, onPdf: report,
        text: [`🐾 ${animal.name} (${animal.tag}) — ${t(`level.${analysis.overallLevel}`)}`, ...analysis.findings.filter((f) => f.level !== 'normal').map((f) => `${f.level === 'critical' ? '🔴' : '🟠'} ${t(f.titleKey)} : ${f.explanation}`), t('ai.disclaimer'), '— VetPulse'].join('\n'),
      })} style={{ marginTop: 10 }} />
      <Button title={t('ai.generateReport')} icon="document-text-outline" variant="outline" onPress={report} style={{ marginTop: 10 }} />
      <Notice tone="info" text={t('ai.engineNote')} style={{ marginTop: 14 }} />
    </View>
  );
}
