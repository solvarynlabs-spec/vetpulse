import React from 'react';
import { Card, EmptyState, Header, Row, Screen, T } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';

const ICON: Record<string, keyof typeof Ionicons.glyphMap> = { login: 'log-in-outline', add: 'add-circle-outline', edit: 'create-outline', profile: 'person-outline', device: 'hardware-chip-outline', consult: 'medkit-outline', cv: 'scan-outline', export: 'download-outline' };

export default function Activity() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const log = useApp((s) => s.activity);
  return (
    <Screen>
      <Header title={t('profile.activity')} />
      {log.length === 0 ? <EmptyState icon="time-outline" title={t('activity.empty')} /> : (
        <Card pad={0}>
          {log.map((l, i) => {
            const [kind, ...rest] = l.text.split(':');
            return (
              <Row key={l.id} gap={12} style={{ padding: 12, borderBottomWidth: i < log.length - 1 ? 1 : 0, borderColor: p.border }}>
                <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: p.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={ICON[kind] ?? 'ellipse-outline'} size={17} color={p.textMuted} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong" style={{ fontSize: 14 }}>{t(`activity.${kind}`)}</T>
                  {!!rest.join(':') && <T v="caption">{rest.join(':')}</T>}
                </View>
                <T v="caption">{fmt.dateTime(l.date)}</T>
              </Row>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
