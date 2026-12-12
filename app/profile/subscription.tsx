import React, { useState } from 'react';
import { ImageBackground, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LivingPhoto, PillButton, Reveal, Serif } from '@/components/Cinema';
import { Ionicons } from '@/components/icons';
import { IconBtn, Row, T, haptic, type IonName } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';

const BG = '#0D1714';
const ICON: Record<string, IonName> = {
  monitoring: 'pulse', alerts: 'notifications', offline: 'cloud-download', ai: 'sparkles', vision: 'camera', vet: 'medkit', reports: 'document-text', all: 'layers',
  coop: 'people', multi: 'business', sms: 'phone-portrait', support: 'help-buoy', api: 'git-network',
} as Record<string, IonName>;
const PLANS = [
  { key: 'free' as const, price: '0', animals: 10, devices: 2, feats: ['monitoring', 'alerts', 'offline'] },
  { key: 'pro' as const, price: '2\u00A0900', animals: 200, devices: 50, feats: ['monitoring', 'alerts', 'offline', 'ai', 'vision', 'vet', 'reports'] },
  { key: 'coop' as const, price: '9\u00A0900', animals: 1500, devices: 300, feats: ['all', 'coop', 'multi', 'sms', 'support'] },
  { key: 'enterprise' as const, price: '', animals: 0, devices: 0, feats: ['all', 'multi', 'api', 'support'] },
];
const PAY: { icon: IonName; k: string }[] = [{ icon: 'phone-portrait-outline', k: 'baridimob' }, { icon: 'card-outline', k: 'cib' }, { icon: 'business-outline', k: 'coop' }];

export default function Subscription() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const plan = useApp((s) => s.settings.plan);
  const setSettings = useApp((s) => s.setSettings);
  const [sel, setSel] = useState<typeof plan>(plan === 'free' ? 'pro' : plan);
  const pl = PLANS.find((x) => x.key === sel)!;
  const photoH = Math.round(Math.min(height * 0.5, 460));

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar style="light" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}>
        <LivingPhoto source={PHOTOS.horse_white} night={BG} from={0.4} dust={false} style={{ bottom: undefined, height: photoH }} />
        <View style={{ paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: insets.top + 12 }}>
          <IconBtn tone="glass" icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))} label={t('common.back')} />
          <View style={{ height: photoH - insets.top - 190 }} />

          <Reveal delay={250}><Serif size={36}>{t('plan.unlock')} <Serif size={36} glow>{t(`plan.${pl.key}`)}</Serif></Serif></Reveal>
          <T v="small" color="rgba(255,255,255,0.6)" style={{ marginTop: 2 }}>{pl.animals ? t('plan.limits', { a: pl.animals, d: pl.devices }) : t('plan.unlimited')}</T>
          <LinearGradient colors={['rgba(255,255,255,0.3)', 'rgba(255,255,255,0.3)', 'rgba(255,255,255,0)']} locations={[0, 0.7, 1]} start={{ x: lang === 'ar' ? 1 : 0, y: 0 }} end={{ x: lang === 'ar' ? 0 : 1, y: 0 }} style={{ height: 1, marginVertical: 14 }} />

          <View style={{ minHeight: 7 * 30 }}>
            {pl.feats.map((f, i) => (
              <Reveal key={`${pl.key}-${f}`} delay={i * 70} style={{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Ionicons name={ICON[f]} size={19} color="#fff" />
                <T v="body" color="#fff">{t(`plan.f.${f}`)}</T>
              </Reveal>
            ))}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, marginTop: 14 }}>
            {PLANS.map((x, i) => {
              const on = x.key === sel;
              const badge = x.key === plan ? t('plan.current') : x.key === 'pro' ? t('plan.popular') : undefined;
              const body = (
                <View style={{ flex: 1, padding: 15 }}>
                  <Row style={{ justifyContent: 'space-between' }} gap={6}>
                    <T v="small" color="#fff" numberOfLines={1} style={{ flex: 1 }}>{t(`plan.${x.key}`)}</T>
                    {on && <Ionicons name="checkmark-circle" size={18} color="#A7F3D0" />}
                  </Row>
                  <T v="h3" color={on ? '#fff' : 'rgba(255,255,255,0.75)'} style={{ marginTop: 4 }}>{x.price ? `${x.price} ${t('unit.da')}` : t('plan.quote')}</T>
                  {!!x.price && <T v="caption" color="rgba(255,255,255,0.6)">/ {t('plan.month')}</T>}
                  <View style={{ flex: 1 }} />
                  {!!badge && (
                    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.18)' }}><T v="caption" color="#fff">{badge}</T></View>
                  )}
                </View>
              );
              return (
                <Reveal key={x.key} delay={500 + i * 80} style={{ width: '48.2%' }}>
                  <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { haptic.tap(); setSel(x.key); }}
                    style={{ height: 132, borderRadius: 18, overflow: 'hidden', borderWidth: on ? 1.5 : 1, borderColor: on ? 'rgba(167,243,208,0.8)' : 'rgba(255,255,255,0.12)', backgroundColor: '#17241F' }}>
                    {on ? (
                      <ImageBackground source={PHOTOS.herd_sunset} resizeMode="cover" style={{ flex: 1 }}>
                        <LinearGradient colors={['rgba(6,60,44,0.78)', 'rgba(6,40,30,0.5)']} style={{ flex: 1 }}>{body}</LinearGradient>
                      </ImageBackground>
                    ) : body}
                  </Pressable>
                </Reveal>
              );
            })}
          </View>

          <Reveal delay={860} style={{ marginTop: 18 }}>
            {sel === plan
              ? <View style={{ height: 56, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark-circle" size={20} color="#6EE7B7" /><T v="bodyStrong" color="#6EE7B7">{t('plan.current')}</T></View>
              : <PillButton title={sel === 'enterprise' ? t('plan.contact') : `${t('plan.choose')} ${t(`plan.${sel}`)}`} icon="chevron-forward" onPress={() => { if (sel === 'enterprise') router.push('/profile/support'); else { setSettings({ plan: sel }); haptic.success(); } }} />}
            <T v="caption" center color="rgba(255,255,255,0.5)" style={{ marginTop: 10 }}>{t('plan.note')}</T>
          </Reveal>

          <Serif size={24} style={{ marginTop: 28, marginBottom: 10 }}>{t('pay.title')}</Serif>
          <View style={{ borderRadius: 18, backgroundColor: '#17241F', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
            {PAY.map((m, i) => (
              <Row key={m.k} gap={14} style={{ padding: 15, borderTopWidth: i ? 1 : 0, borderColor: 'rgba(255,255,255,0.08)' }}>
                <Ionicons name={m.icon} size={21} color="#A7F3D0" />
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong" color="#fff">{t(`pay.${m.k}`)}</T>
                  <T v="caption" color="rgba(255,255,255,0.6)">{t(`pay.${m.k}Sub`)}</T>
                </View>
              </Row>
            ))}
          </View>
          <T v="caption" center color="rgba(255,255,255,0.5)" style={{ marginTop: 12 }}>{t('pay.note')}</T>
        </View>
      </ScrollView>
    </View>
  );
}
