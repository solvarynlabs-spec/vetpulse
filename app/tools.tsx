import React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@/components/icons';
import { Header, PopIn, Screen, SectionTitle, T, haptic, type IonName } from '@/components/ui';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { PHOTOS } from '@/data/photos';
import { useApp } from '@/store';

const FIRE_PHOTO = require('../assets/photos/fire/algerie_2023.jpg');

interface Tool { to: string; icon: IonName; color: string; title: string; sub: string }

function Tile({ x, i }: { x: Tool; i: number }) {
  const p = useTheme();
  const router = useRouter();
  return (
    <PopIn delay={60 + i * 40} style={{ width: '48%' }}>
      <Pressable onPress={() => { haptic.tap(); router.push(x.to as never); }}
        style={({ pressed }) => [{ borderRadius: 20, padding: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, minHeight: 120, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow(p, 1)]}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: x.color + '1A', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={x.icon} size={21} color={x.color} />
        </View>
        <T v="bodyStrong" style={{ marginTop: 10, fontSize: 14.5 }}>{x.title}</T>
        <T v="caption" numberOfLines={2} style={{ marginTop: 2 }}>{x.sub}</T>
      </Pressable>
    </PopIn>
  );
}

function Grid({ items }: { items: Tool[] }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>{items.map((x, i) => <Tile key={x.to} x={x} i={i} />)}</View>;
}

export default function Tools() {
  const { t } = useI18n();
  const router = useRouter();
  const activeFire = useApp((s) => s.fires.some((f) => f.active));
  const tool = (to: string, icon: IonName, color: string, k: string): Tool => ({ to, icon, color, title: t(`tools.${k}`), sub: t(`tools.${k}Sub`) });

  return (
    <Screen>
      <Header title={t('tools.title')} subtitle={t('tools.sub')} />

      {/* fire: the headline feature */}
      <Pressable onPress={() => { haptic.impact(); router.push(activeFire ? '/evacuation' : '/surveillance'); }} style={{ height: 190, borderRadius: 24, overflow: 'hidden' }}>
        <Image source={FIRE_PHOTO} style={{ position: 'absolute', inset: 0 } as object} contentFit="cover" />
        <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(60,8,4,0.92)']} style={{ position: 'absolute', inset: 0 } as object} />
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#EA580C', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="flame" size={19} color="#fff" /></View>
            <T v="h3" color="#fff">{activeFire ? t('tools.fireActive') : t('tools.fire')}</T>
          </View>
          <T v="small" color="rgba(255,255,255,0.85)" style={{ marginTop: 6 }}>{t('tools.fireSub')}</T>
        </View>
      </Pressable>

      <SectionTitle title={t('tools.safety')} />
      <Grid items={[
        tool('/evacuation', 'navigate', '#DC2626', 'evac'),
        tool('/surveillance', 'videocam', '#7C3AED', 'watch'),
        tool('/police', 'shield', '#1D4ED8', 'police'),
        tool('/vets', 'medkit', '#059669', 'vets'),
      ]} />

      <SectionTitle title={t('tools.health')} />
      <Grid items={[
        tool('/repro', 'heart-circle', '#DB2777', 'repro'),
        tool('/vaccines', 'medical', '#2563EB', 'vax'),
        tool('/epidemic', 'pulse', '#EA580C', 'epi'),
        tool('/weather', 'sunny', '#F59E0B', 'wx'),
        tool('/scales', 'water', '#0284C7', 'scales'),
        tool('/assistant', 'mic', '#0EA5E9', 'voice'),
      ]} />

      <SectionTitle title={t('tools.business')} />
      <Grid items={[
        tool('/souk', 'storefront', '#16A34A', 'souk'),
        tool('/finance', 'wallet', '#0F766E', 'fin'),
        tool('/reports', 'shield-checkmark', '#4F46E5', 'cert'),
        tool('/profile/notifications', 'chatbox-ellipses', '#2563EB', 'sms'),
        tool('/profile/subscription', 'ribbon', '#B45309', 'plans'),
        tool('/scan', 'qr-code', '#334155', 'qr'),
      ]} />
      <View style={{ height: 12 }} />
      <Image source={PHOTOS.herd_sunset} style={{ height: 1, opacity: 0 }} />
    </Screen>
  );
}
