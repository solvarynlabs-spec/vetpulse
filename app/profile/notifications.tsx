import React, { useEffect, useState } from 'react';
import { Button, Card, Group, Header, Input, ListItem, Notice, Row, Screen, SectionTitle, T, Toggle } from '@/components/ui';
import { api } from '@/services/api';
import { Ionicons } from '@/components/icons';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { initNotifications, notificationsReady, notify } from '@/services/notify';

export default function NotificationSettings() {
  const { t } = useI18n();
  const s = useApp((x) => x.settings);
  const setSettings = useApp((x) => x.setSettings);
  const set = (p: Partial<typeof s.notif>) => setSettings({ notif: { ...s.notif, ...p } });
  const [granted, setGranted] = useState(notificationsReady());
  const [phone, setPhone] = useState(s.sms.phone);
  const [smsMsg, setSmsMsg] = useState<{ ok: boolean; text: string }>();
  const saveSms = (p: Partial<typeof s.sms>) => {
    const sms = { ...s.sms, phone: phone.trim(), ...p };
    setSettings({ sms });
    api('/me/sms', { method: 'PUT', json: sms }).then(() => setSmsMsg({ ok: true, text: t('sms.saved') })).catch(() => setSmsMsg({ ok: false, text: t('sms.offline') }));
  };
  useEffect(() => { setGranted(notificationsReady()); }, []);
  return (
    <Screen>
      <Header title={t('profile.notifications')} />
      <SectionTitle title={t('notif.levels')} style={{ marginTop: 8 }} />
      <Group>
        <ListItem icon="alert-circle" color="#DC2626" title={t('level.critical')} subtitle={t('notif.criticalSub')} right={<Toggle value={s.notif.critical} onChange={(v) => set({ critical: v })} />} />
        <ListItem icon="warning" color="#F59E0B" title={t('level.watch')} subtitle={t('notif.watchSub')} right={<Toggle value={s.notif.watch} onChange={(v) => set({ watch: v })} />} />
        <ListItem icon="checkmark-circle" color="#059669" title={t('level.normal')} subtitle={t('notif.normalSub')} right={<Toggle value={s.notif.normal} onChange={(v) => set({ normal: v })} />} last />
      </Group>
      <SectionTitle title={t('notif.delivery')} />
      <Group>
        <ListItem icon="phone-portrait-outline" title={t('notif.push')} subtitle={t('notif.pushSub')} right={<Toggle value={s.notif.push} onChange={(v) => set({ push: v })} />} />
        <ListItem icon="volume-high-outline" title={t('notif.sound')} right={<Toggle value={s.notif.sound} onChange={(v) => set({ sound: v })} />} />
        <ListItem icon="moon-outline" title={t('notif.quiet')} subtitle={t('notif.quietSub')} right={<Toggle value={s.notif.quietHours} onChange={(v) => set({ quietHours: v })} />} last />
      </Group>
      <Card style={{ marginTop: 16 }}>
        <Row gap={10}>
          <Ionicons name={granted ? 'notifications' : 'notifications-off-outline'} size={22} color={granted ? '#059669' : '#D97706'} />
          <T v="bodyStrong" style={{ flex: 1 }}>{granted ? t('notif.enabled') : t('notif.disabled')}</T>
        </Row>
        {!granted && <Button title={t('notif.enable')} icon="notifications" style={{ marginTop: 12 }} onPress={async () => setGranted(await initNotifications())} />}
        <Button title={t('notif.test')} icon="send" variant="secondary" style={{ marginTop: 10 }} onPress={async () => { await initNotifications(); setGranted(notificationsReady()); notify('🔴 Baraka — ' + t('param.temp'), t('notif.testBody'), 'critical', undefined, 'asset:cow_fleckvieh'); }} />
      </Card>
      <Notice text={t('notif.closedNote')} style={{ marginTop: 14 }} />

      <SectionTitle title={t('sms.title')} />
      <Group>
        <ListItem icon="chatbox-ellipses-outline" color="#2563EB" title={t('sms.enable')} subtitle={t('sms.enableSub')} right={<Toggle value={s.sms.enabled} onChange={(v) => saveSms({ enabled: v })} />} />
        <ListItem icon="alert-circle-outline" color="#DC2626" title={t('sms.criticalOnly')} right={<Toggle value={s.sms.criticalOnly} onChange={(v) => saveSms({ criticalOnly: v })} />} last />
      </Group>
      <Input label={t('sms.phone')} icon="call-outline" keyboardType="phone-pad" value={phone} onChangeText={setPhone} onEndEditing={() => saveSms({ phone: phone.trim() })} placeholder="+213 6xx xx xx xx" style={{ marginTop: 12 }} />
      {!!smsMsg && <Notice tone={smsMsg.ok ? 'success' : 'warning'} text={smsMsg.text} />}
      <Notice icon="information-circle-outline" text={t('sms.how')} style={{ marginTop: 8, marginBottom: 20 }} />
    </Screen>
  );
}
