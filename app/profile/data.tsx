import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Header, Input, Row, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { flushQueue, health } from '@/services/api';

/** The app reads the station over the Wi-Fi and relays its JSON to the VetPulse server; everything is HTTP. */
export default function DataSource() {
  const { t } = useI18n();
  const s = useApp((x) => x.settings);
  const queue = useApp((x) => x.syncQueue);
  const setSettings = useApp((x) => x.setSettings);
  const [api, setApi] = useState(s.apiUrl);
  const [status, setStatus] = useState<string>();

  const test = async () => { setStatus(t('data.testing')); const ok = await health(); setStatus(ok ? t('data.ok') : t('data.ko')); ok ? haptic.success() : haptic.error(); };

  return (
    <Screen>
      <Header title={t('profile.data')} />
      <SectionTitle title={t('data.server')} />
      <Input label={t('data.serverUrl')} icon="server-outline" value={api} onChangeText={setApi} autoCapitalize="none" keyboardType="url" placeholder="http://192.168.1.20:8000" />
      <Row gap={10}>
        <Button small title={t('common.save')} icon="checkmark" onPress={() => { setSettings({ apiUrl: api.trim().replace(/\/$/, '') }); haptic.success(); }} style={{ flex: 1 }} />
        <Button small variant="outline" title={t('data.test')} icon="pulse-outline" onPress={test} style={{ flex: 1 }} />
      </Row>
      {!!status && <T v="small" style={{ marginTop: 8 }}>{status}</T>}

      <SectionTitle title={t('data.offline')} />
      <Card>
        <T v="body">{t('data.offlineExplain')}</T>
        <T v="bodyStrong" style={{ marginTop: 10 }}>{t('data.pending', { n: queue.length })}</T>
        <Button small variant="secondary" icon="cloud-upload-outline" title={t('data.syncNow')} style={{ marginTop: 10 }} onPress={async () => { const n = await flushQueue(); setStatus(t('data.synced', { n })); }} disabled={!queue.length} />
      </Card>
      <View style={{ height: 20 }} />
    </Screen>
  );
}
