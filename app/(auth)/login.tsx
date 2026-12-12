import React, { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { AuthScene } from '@/components/AuthScene';
import { GoogleSignIn } from '@/components/GoogleButton';
import { Button, Input, Notice, T, haptic, Row } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { biometricAvailable, biometricLogin, isEmail, login } from '@/services/auth';

export default function Login() {
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const bioEnabled = useApp((s) => s.settings.biometric);
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [bio, setBio] = useState(false);

  useEffect(() => { biometricAvailable().then(setBio); }, []);

  const go = () => {
    const s = useApp.getState();
    const u = s.users.find((x) => x.id === s.userId);
    if (!u) return;
    if (u.role === 'breeder' && u.farmIds.length === 0) router.replace('/(auth)/farm-setup');
    else router.replace('/(tabs)');
  };

  const submit = async () => {
    setErr(undefined);
    if (!isEmail(email)) return setErr(t('auth.err.email'));
    if (pwd.length < 6) return setErr(t('auth.err.pwdShort'));
    setLoading(true);
    try { await login(email, pwd); haptic.success(); go(); } catch (e) { haptic.error(); setErr(t((e as Error).message)); } finally { setLoading(false); }
  };

  const bioLogin = async () => {
    try { await biometricLogin(t('auth.bioPrompt')); haptic.success(); go(); } catch (e) { setErr(t((e as Error).message)); }
  };


  return (
    <AuthScene hello={t('vet.hiBack')} error={err} title={t('scene.login.a')} glow={t('scene.login.b')} subtitle={t('auth.loginSub')}>
        <Input label={t('auth.email')} icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="nom@exemple.dz" autoComplete="email" />
        <Input label={t('auth.password')} icon="lock-closed-outline" value={pwd} onChangeText={setPwd} secure placeholder="••••••••" onSubmitEditing={submit} autoComplete="password" />
        <T v="caption" color={p.primary} style={{ alignSelf: 'flex-end', marginTop: -4, marginBottom: 16, fontSize: 13 }} onPress={() => router.push('/(auth)/forgot')}>{t('auth.forgot')}</T>
        {!!err && <Notice tone="danger" icon="alert-circle-outline" text={err} style={{ marginBottom: 14 }} />}
        <Row gap={10}>
          <Button title={t('auth.login')} onPress={submit} loading={loading} style={{ flex: 1 }} />
          {bio && bioEnabled && (
            <Pressable onPress={bioLogin} accessibilityLabel={t('auth.biometric')} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="finger-print" size={26} color={p.primary} />
            </Pressable>
          )}
        </Row>
        <GoogleSignIn onSignedIn={(isNew) => (isNew ? router.replace({ pathname: '/(auth)/role', params: { google: '1' } }) : go())} onError={(k) => setErr(t(k))} />
        <Row style={{ justifyContent: 'center', marginTop: 20 }} gap={4}>
          <T v="small">{t('auth.noAccount')}</T>
          <T v="small" color={p.primary} style={{ fontFamily: 'Inter_600SemiBold' }} onPress={() => router.push('/(auth)/register')}>{t('auth.createAccount')}</T>
        </Row>
        <Pressable onPress={() => router.push('/discover')} style={{ alignSelf: 'center', marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: p.primarySoft }}>
          <Ionicons name="play-circle" size={16} color={p.primary} />
          <T v="caption" color={p.primary} style={{ fontSize: 13 }}>{t('auth.discover')}</T>
        </Pressable>
    </AuthScene>
  );
}
