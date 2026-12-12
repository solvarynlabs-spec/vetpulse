import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { T, ProgressBar } from '@/components/ui';
import { FarmForm } from '@/components/FarmForm';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';

export default function FarmSetup() {
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const user = useCurrentUser();
  const upsertFarm = useApp((s) => s.upsertFarm);
  const upsertUser = useApp((s) => s.upsertUser);
  if (!user) return null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60, width: '100%', maxWidth: 560, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <ProgressBar value={90} />
        <T v="label" upper color={p.primary} style={{ marginTop: 18 }}>{t('farm.step')}</T>
        <T v="h1" style={{ marginTop: 4 }}>{t('farm.setupTitle')}</T>
        <T v="body" color={p.textMuted} style={{ marginTop: 6, marginBottom: 22 }}>{t('farm.setupSub')}</T>
        <FarmForm
          ownerId={user.id}
          submitLabel={t('farm.finish')}
          onSubmit={(f) => {
            upsertFarm(f);
            upsertUser({ ...user, farmIds: [...user.farmIds, f.id], wilaya: f.wilaya });
            router.replace('/(tabs)');
          }}
        />
        <View style={{ height: 20 }} />
      </ScrollView>
    </SafeAreaView>
  );
}
