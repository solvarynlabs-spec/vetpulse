import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Header, Notice, Pill, Row, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';

const PLANS = [
  { key: 'free' as const, price: '0', animals: 10, devices: 2, feats: ['plan.f.monitoring', 'plan.f.alerts', 'plan.f.offline'] },
  { key: 'pro' as const, price: '2 900', animals: 200, devices: 50, feats: ['plan.f.monitoring', 'plan.f.alerts', 'plan.f.offline', 'plan.f.ai', 'plan.f.vision', 'plan.f.vet', 'plan.f.reports'] },
  { key: 'coop' as const, price: '9 900', animals: 1500, devices: 300, feats: ['plan.f.all', 'plan.f.coop', 'plan.f.multi', 'plan.f.sms', 'plan.f.support'] },
  { key: 'enterprise' as const, price: '—', animals: 0, devices: 0, feats: ['plan.f.all', 'plan.f.multi', 'plan.f.api', 'plan.f.support'] },
];

export default function Subscription() {
  const p = useTheme();
  const { t } = useI18n();
  const plan = useApp((s) => s.settings.plan);
  const setSettings = useApp((s) => s.setSettings);
  return (
    <Screen>
      <Header title={t('profile.subscription')} />
      <Notice text={t('plan.note')} style={{ marginBottom: 14 }} />
      {PLANS.map((pl) => {
        const on = plan === pl.key;
        return (
          <Card key={pl.key} tone={pl.key === 'pro' ? 'night' : undefined} style={{ marginBottom: 14, borderWidth: on ? 2 : 0, borderColor: p.primary }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="h2" color={pl.key === 'pro' ? '#fff' : undefined}>{t(`plan.${pl.key}`)}</T>
              {on ? <Pill level="normal" text={t('plan.current')} /> : pl.key === 'pro' ? <Pill color="#FBBF24" bg="rgba(251,191,36,0.15)" text={t('plan.popular')} /> : null}
            </Row>
            <T v="metric" color={pl.key === 'pro' ? '#34D399' : p.primary} style={{ marginTop: 8 }}>{pl.price === '—' ? t('plan.quote') : `${pl.price} ${t('unit.da')}`}<T v="small" color={pl.key === 'pro' ? 'rgba(255,255,255,0.6)' : p.textMuted}>{pl.price === '—' ? '' : ` / ${t('plan.month')}`}</T></T>
            <T v="caption" color={pl.key === 'pro' ? 'rgba(255,255,255,0.7)' : undefined} style={{ marginBottom: 10 }}>{pl.animals ? t('plan.limits', { a: pl.animals, d: pl.devices }) : t('plan.unlimited')}</T>
            {pl.feats.map((f) => (
              <Row key={f} gap={8} style={{ marginBottom: 6 }}><Ionicons name="checkmark-circle" size={16} color="#10B981" /><T v="small" color={pl.key === 'pro' ? '#fff' : p.text}>{t(f)}</T></Row>
            ))}
            {!on && <Button title={pl.key === 'enterprise' ? t('plan.contact') : t('plan.choose')} variant={pl.key === 'pro' ? 'primary' : 'outline'} style={{ marginTop: 10 }} onPress={() => { setSettings({ plan: pl.key }); haptic.success(); }} />}
          </Card>
        );
      })}
      <SectionTitle title={t('pay.title')} />
      {[
        { icon: 'phone-portrait-outline' as const, k: 'baridimob' },
        { icon: 'card-outline' as const, k: 'cib' },
        { icon: 'business-outline' as const, k: 'coop' },
      ].map((m) => (
        <Card key={m.k} style={{ marginBottom: 8 }}>
          <Row gap={12}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={m.icon} size={20} color={p.primary} /></View>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{t(`pay.${m.k}`)}</T>
              <T v="caption">{t(`pay.${m.k}Sub`)}</T>
            </View>
          </Row>
        </Card>
      ))}
      <Notice tone="warning" text={t('pay.note')} style={{ marginTop: 4 }} />
      <View style={{ height: 10 }} />
    </Screen>
  );
}
