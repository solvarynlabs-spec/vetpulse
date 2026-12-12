import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@/components/icons';
import { Avatar, IconBtn, Notice, Row, Screen, T, fontFamily, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useCurrentUser, useLive, uid } from '@/store';
import { photoSource } from '@/data/photos';

export default function Thread() {
  const { id, animalId } = useLocalSearchParams<{ id: string; animalId?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, lang, isRTL } = useI18n();
  const me = useCurrentUser();
  const th = useApp((s) => s.threads.find((x) => x.id === id));
  const msgs = useApp(useShallow((s) => s.messages.filter((m) => m.threadId === id)));
  const users = useApp((s) => s.users);
  const send = useApp((s) => s.sendMessage);
  const animal = useApp((s) => s.animals.find((a) => a.id === (animalId || th?.animalId)));
  const latest = useLive((s) => (animal ? s.latest[animal.id] : undefined));
  const thMap = useApp((s) => s.thresholds);
  const [text, setText] = useState('');
  const scroll = useRef<any>(null);
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60); }, [msgs.length]);
  if (!me || !th) return null;
  const other = users.find((u) => th.members.includes(u.id) && u.id !== me.id);

  const post = (body: { text?: string; image?: string }) => {
    send({ id: uid('m'), threadId: th.id, from: me.id, date: new Date().toISOString(), ...body });
    haptic.tap();
    setText('');
  };
  const shareVitals = () => {
    if (!animal) return;
    const th2 = thresholdsFor(animal, thMap);
    post({ text: `📊 ${animal.name} (${animal.tag})\n${t('param.temp')} : ${latest ? latest.temp.toFixed(1) + ' °C' : '—'} (${th2.tempMin}–${th2.tempMax})\n${t('param.hr')} : ${latest ? latest.hr + ' bpm' : '—'} (${th2.hrMin}–${th2.hrMax})\n${t('param.activity')} : ${latest && !latest.station ? latest.activity + '/100' : '—'}` });
  };
  const photo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (!r.canceled && r.assets[0]) post({ image: r.assets[0].uri });
  };

  return (
    <Screen scroll={false} pad={false} edges={['top', 'bottom']}>
      <Row style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: p.border }} gap={10}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => router.back()} label={t('common.back')} />
        <Avatar name={other?.name ?? th.title} size={40} color={other?.role === 'vet' ? '#2563EB' : p.primary} />
        <View style={{ flex: 1 }}>
          <T v="title">{other?.name ?? th.title}</T>
          <Row gap={4}><Ionicons name="lock-closed" size={11} color={p.success} /><T v="caption">{t('msg.secure')}</T></Row>
        </View>
        {other && <IconBtn icon="calendar-outline" onPress={() => router.push({ pathname: '/appointments', params: { new: '1', animalId: animal?.id ?? '' } })} label={t('appt.new')} />}
      </Row>
      {animal && (
        <Pressable onPress={() => router.push(`/animal/${animal.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, padding: 10, backgroundColor: p.surface, borderRadius: 14, borderWidth: 1, borderColor: p.border }}>
          <Image source={photoSource(animal.photo)} style={{ width: 36, height: 36, borderRadius: 10 }} />
          <T v="small" style={{ flex: 1 }} color={p.text}>{t('msg.about', { name: animal.name })}</T>
          <T v="caption" color={p.primary} onPress={shareVitals}>{t('msg.shareVitals')}</T>
        </Pressable>
      )}
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8 }}>
        {msgs.length === 0 && <Notice text={t('msg.start')} />}
        {msgs.map((m) => {
          const mine = m.from === me.id;
          return (
            <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
              <View style={{ backgroundColor: mine ? p.primary : p.surface, padding: 11, borderRadius: 18, borderBottomRightRadius: mine ? 5 : 18, borderBottomLeftRadius: mine ? 18 : 5, borderWidth: mine ? 0 : 1, borderColor: p.border }}>
                {m.image && <Image source={{ uri: m.image }} style={{ width: 200, height: 150, borderRadius: 12, marginBottom: m.text ? 6 : 0 }} />}
                {!!m.text && <T v="body" color={mine ? '#fff' : p.text}>{m.text}</T>}
              </View>
              <T v="caption" style={{ fontSize: 10.5, marginTop: 2, alignSelf: mine ? 'flex-end' : 'flex-start' }}>{fmt.dateTime(m.date)}</T>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12 }}>
        <IconBtn icon="image-outline" onPress={photo} label={t('va.gallery')} />
        <View style={{ flex: 1, backgroundColor: p.surface, borderRadius: 22, borderWidth: 1, borderColor: p.border, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' }}>
          <TextInput value={text} onChangeText={setText} placeholder={t('msg.placeholder')} placeholderTextColor={p.textFaint} multiline style={[{ color: p.text, fontSize: 15, fontFamily: fontFamily(lang, 400), paddingVertical: 10, textAlign: isRTL ? 'right' : 'left' }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]} />
        </View>
        <IconBtn icon="send" tone="primary" onPress={() => text.trim() && post({ text: text.trim() })} label={t('va.send')} />
      </View>
    </Screen>
  );
}
