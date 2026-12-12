import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { EmptyState, Header, Screen } from '@/components/ui';
import { StationView } from '@/components/StationView';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';

export default function DeviceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useApp((s) => s.devices.find((x) => x.id === id));
  const { t } = useI18n();
  const router = useRouter();
  if (!d) return <Screen><Header /><EmptyState title={t('dev.notFound')} action={t('common.back')} onAction={() => router.back()} /></Screen>;
  return <StationView d={d} />;
}
