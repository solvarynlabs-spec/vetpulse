import React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Row, T, haptic } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { PHOTOS } from '@/data/photos';

function GlassBtn({ icon, onPress, badge, label }: { icon: string; onPress: () => void; badge?: number; label: string }) {
  return (
    <Pressable accessibilityLabel={label} onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={20} color="#fff" />
      {!!badge && (
        <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: '#0b3b2c' }}>
          <T v="caption" color="#fff" style={{ fontSize: 10 }}>{badge > 99 ? '99+' : badge}</T>
        </View>
      )}
    </Pressable>
  );
}

/** Photographic header: real farm photo, greeting, quick toggles (theme, devices, alerts). */
export function TopBar({ photo = 'pasture_seraidi', subtitle, children }: { photo?: keyof typeof PHOTOS; subtitle?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { t, fmt } = useI18n();
  const user = useCurrentUser();
  const theme = useApp((s) => s.settings.theme);
  const setSettings = useApp((s) => s.setSettings);
  const unread = useApp((s) => s.alerts.filter((a) => !a.read).length);
  const h = new Date().getHours();
  const greet = h < 12 ? t('home.morning') : h < 18 ? t('home.afternoon') : t('home.evening');
  const first = user?.role === 'vet' ? user?.name.replace(/^Dr\.?\s*/, 'Dr ').split(' ').slice(0, 2).join(' ') : user?.name.split(' ')[0];
  return (
    <View style={{ marginHorizontal: -18, marginTop: -insets.top }}>
      <View style={{ height: 268 + insets.top, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: 'hidden' }}>
        <Image source={PHOTOS[photo]} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={300} />
        <LinearGradient colors={['rgba(4,47,36,0.70)', 'rgba(4,47,36,0.25)', p.dark ? 'rgba(11,17,32,0.95)' : 'rgba(4,47,36,0.78)']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, flex: 1 }}>
          <Row gap={10}>
            <Pressable onPress={() => router.push('/profile/edit')} style={{ borderRadius: 26, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' }}>
              <Avatar name={user?.name ?? '?'} size={44} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <GlassBtn icon={theme === 'dark' ? 'sunny' : 'moon'} label={t('profile.theme')} onPress={() => setSettings({ theme: theme === 'dark' ? 'light' : 'dark' })} />
            <GlassBtn icon="wifi" label={t('devices.title')} onPress={() => router.push('/devices')} />
            <GlassBtn icon="notifications" badge={unread} label={t('alerts.title')} onPress={() => router.push('/alerts')} />
          </Row>
          <View style={{ marginTop: 'auto', marginBottom: 60 }}>
            <T v="caption" color="rgba(255,255,255,0.8)" style={{ textTransform: 'capitalize' }}>{fmt.weekday(Date.now())}</T>
            <T v="h1" color="#fff" numberOfLines={1}>{greet}, {first}</T>
            {!!subtitle && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Ionicons name="location" size={14} color="#A7F3D0" />
                <T v="small" color="rgba(255,255,255,0.9)" numberOfLines={1} style={{ flex: 1 }}>{subtitle}</T>
              </View>
            )}
          </View>
        </View>
      </View>
      <View style={{ marginTop: -50, paddingHorizontal: 18 }}>{children}</View>
    </View>
  );
}
