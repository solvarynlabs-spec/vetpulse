import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, Header, Notice, Row, Screen, SectionTitle, T } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { fetchWeather, heatLevel, type HeatLevel } from '@/services/weather';

const COLOR: Record<HeatLevel, string> = { comfort: '#10B981', mild: '#EAB308', moderate: '#F97316', severe: '#DC2626' };

export default function Weather() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const me = useCurrentUser();
  const farms = useApp((s) => s.farms).filter((f) => (me?.role === 'vet' || me?.farmIds.includes(f.id)));
  const cache = useApp((s) => s.weather);
  const [farmId, setFarmId] = useState(farms[0]?.id);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const farm = farms.find((f) => f.id === farmId);
  const w = farm ? cache[farm.id] : undefined;

  const load = () => {
    if (!farm) return;
    setLoading(true); setErr(false);
    fetchWeather(farm).catch(() => setErr(true)).finally(() => setLoading(false));
  };
  useEffect(() => { if (farm && (!w || Date.now() - new Date(w.fetchedAt).getTime() > 3 * 3.6e6)) load(); }, [farmId]); // eslint-disable-line react-hooks/exhaustive-deps

  const worst = w?.days.slice(0, 3).reduce((m, d) => (d.thi > m.thi ? d : m), w.days[0]);
  const lvl = worst ? heatLevel(worst.thi) : 'comfort';

  return (
    <Screen>
      <Header title={t('wx.title')} subtitle={t('wx.sub')} />
      {farms.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 12 }}>
          {farms.map((f) => <Chip key={f.id} icon="business-outline" label={f.name} active={f.id === farmId} onPress={() => setFarmId(f.id)} />)}
        </ScrollView>
      )}
      {err && <Notice tone="warning" text={t('wx.err')} style={{ marginBottom: 12 }} />}
      {worst && (
        <Card style={{ backgroundColor: COLOR[lvl], borderWidth: 0 }}>
          <Row gap={12}>
            <Ionicons name={lvl === 'comfort' ? 'sunny-outline' : 'thermometer'} size={34} color="#fff" />
            <View style={{ flex: 1 }}>
              <T v="h2" color="#fff">{t(`wx.level.${lvl}`)}</T>
              <T v="small" color="rgba(255,255,255,0.9)">{t('wx.worst', { d: fmt.date(worst.date), t: Math.round(worst.tmax), thi: worst.thi })}</T>
            </View>
          </Row>
        </Card>
      )}

      <SectionTitle title={t('wx.days')} />
      <Row gap={8}>
        {(w?.days ?? []).map((d) => {
          const l = heatLevel(d.thi);
          return (
            <Card key={d.date} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6 }}>
              <T v="caption">{fmt.date(d.date).split(' ').slice(0, 2).join(' ')}</T>
              <T v="h2" style={{ marginTop: 4 }}>{Math.round(d.tmax)}°</T>
              <T v="caption">{Math.round(d.tmin)}° · {Math.round(d.rhMax)} %</T>
              <View style={{ marginTop: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: COLOR[l] + '22' }}>
                <T v="caption" color={COLOR[l]}>THI {Math.round(d.thi)}</T>
              </View>
            </Card>
          );
        })}
      </Row>
      {!w && !err && <Card><T v="small">{t('common.loading')}</T></Card>}

      <SectionTitle title={t('wx.advice')} />
      <Card>
        {(lvl === 'comfort' ? ['wx.a.comfort'] : ['wx.a.shade', 'wx.a.water', 'wx.a.hours', 'wx.a.transport', ...(lvl === 'severe' ? ['wx.a.vet'] : [])]).map((k, i) => (
          <Row key={k} gap={10} center={false} style={{ marginBottom: 8 }}>
            <Ionicons name={['umbrella-outline', 'water-outline', 'time-outline', 'car-outline', 'medkit-outline'][i % 5]} size={18} color={p.primary} />
            <T v="small" style={{ flex: 1 }}>{t(k)}</T>
          </Row>
        ))}
      </Card>
      <Button small variant="outline" icon="refresh" title={t('wx.refresh')} loading={loading} onPress={load} style={{ marginTop: 12 }} />
      <Notice icon="information-circle-outline" text={t('wx.source')} style={{ marginTop: 12 }} />
    </Screen>
  );
}
