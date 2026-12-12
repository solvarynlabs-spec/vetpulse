import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AnimatedNumber, Avatar, Button, Card, Group, ListItem, Pill, Row, Screen, SectionTitle, Segmented, Sheet, T, haptic } from '@/components/ui';
import { Footer } from '@/components/Footer';
import { PageHero } from '@/components/PageHero';
import { Ionicons } from '@/components/icons';
import { PHOTOS } from '@/data/photos';
import { useTheme } from '@/theme';
import { LANGS, useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { logout } from '@/services/auth';
import { fetchPlan } from '@/services/billing';

export default function Profile() {
  const router = useRouter();
  const p = useTheme();
  const { t, lang, wil } = useI18n();
  const me = useCurrentUser();
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const farms = useApp(useShallow((s) => s.farms.filter((f) => me?.farmIds.includes(f.id))));
  const devices = useApp((s) => s.devices.length);
  const vets = useApp(useShallow((s) => s.users.filter((u) => s.vetIds.includes(u.id)).map((u) => u.name)));
  const queue = useApp((s) => s.syncQueue.length);
  const animalsCount = useApp((s) => s.animals.filter((a) => !a.archived).length);
  const alertsCount = useApp((s) => s.alerts.filter((a) => !a.read).length);
  const [askLogout, setAskLogout] = useState(false);
  useEffect(() => { fetchPlan().catch(() => {}); }, []);
  if (!me) return null;

  const doLogout = () => { haptic.warn(); setAskLogout(true); };
  const confirmLogout = () => {
    setAskLogout(false);
    logout();
    router.replace('/(auth)/login');
  };

  return (
    <Screen>
      <PageHero source={PHOTOS.pasture_seraidi} eyebrow={t('tab.profile')} title={me.name} subtitle={me.role === 'vet' ? (me.clinic ?? '') : farms.map((f) => `${f.name}, ${wil(f.wilaya)}`).join(' · ')}>
        <Card onPress={() => router.push('/profile/edit')} pad={14}>
          <Row gap={14}>
            <View style={{ borderRadius: 36, borderWidth: 3, borderColor: p.primarySoft }}><Avatar name={me.name} size={62} /></View>
            <View style={{ flex: 1, gap: 3 }}>
              <T v="title">{me.email}</T>
              <T v="caption">{me.phone ?? ''}</T>
              <Row gap={6} style={{ marginTop: 4 }} wrap>
                <Pill small level="normal" text={t(`role.${me.role}`)} />
                <Pill small icon="diamond-outline" text={t(`plan.${settings.plan}`)} />
              </Row>
            </View>
            <Ionicons name="create-outline" size={20} color={p.textFaint} />
          </Row>
        </Card>
      </PageHero>
      <Row gap={10} style={{ marginTop: 14 }}>
        {[
          { v: animalsCount, l: t('home.animals'), i: 'paw', c: p.primary },
          { v: devices, l: t('home.iot'), i: 'hardware-chip-outline', c: '#2563EB' },
          { v: alertsCount, l: t('alerts.title'), i: 'notifications', c: '#DC2626' },
        ].map((x) => (
          <Card key={x.l} style={{ flex: 1 }} pad={12}>
            <Ionicons name={x.i} size={18} color={x.c} />
            <AnimatedNumber v="h2" value={x.v} style={{ marginTop: 6 }} />
            <T v="caption" numberOfLines={1}>{x.l}</T>
          </Card>
        ))}
      </Row>
      <SectionTitle title={t('profile.account')} />
      <Group>
        <ListItem icon="person-outline" title={t('profile.edit')} subtitle={me.phone ?? me.email} onPress={() => router.push('/profile/edit')} />
        {me.role === 'breeder' ? (
          <ListItem icon="barn" mci title={t('profile.farm')} subtitle={farms.map((f) => f.name).join(', ') || '—'} onPress={() => router.push('/farm')} color="#B45309" />
        ) : (
          <ListItem icon="business-outline" title={t('profile.clinic')} subtitle={me.clinic ?? '—'} onPress={() => router.push('/profile/edit')} color="#B45309" />
        )}
        {me.role === 'breeder' && <ListItem icon="medkit-outline" title={t('vets.mine')} subtitle={vets.join(', ') || t('vets.none')} onPress={() => router.push('/vets')} color="#059669" />}
        <ListItem icon="hardware-chip-outline" title={t('profile.devices')} subtitle={t('profile.devicesSub', { n: devices })} onPress={() => router.push('/devices')} color="#2563EB" />
        <ListItem icon="time-outline" title={t('profile.activity')} onPress={() => router.push('/profile/activity')} color="#64748B" last />
      </Group>

      <SectionTitle title={t('profile.preferences')} />
      <Group>
        <ListItem icon="notifications-outline" title={t('profile.notifications')} onPress={() => router.push('/profile/notifications')} color="#F59E0B" />
        <ListItem icon="language-outline" title={t('profile.language')} subtitle={LANGS.find((l) => l.code === lang)?.native} onPress={() => router.push('/profile/language')} color="#0EA5E9" />
        <ListItem icon="server-outline" title={t('profile.data')} subtitle={`${settings.apiUrl}${queue ? ` · ${t('data.pending', { n: queue })}` : ''}`} onPress={() => router.push('/profile/data')} color="#7C3AED" />
        <View style={{ padding: 14, gap: 10 }}>
          <T v="bodyStrong">{t('profile.theme')}</T>
          <Segmented value={settings.theme} onChange={(v) => setSettings({ theme: v })} options={[{ key: 'system', label: t('theme.system') }, { key: 'light', label: t('theme.light') }, { key: 'dark', label: t('theme.dark') }]} />
        </View>
      </Group>

      <SectionTitle title={t('profile.more')} />
      <Group>
        <ListItem icon="lock-closed-outline" title={t('profile.privacy')} onPress={() => router.push('/profile/privacy')} color="#059669" />
        <ListItem icon="diamond-outline" title={t('profile.subscription')} subtitle={t(`plan.${settings.plan}`)} onPress={() => router.push('/profile/subscription')} color="#D97706" />
        <ListItem icon="help-buoy-outline" title={t('profile.support')} onPress={() => router.push('/profile/support')} color="#0284C7" />
        <ListItem icon="information-circle-outline" title={t('profile.about')} onPress={() => router.push('/profile/about')} color="#64748B" last />
      </Group>
      <Group style={{ marginTop: 16 }}>
        <ListItem icon="log-out-outline" title={t('profile.logout')} danger onPress={doLogout} last />
      </Group>
      <Footer />
      <Sheet visible={askLogout} onClose={() => setAskLogout(false)} title={t('profile.logout')}>
        <T v="body" color={p.textMuted} style={{ marginBottom: 18 }}>{t('profile.logoutQ')}</T>
        <Button title={t('profile.logout')} icon="log-out-outline" variant="danger" onPress={confirmLogout} />
        <Button title={t('common.cancel')} variant="ghost" onPress={() => setAskLogout(false)} style={{ marginTop: 8 }} />
      </Sheet>
    </Screen>
  );
}
