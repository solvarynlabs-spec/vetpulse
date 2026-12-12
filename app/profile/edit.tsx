import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Button, Header, Input, Notice, Screen, T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { hashPassword, isEmail, passwordScore } from '@/services/auth';

export default function EditProfile() {
  const router = useRouter();
  const { t } = useI18n();
  const me = useCurrentUser();
  const upsert = useApp((s) => s.upsertUser);
  const users = useApp((s) => s.users);
  const [f, setF] = useState({ name: me?.name ?? '', email: me?.email ?? '', phone: me?.phone ?? '', clinic: me?.clinic ?? '', wilaya: me?.wilaya ?? '', oldPwd: '', newPwd: '' });
  const [err, setErr] = useState<string>();
  const [ok, setOk] = useState(false);
  if (!me) return null;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const save = async () => {
    setErr(undefined); setOk(false);
    if (f.name.trim().length < 3) return setErr(t('auth.err.name'));
    if (!isEmail(f.email)) return setErr(t('auth.err.email'));
    if (users.some((u) => u.id !== me.id && u.email.toLowerCase() === f.email.trim().toLowerCase())) return setErr(t('auth.err.exists'));
    let passwordHash = me.passwordHash;
    if (f.newPwd) {
      if ((await hashPassword(f.oldPwd)) !== me.passwordHash) return setErr(t('auth.err.password'));
      if (passwordScore(f.newPwd) < 3) return setErr(t('auth.err.pwdWeak'));
      passwordHash = await hashPassword(f.newPwd);
    }
    upsert({ ...me, name: f.name.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim() || undefined, clinic: f.clinic.trim() || undefined, wilaya: f.wilaya.trim() || undefined, passwordHash });
    useApp.getState().log('profile:update');
    haptic.success();
    setOk(true);
    setTimeout(() => router.back(), 700);
  };

  return (
    <Screen>
      <Header title={t('profile.edit')} />
      <View style={{ alignItems: 'center', marginVertical: 12 }}><Avatar name={f.name || '?'} size={84} /></View>
      <Input label={t('auth.fullName')} icon="person-outline" value={f.name} onChangeText={set('name')} />
      <Input label={t('auth.email')} icon="mail-outline" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
      <Input label={t('auth.phone')} icon="call-outline" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Input label={t('farm.wilaya')} icon="location-outline" value={f.wilaya} onChangeText={set('wilaya')} />
      {me.role === 'vet' && <Input label={t('profile.clinic')} icon="business-outline" value={f.clinic} onChangeText={set('clinic')} />}
      <T v="h3" style={{ marginTop: 10, marginBottom: 10 }}>{t('profile.changePwd')}</T>
      <Input label={t('profile.currentPwd')} icon="lock-closed-outline" value={f.oldPwd} onChangeText={set('oldPwd')} secure />
      <Input label={t('forgot.newPwd')} icon="lock-open-outline" value={f.newPwd} onChangeText={set('newPwd')} secure hint={t('auth.pwdRules')} />
      {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
      {ok && <Notice tone="success" icon="checkmark-circle-outline" text={t('common.saved')} style={{ marginBottom: 12 }} />}
      <Button title={t('common.save')} icon="checkmark" onPress={save} />
    </Screen>
  );
}
