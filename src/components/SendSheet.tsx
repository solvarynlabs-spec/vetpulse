import React, { useState } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Button, Group, ListItem, Notice, SectionTitle, Sheet, T, haptic } from '@/components/ui';
import { PDF_FOOTER } from '@/data/team';
import { useI18n } from '@/i18n';
import { exportPdf, html, reportShell } from '@/services/pdf';
import { smallPhoto } from '@/services/photo';
import { LINKS } from '@/services/send';
import { openThread } from '@/services/share';
import { uid, useApp, useCurrentUser } from '@/store';
import { useTheme } from '@/theme';

export interface SendContent { title: string; text: string; image?: string; animalId?: string; farmId?: string; onPdf?: () => void }

/** « Envoyer vers » button and its list of choices: VetPulse, WhatsApp, SMS, e-mail, Telegram, Viber, other apps, copy, PDF. */
export function SendButton({ content, variant = 'secondary', style }: { content: () => SendContent; variant?: 'primary' | 'secondary' | 'outline'; style?: React.ComponentProps<typeof Button>['style'] }) {
  const { t } = useI18n();
  const [c, setC] = useState<SendContent | null>(null);
  return (
    <>
      <Button title={t('send.title')} icon="send" variant={variant} onPress={() => { haptic.tap(); setC(content()); }} style={style} />
      <SendSheet content={c} onClose={() => setC(null)} />
    </>
  );
}

export function SendSheet({ content, onClose }: { content: SendContent | null; onClose: () => void }) {
  const p = useTheme();
  const router = useRouter();
  const { t, isRTL } = useI18n();
  const me = useCurrentUser();
  const users = useApp((s) => s.users);
  const vetIds = useApp((s) => s.vetIds);
  const farms = useApp((s) => s.farms);
  const animals = useApp((s) => s.animals);
  const [note, setNote] = useState<{ text: string; ok: boolean }>();
  const [sent, setSent] = useState<string[]>([]);
  if (!me || !content) return null;
  const { title, text, image, animalId, farmId } = content;
  const vet = me.role === 'vet';

  // breeder → the vets they chose; vet → the breeder of this animal
  const owner = farms.find((f) => f.id === (farmId ?? animals.find((a) => a.id === animalId)?.farmId))?.ownerId;
  const people = users.filter((u) => (vet ? u.id === owner && u.id !== me.id : vetIds.includes(u.id)));
  const phone = people.length === 1 ? people[0].phone : undefined;

  const close = () => { setNote(undefined); setSent([]); onClose(); };
  const open = async (url: string) => {
    setNote(undefined);
    try {
      if (Platform.OS === 'web' && url.startsWith('http')) window.open(url, '_blank', 'noopener');
      else await Linking.openURL(url);
    } catch { setNote({ text: t('send.noApp'), ok: false }); }
  };
  const inApp = async (id: string) => {
    if (sent.includes(id)) return;
    setSent([...sent, id]);
    const th = openThread(users.find((u) => u.id === id)!, vet ? 'breeder' : 'vet', animalId);
    const pic = image ? await smallPhoto(image) : undefined;
    useApp.getState().sendMessage({ id: uid('m'), threadId: th.id, from: me.id, date: new Date().toISOString(), text, image: pic?.startsWith('asset:') ? undefined : pic });
    haptic.success();
  };
  const canShare = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && !!navigator.share);
  const other = async () => {
    try {
      if (Platform.OS !== 'web') { await Share.share({ title, message: text }); return; }
      const pic = image ? await smallPhoto(image) : undefined;
      const file = pic?.startsWith('data:') ? new File([await (await fetch(pic)).blob()], 'vetpulse.jpg', { type: 'image/jpeg' }) : undefined;
      await navigator.share(file && navigator.canShare?.({ files: [file] }) ? { title, text, files: [file] } : { title, text });
    } catch { /* closed by the user */ }
  };
  const copy = async () => { await Clipboard.setStringAsync(text); haptic.success(); setNote({ text: t('send.copied'), ok: true }); };
  const pdf = () => {
    close();
    if (content.onPdf) { content.onPdf(); return; }
    const pic = image?.startsWith('data:image/') ? `<img src="${image}" style="max-width:100%;border-radius:12px;margin-top:10px"/>` : '';
    exportPdf(reportShell(title, `<p>${html.esc(text).replace(/\n/g, '<br/>')}</p>${pic}`, { rtl: isRTL, footer: PDF_FOOTER }), 'vetpulse.pdf');
  };

  return (
    <Sheet visible onClose={close} title={t('send.title')}>
      <View style={{ padding: 12, borderRadius: 14, backgroundColor: p.surface2, marginBottom: 4 }}><T v="small" color={p.text}>{text}</T></View>
      {note && <Notice tone={note.ok ? 'success' : 'warning'} text={note.text} style={{ marginTop: 8 }} />}
      <SectionTitle title={t('send.inApp')} />
      <Group>
        {people.map((u, i) => (
          <ListItem key={u.id} icon={sent.includes(u.id) ? 'checkmark-circle' : 'chatbubbles'} color="#059669" title={u.name} subtitle={sent.includes(u.id) ? t('send.sent') : t(vet ? 'send.toBreeder' : 'send.toVet')} onPress={() => inApp(u.id)} last={vet && i === people.length - 1} />
        ))}
        {!vet && <ListItem icon="add-circle" color="#2563EB" title={t(people.length ? 'send.otherVet' : 'send.chooseVet')} subtitle={t('send.chooseVetSub')} onPress={() => { close(); router.push('/vets'); }} last />}
        {vet && !people.length && <ListItem icon="people" title={t('msg.title')} onPress={() => { close(); router.push('/messages'); }} last />}
      </Group>
      <SectionTitle title={t('send.apps')} />
      <Group>
        <ListItem icon="logo-whatsapp" color="#16A34A" title="WhatsApp" subtitle={phone ? people[0].name : t('send.pick')} onPress={() => open(LINKS.whatsapp(text, phone))} />
        {!!phone && <ListItem icon="logo-whatsapp" color="#16A34A" title={t('send.waOther')} subtitle={t('send.pick')} onPress={() => open(LINKS.whatsapp(text))} />}
        <ListItem icon="phone-portrait" color="#0EA5E9" title="SMS" subtitle={phone ? people[0].name : t('send.pick')} onPress={() => open(LINKS.sms(text, phone))} />
        <ListItem icon="mail" color="#D97706" title={t('send.email')} onPress={() => open(LINKS.email(text, title))} />
        <ListItem icon="send" color="#0284C7" title="Telegram" onPress={() => open(LINKS.telegram(text, useApp.getState().settings.apiUrl))} />
        <ListItem icon="call" color="#7C3AED" title="Viber" onPress={() => open(LINKS.viber(text))} />
        {canShare && <ListItem icon="apps" color="#DB2777" title={t('send.other')} subtitle={t('send.otherSub')} onPress={other} />}
        <ListItem icon="clipboard" color="#64748B" title={t('send.copy')} subtitle={t('send.copySub')} onPress={copy} />
        <ListItem icon="document-text" color="#B91C1C" title={t('send.pdf')} onPress={pdf} last />
      </Group>
      <Button title={t('common.close')} variant="ghost" onPress={close} style={{ marginTop: 10 }} />
    </Sheet>
  );
}
