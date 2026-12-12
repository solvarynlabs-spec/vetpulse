import React, { useEffect, useState } from 'react';
import { ImageBackground, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Big, Headline, LivingPhoto, Reveal } from '@/components/Cinema';
import { Ionicons } from '@/components/icons';
import { Button, IconBtn, Notice, Row, T, haptic, type IonName } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { LIMITS, buyPlan, fetchPlan, type PlanState } from '@/services/billing';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { FreshTheme } from '@/theme';

const BG = '#053B2C';
const ICON: Record<string, IonName> = {
  monitoring: 'pulse', alerts: 'notifications', offline: 'cloud-download', ai: 'sparkles', vision: 'camera', vet: 'medkit', reports: 'document-text', all: 'layers',
  coop: 'people', multi: 'business', sms: 'phone-portrait', support: 'help-buoy', api: 'git-network',
} as Record<string, IonName>;
const PLANS = [
  { key: 'free' as const, price: '0', animals: LIMITS.free.animals, devices: LIMITS.free.devices, feats: ['monitoring', 'alerts', 'offline'] },
  { key: 'pro' as const, price: '2\u00A0900', animals: LIMITS.pro.animals, devices: LIMITS.pro.devices, feats: ['monitoring', 'alerts', 'offline', 'ai', 'vision', 'vet', 'reports'] },
  { key: 'coop' as const, price: '9\u00A0900', animals: LIMITS.coop.animals, devices: LIMITS.coop.devices, feats: ['all', 'multi', 'support'] },
  { key: 'enterprise' as const, price: '', animals: 0, devices: 0, feats: ['all', 'multi', 'api', 'support'] },
];
const PAY: { icon: IonName; k: string }[] = [{ icon: 'card-outline', k: 'edahabia' }, { icon: 'card-outline', k: 'cib' }];

export default function Subscription() {
  return <FreshTheme><Content /></FreshTheme>;
}

function Content() {
  const { t, lang, fmt } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const plan = useApp((s) => s.settings.plan);
  const [sel, setSel] = useState<typeof plan>(plan === 'free' ? 'pro' : plan);
  const pl = PLANS.find((x) => x.key === sel)!;
  const { payment } = useLocalSearchParams<{ payment?: string }>();
  const [state, setState] = useState<PlanState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(payment ? 'wait' : null);

  // back from the payment page: the server is asked until it knows the result
  useEffect(() => {
    let on = true;
    (async () => {
      for (let i = 0; on && i < (payment ? 10 : 2); i++) {
        const s = await fetchPlan().catch(() => null);
        if (!on) return;
        if (s) {
          setState(s);
          if (!payment) return;
          if (s.last !== 'pending') {
            setMsg(s.last === 'paid' ? 'ok' : 'no');
            if (s.last === 'paid') { setSel(s.plan); haptic.success(); }
            return;
          }
          if (payment === 'no' && i >= 2) { setMsg('no'); return; }
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
      if (on && payment) setMsg('late');
    })();
    return () => { on = false; };
  }, [payment]);

  const pay = async () => {
    if (sel !== 'pro' && sel !== 'coop') return;
    setBusy(true); setMsg(null);
    try {
      const s = await buyPlan(sel, lang);
      if (s) { setState(s); setMsg(s.last === 'paid' ? 'ok' : s.last === 'failed' ? 'no' : 'late'); }
    } catch { setMsg('err'); } finally { setBusy(false); }
  };

  const until = state?.until ? fmt.date(state.until) : '';
  const smaller = plan === 'coop' && sel === 'pro';
  const photoH = Math.round(Math.min(height * 0.5, 460));

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar style="light" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}>
        <LivingPhoto source={PHOTOS.horse_white} night={BG} from={0.4} style={{ bottom: undefined, height: photoH }} />
        <View style={{ paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: insets.top + 12 }}>
          <IconBtn tone="glass" icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))} label={t('common.back')} />
          <View style={{ height: photoH - insets.top - 220 }} />

          <Headline key={pl.key} size={60} lines={[{ text: t('plan.unlock') }, { text: t(`plan.${pl.key}`), hot: true, end: true }]} />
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
                    {on && <Ionicons name="checkmark-circle" size={18} color="#6EE7B7" />}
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
                    style={{ height: 132, borderRadius: 18, overflow: 'hidden', borderWidth: on ? 1.5 : 1, borderColor: on ? '#6EE7B7' : 'rgba(255,255,255,0.12)', backgroundColor: '#0B4C3A' }}>
                    {on ? (
                      <ImageBackground source={PHOTOS.herd_sunset} resizeMode="cover" style={{ flex: 1 }}>
                        <LinearGradient colors={['rgba(5,59,44,0.8)', 'rgba(5,59,44,0.35)']} style={{ flex: 1 }}>{body}</LinearGradient>
                      </ImageBackground>
                    ) : body}
                  </Pressable>
                </Reveal>
              );
            })}
          </View>

          <Reveal delay={860} style={{ marginTop: 18 }}>
            {!!msg && <Notice tone={msg === 'ok' ? 'success' : msg === 'no' || msg === 'err' ? 'danger' : 'info'} text={t(`pay.${msg}`)} style={{ marginBottom: 12 }} />}
            {sel === plan && (
              <View style={{ minHeight: 56, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark-circle" size={20} color="#6EE7B7" />
                <T v="bodyStrong" color="#6EE7B7">{until ? t('pay.until', { d: until }) : t('plan.current')}</T>
              </View>
            )}
            {sel === 'enterprise' && <Button title={t('plan.contact')} onPress={() => router.push('/profile/support')} />}
            {(sel === 'pro' || sel === 'coop') && (smaller
              ? <Notice text={t('pay.bigger', { d: until })} />
              : state && !state.ready
                ? <Notice text={t('pay.soon')} />
                : <Button title={sel === plan ? t('pay.renew') : t('pay.go', { p: `${pl.price} ${t('unit.da')}` })} loading={busy} onPress={pay} />)}
            {!!state?.test && <T v="caption" center color="#FCD34D" style={{ marginTop: 10 }}>{t('pay.test')}</T>}
            <T v="caption" center color="rgba(255,255,255,0.5)" style={{ marginTop: 10 }}>{t('plan.note')}</T>
          </Reveal>

          <Big size={34} ar={lang === 'ar'} style={{ marginTop: 28, marginBottom: 10 }}>{t('pay.title')}</Big>
          <View style={{ borderRadius: 18, backgroundColor: '#0B4C3A', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
            {PAY.map((m, i) => (
              <Row key={m.k} gap={14} style={{ padding: 15, borderTopWidth: i ? 1 : 0, borderColor: 'rgba(255,255,255,0.08)' }}>
                <Ionicons name={m.icon} size={21} color="#6EE7B7" />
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
