import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Button, Card, EmptyState, Header, Notice, Pill, Row, Screen, SectionTitle, T, type IonName } from '@/components/ui';
import { LineChart } from '@/components/charts';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { isOnline, POLL_MS, waterView, type WaterEvent, type WaterView } from '@/services/scales';

const EV: Record<WaterEvent['type'], { icon: IonName; color: string }> = {
  drop: { icon: 'trending-down', color: '#0284C7' },
  refill: { icon: 'water', color: '#059669' },
  removed: { icon: 'arrow-up-circle-outline', color: '#64748B' },
  returned: { icon: 'arrow-down-circle-outline', color: '#64748B' },
  uncertain: { icon: 'help-circle-outline', color: '#D97706' },
};

export default function WaterTracking() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [v, setV] = useState<WaterView | null>(null);
  const [err, setErr] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => waterView(id).then((x) => { setV(x); setErr(false); }).catch(() => setErr(true)).finally(() => setLoading(false)), [id]);
  useEffect(() => {
    load();
    const h = setInterval(load, POLL_MS); // new readings appear without any manual entry
    return () => clearInterval(h);
  }, [load]);

  const s = v?.scale;
  const online = s ? isOnline(s) : false;
  const sm = v?.summary;
  const evLabel = (e: WaterEvent) => t(`scale.ev.${e.type}`, { d: Math.abs(Math.round(e.deltaG ?? 0)), a: Math.round(e.fromG), b: Math.round(e.toG) });

  return (
    <Screen>
      <Header title={t('water.title')} subtitle={s ? `${s.name}${s.animalName ? ' · ' + s.animalName : ''}` : undefined} />

      {loading && !v && <Card><T v="small">{t('common.loading')}</T></Card>}
      {err && (
        <Card style={{ marginBottom: 12 }}>
          <Notice tone="danger" icon="cloud-offline-outline" text={t(v ? 'water.err.refresh' : 'scale.err.load')} />
          <Button small title={t('scale.retry')} icon="refresh" onPress={load} style={{ marginTop: 10 }} />
        </Card>
      )}

      {s && (
        <Row gap={8} wrap style={{ marginBottom: 12 }}>
          {s.simulated && <Pill icon="flask-outline" text={t('scale.simulatedData')} color="#7C3AED" bg="#7C3AED18" small />}
          <Pill icon={online ? 'radio-button-on' : 'cloud-offline-outline'} text={online ? t('scale.online') : s.lastSeen ? t('scale.offline') : t('scale.never')} level={online ? 'normal' : 'watch'} small />
          {s.lastSeen && <T v="caption">{t('scale.receivedAt', { t: fmt.dateTime(s.lastSeen), ago: fmt.ago(s.lastSeen) })}</T>}
        </Row>
      )}
      {s && !online && s.lastSeen && <Notice tone="warning" icon="time-outline" text={t('scale.offlineText', { m: Math.round(s.offlineAfterSec / 60) })} style={{ marginBottom: 12 }} />}

      {v && sm && v.points.length === 0 && <EmptyState icon="water-outline" title={t('water.noData')} text={t('water.noDataText')} />}

      {v && sm && v.points.length > 0 && (
        <>
          <Row gap={10} center={false}>
            <Card style={{ flex: 1 }}>
              <T v="label" upper>{t('water.current')}</T>
              <T v="h2" style={{ marginTop: 4 }}>{sm.currentG != null ? `${Math.round(sm.currentG)} g` : '—'}</T>
              <T v="caption">{sm.bowlPresent === false ? t('water.bowlAbsent') : sm.stable ? t('water.stable') : t('water.moving')}</T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T v="label" upper>{t('water.drop24')}</T>
              <T v="h2" color="#0284C7" style={{ marginTop: 4 }}>{`${Math.round(sm.dropG)} g`}</T>
              <T v="caption">{t('water.refills', { n: sm.refills })}</T>
            </Card>
          </Row>

          <SectionTitle title={t('water.chart24')} />
          <Card>
            <LineChart data={v.points.map((x) => x.g)} times={v.points.map((x) => x.t)} color="#0284C7" unit=" g" height={190} />
            <T v="caption" style={{ marginTop: 8 }}>{t('water.noise', { g: sm.noiseG })}</T>
          </Card>

          <SectionTitle title={t('water.events')} />
          {sm.events.length === 0 && <Card><T v="small">{t('water.noEvents')}</T></Card>}
          {[...sm.events].reverse().map((e) => (
            <Row key={`${e.type}-${e.at}`} gap={12} style={{ padding: 12, borderRadius: 16, backgroundColor: p.surface, marginBottom: 8, borderWidth: 1, borderColor: p.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: EV[e.type].color + '1A', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={EV[e.type].icon} size={18} color={EV[e.type].color} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{evLabel(e)}</T>
                <T v="caption">{fmt.dateTime(e.at)}{e.type === 'removed' || e.type === 'returned' || e.type === 'uncertain' ? ` · ${t('water.notCounted')}` : ''}</T>
              </View>
            </Row>
          ))}
        </>
      )}

      {v && v.history.some((d) => d.readings > 0) && (
        <>
          <SectionTitle title={t('water.history')} />
          {v.history.map((d) => (
            <Row key={d.from} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: p.border, justifyContent: 'space-between' }}>
              <T v="small">{fmt.dateShort(d.to - 1)}</T>
              <T v="small" color={d.readings ? p.text : p.textFaint}>{d.readings ? t('water.dayLine', { g: Math.round(d.dropG), n: d.refills }) : t('water.dayNone')}</T>
            </Row>
          ))}
        </>
      )}

      <Notice icon="information-circle-outline" text={t('water.disclaimer')} style={{ marginTop: 16 }} />
    </Screen>
  );
}
