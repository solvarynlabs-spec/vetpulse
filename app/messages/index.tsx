import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, EmptyState, Header, Row, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { openThread } from '@/services/share';

export default function Messages() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const me = useCurrentUser();
  const threads = useApp(useShallow((s) => s.threads.filter((x) => me && x.members.includes(me.id))));
  const messages = useApp((s) => s.messages);
  const users = useApp((s) => s.users);
  if (!me) return null;
  const contacts = users.filter((u) => u.id !== me.id && u.role !== me.role && !threads.some((th) => th.members.includes(u.id)));

  const open = (otherId: string) => {
    const other = users.find((u) => u.id === otherId)!;
    const th = openThread(other);
    haptic.tap();
    router.push(`/messages/${th.id}`);
  };

  return (
    <Screen>
      <Header title={t('msg.title')} subtitle={t('msg.secure')} />
      {threads.length === 0 && <EmptyState icon="chatbubbles-outline" title={t('msg.empty')} {...(me.role === 'breeder' && !contacts.length ? { action: t('send.chooseVet'), onAction: () => router.push('/vets') } : {})} />}
      {threads.map((th) => {
        const other = users.find((u) => th.members.includes(u.id) && u.id !== me.id);
        const last = messages.filter((m) => m.threadId === th.id).slice(-1)[0];
        return (
          <Pressable key={th.id} onPress={() => router.push(`/messages/${th.id}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: 18, backgroundColor: pressed ? p.surface2 : p.surface, marginBottom: 8, borderWidth: 1, borderColor: p.border })}>
            <Avatar name={other?.name ?? th.title} size={50} color={other?.role === 'vet' ? '#2563EB' : p.primary} />
            <View style={{ flex: 1 }}>
              <Row><T v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{other?.name ?? th.title}</T>{last && <T v="caption">{fmt.ago(last.date)}</T>}</Row>
              <T v="caption">{other ? t(`role.${other.role}`) : ''}</T>
              <T v="small" numberOfLines={1}>{last ? (last.text ?? (last.image ? '📷' : '🎤')) : t('msg.noMsg')}</T>
            </View>
          </Pressable>
        );
      })}
      {contacts.length > 0 && (
        <>
          <SectionTitle title={t('msg.new')} />
          {contacts.map((u) => (
            <Pressable key={u.id} onPress={() => open(u.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar name={u.name} size={40} color={u.role === 'vet' ? '#2563EB' : p.primary} />
              <View style={{ flex: 1 }}><T v="bodyStrong">{u.name}</T><T v="caption">{t(`role.${u.role}`)}{u.wilaya ? ` · ${wil(u.wilaya)}` : ''}</T></View>
              <T v="caption" color={p.primary}>{t('msg.write')}</T>
            </Pressable>
          ))}
        </>
      )}
    </Screen>
  );
}
