import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Button, Card, EmptyState, Header, Pill, ProgressBar, Row, Screen, SectionTitle, Sheet, T, haptic } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { PlanCard } from '@/components/PlanGate';
import { useRights } from '@/services/billing';
import { WifiPanel } from '@/components/WifiPanel';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import type { Device } from '@/types';

/** Stations are found and read over the farm Wi-Fi only (HTTP + JSON). */
export default function Devices() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt } = useI18n();
  const params = useLocalSearchParams<{ pairFor?: string }>();
  const devices = useApp((s) => s.devices);
  const animals = useApp((s) => s.animals);
  const pairDevice = useApp((s) => s.pairDevice);
  const { full } = useRights();
  const [pairSheet, setPairSheet] = useState<Device | null>(null);
  const [pairAnimal, setPairAnimal] = useState<string | undefined>(params.pairFor);
  const stateColor = (s: Device['state']) => (s === 'connected' ? p.success : s === 'error' ? p.danger : p.textFaint);

  return (
    <Screen>
      <Header title={t('devices.title')} subtitle={t('devices.sub')} />
      <Card pad={14} style={{ marginBottom: 12 }} onPress={() => router.push('/scales')} accessibilityLabel={t('scale.title')}>
        <Row gap={12}>
          <Ionicons name="water" size={22} color={p.info} />
          <View style={{ flex: 1 }}><T v="bodyStrong">{t('scale.title')}</T><T v="caption">{t('tools.scalesSub')}</T></View>
          <Ionicons name="chevron-forward" size={16} color={p.textFaint} />
        </Row>
      </Card>

      {devices.length > 0 && <SectionTitle title={t('devices.mine', { n: devices.length })} />}
      {devices.map((d) => {
        const a = animals.find((x) => x.id === d.animalId);
        const c = stateColor(d.state);
        return (
          <Card key={d.id} pad={14} style={{ marginBottom: 10 }} onPress={() => router.push(`/devices/${d.id}`)} accessibilityLabel={d.name}>
            <Row gap={12}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c + '1F', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={d.state === 'connected' ? 'wifi' : 'wifi-off'} size={22} color={c} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Row gap={6}><T v="bodyStrong">{d.name}</T><Pill small color={c} bg={c + '1A'} text={t(`dev.state.${d.state}`)} /></Row>
                <T v="caption">{d.cloud ?? d.ip ?? ''} · {a ? `${t('dev.on')} ${a.name}` : t('dev.unpaired')} · {d.lastSync ? fmt.ago(d.lastSync) : '—'}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <T v="caption" color={d.battery < 20 ? p.danger : p.textMuted}>{d.battery}%</T>
                <View style={{ width: 44 }}><ProgressBar value={d.battery} height={4} color={d.battery < 20 ? p.danger : d.battery < 40 ? p.warning : p.success} /></View>
              </View>
            </Row>
          </Card>
        );
      })}
      {devices.length === 0 && <EmptyState icon="hardware-chip-outline" title={t('devices.empty')} text={t('devices.emptySub')} />}

      <SectionTitle title={t('devices.add')} />
      {full('devices') && <PlanCard room="devices" />}
      <WifiPanel onAdded={(dev) => setPairSheet(dev)} />

      <Sheet visible={!!pairSheet} onClose={() => setPairSheet(null)} title={t('dev.pairTitle')}>
        <T v="small" style={{ marginBottom: 12 }}>{t('dev.pairSub', { name: pairSheet?.name ?? '' })}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <AnimalPicker value={pairAnimal} onChange={setPairAnimal} />
        </ScrollView>
        <View style={{ height: 14 }} />
        <Button title={t('dev.pair')} icon="link" disabled={!pairAnimal || !pairSheet} onPress={() => { if (pairSheet && pairAnimal) { pairDevice(pairSheet.id, pairAnimal); haptic.success(); router.push(`/devices/${pairSheet.id}`); setPairSheet(null); } }} />
        <Button title={t('dev.later')} variant="ghost" onPress={() => setPairSheet(null)} style={{ marginTop: 6 }} />
      </Sheet>
    </Screen>
  );
}
