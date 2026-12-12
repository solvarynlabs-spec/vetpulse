import React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@/components/icons';
import { T } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useSession } from '@/services/api';
import { logout } from '@/services/auth';

/** Below every screen while the session is over: alerts, messages and measurements no longer arrive. */
export function SessionBar() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const expired = useSession((s) => s.expired);
  if (!expired) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => { logout(); router.replace('/(auth)/login'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 + insets.bottom, backgroundColor: '#B45309' }}>
      <Ionicons name="log-in" size={20} color="#fff" />
      <View style={{ flex: 1 }}>
        <T v="small" color="#fff">{t('session.ended')}</T>
        <T v="bodyStrong" color="#fff">{t('session.again')}</T>
      </View>
    </Pressable>
  );
}
