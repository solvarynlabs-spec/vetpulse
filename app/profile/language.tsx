import React, { useState } from 'react';
import { Ionicons } from '@/components/icons';
import { Group, Header, ListItem, Notice, Screen } from '@/components/ui';
import { LANGS, applyDirection, useI18n } from '@/i18n';
import { useApp } from '@/store';
import { useTheme } from '@/theme';

export default function Language() {
  const p = useTheme();
  const { t, lang } = useI18n();
  const setSettings = useApp((s) => s.setSettings);
  const [restart, setRestart] = useState(false);
  return (
    <Screen>
      <Header title={t('profile.language')} />
      <Group>
        {LANGS.map((l, i) => (
          <ListItem key={l.code} icon="language-outline" title={l.native} subtitle={l.code === 'ar' ? t('lang.rtl') : undefined}
            right={lang === l.code ? <Ionicons name="checkmark-circle" size={22} color={p.primary} /> : <></>}
            onPress={() => { setSettings({ lang: l.code }); setRestart(applyDirection(l.code)); }} last={i === LANGS.length - 1} />
        ))}
      </Group>
      {restart && <Notice tone="warning" icon="refresh-outline" text={t('lang.restart')} style={{ marginTop: 14 }} />}
    </Screen>
  );
}
