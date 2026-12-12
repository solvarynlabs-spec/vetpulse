import React from 'react';
import { View } from 'react-native';
import { T } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { BRAND } from '@/data/team';

export function Footer() {
  const p = useTheme();
  const { t } = useI18n();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, gap: 2 }}>
      <T v="caption" color={p.textFaint}>{t('brand.footer')}</T>
      <T v="caption" color={p.textFaint} style={{ fontSize: 10.5 }}>{BRAND.founders.join(' · ')}</T>
    </View>
  );
}
