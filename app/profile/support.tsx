import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Group, Header, Input, ListItem, Notice, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, uid } from '@/store';

const FAQ = ['pair', 'battery', 'offline', 'ai', 'alerts', 'vet'];

export default function Support() {
  const p = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState<string>();
  const send = () => {
    if (msg.trim().length < 10) return;
    const ticket = uid('T').slice(-6).toUpperCase();
    useApp.getState().enqueue({ method: 'POST', path: '/support/tickets', body: { id: ticket, message: msg } });
    setSent(ticket); setMsg(''); haptic.success();
  };
  return (
    <Screen>
      <Header title={t('profile.support')} />
      <SectionTitle title={t('support.faq')} style={{ marginTop: 8 }} />
      {FAQ.map((k) => (
        <Card key={k} style={{ marginBottom: 8 }} pad={14} onPress={() => setOpen(open === k ? null : k)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T v="bodyStrong" style={{ flex: 1 }}>{t(`faq.${k}.q`)}</T>
            <Ionicons name={open === k ? 'chevron-up' : 'chevron-down'} size={18} color={p.textFaint} />
          </View>
          {open === k && <T v="small" style={{ marginTop: 8 }}>{t(`faq.${k}.a`)}</T>}
        </Card>
      ))}
      <SectionTitle title={t('support.contact')} />
      <Group>
        <ListItem icon="call-outline" title={t('support.phone')} subtitle="+213 (0) 36 00 00 00" onPress={() => Linking.openURL('tel:+213360000000')} />
        <ListItem icon="logo-whatsapp" title="WhatsApp" subtitle={t('support.whatsappSub')} onPress={() => Linking.openURL('https://wa.me/213360000000')} color="#16A34A" />
        <ListItem icon="mail-outline" title={t('support.email')} subtitle="support@vetpulse.dz" onPress={() => Linking.openURL('mailto:support@vetpulse.dz')} last />
      </Group>
      <SectionTitle title={t('support.ticket')} />
      <Input value={msg} onChangeText={setMsg} multiline placeholder={t('support.ticketPh')} />
      {sent && <Notice tone="success" icon="checkmark-circle-outline" text={t('support.sent', { id: sent })} style={{ marginBottom: 10 }} />}
      <Button title={t('support.send')} icon="send" onPress={send} disabled={msg.trim().length < 10} />
      <Pressable style={{ height: 20 }} />
    </Screen>
  );
}
