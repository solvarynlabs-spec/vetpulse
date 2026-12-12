import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@/components/icons';
import { T } from '@/components/ui';
import { useTheme, levelColor, shadow } from '@/theme';
import { useBanner } from '@/services/notify';
import { useI18n } from '@/i18n';
import { photoSource } from '@/data/photos';

const native = Platform.OS !== 'web';

/** Animated in-app notification (slides from the top, auto-dismiss, tap to open the alert). */
export function NotificationBanner() {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const b = useBanner((s) => s.queue[0]);
  const pop = useBanner((s) => s.pop);
  const y = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!b) return;
    y.setValue(0);
    progress.setValue(0);
    Animated.spring(y, { toValue: 1, friction: 7, tension: 70, useNativeDriver: native }).start();
    Animated.timing(progress, { toValue: 1, duration: 5200, easing: Easing.linear, useNativeDriver: false }).start();
    const id = setTimeout(() => close(), 5200);
    return () => clearTimeout(id);
  }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => Animated.timing(y, { toValue: 0, duration: 220, useNativeDriver: native }).start(() => pop());
  if (!b) return null;
  const c = levelColor(p, b.level);
  return (
    <Animated.View
      style={{
        position: 'absolute', top: insets.top + 8, left: 12, right: 12, zIndex: 200, maxWidth: 560, alignSelf: 'center', width: Platform.OS === 'web' ? '94%' : undefined,
        transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-140, 0] }) }], opacity: y,
      }}
    >
      <Pressable
        onPress={() => { close(); router.push(b.threadId ? `/messages/${b.threadId}` : b.alertId ? `/alerts/${b.alertId}` : '/alerts'); }}
        style={[{ backgroundColor: p.dark ? '#111A2B' : '#FFFFFF', borderRadius: 22, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1, borderColor: p.border, overflow: 'hidden' }, shadow(p, 5)]}
      >
        <View>
          {b.photo ? <Image source={photoSource(b.photo)} style={{ width: 46, height: 46, borderRadius: 14 }} contentFit="cover" /> : <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c + '1F' }} />}
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: c, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: p.dark ? '#111A2B' : '#fff' }}>
            <Ionicons name={b.level === 'normal' ? 'checkmark' : 'warning'} size={11} color="#fff" />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T v="caption" color={c} style={{ fontSize: 10.5, fontFamily: 'Inter_700Bold' }}>VETPULSE</T>
            <T v="caption" color={p.textFaint} style={{ fontSize: 10.5 }}>· {t('time.now')}</T>
          </View>
          <T v="bodyStrong" numberOfLines={1}>{b.title}</T>
          <T v="small" numberOfLines={2}>{b.body}</T>
        </View>
        <Pressable onPress={close} hitSlop={10}><Ionicons name="close" size={18} color={p.textFaint} /></Pressable>
        <Animated.View style={{ position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: c, width: progress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] }) }} />
      </Pressable>
    </Animated.View>
  );
}
