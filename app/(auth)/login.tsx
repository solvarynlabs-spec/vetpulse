import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { AuthHero } from '@/components/AuthHero';
import { GoogleSignIn } from '@/components/GoogleButton';
import { Button, FadeIn, Input, Notice, T, haptic, Row } from '@/components/ui';
import { useTheme } from '@/theme';
import { LANGS, useI18n } from '@/i18n';
import { useApp } from '@/store';
import { biometricAvailable, biometricLogin, isEmail, login } from '@/services/auth';

export default function Login() {
  const router = useRouter();
  const p = useTheme();
  const { t, lang } = useI18n();
  const setSettings = useApp((s) => s.setSettings);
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
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
      <AuthHero title={t('auth.welcomeBack')} subtitle={t('auth.loginSub')} photo="vet_field">
        <Row gap={6}>
          {LANGS.map((l) => (
            <Pressable key={l.code} onPress={() => setSettings({ lang: l.code })} style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, backgroundColor: lang === l.code ? '#fff' : 'rgba(255,255,255,0.2)' }}>
              <T v="caption" color={lang === l.code ? '#0F172A' : '#fff'}>{l.code.toUpperCase()}</T>
            </Pressable>
          ))}
        </Row>
      </AuthHero>
      <View style={{ paddingHorizontal: 22, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <FadeIn delay={200}>
        <Input label={t('auth.email')} icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="nom@exemple.dz" autoComplete="email" />
        <Input label={t('auth.password')} icon="lock-closed-outline" value={pwd} onChangeText={setPwd} secure placeholder="••••••••" onSubmitEditing={submit} autoComplete="password" />
        </FadeIn>
        <FadeIn delay={320}>
        <T v="caption" color={p.primary} style={{ alignSelf: 'flex-end', marginTop: -4, marginBottom: 16, fontSize: 13 }} onPress={() => router.push('/(auth)/forgot')}>{t('auth.forgot')}</T>
        {!!err && <Notice tone="danger" icon="alert-circle-outline" text={err} style={{ marginBottom: 14 }} />}
        <Row gap={10}>
          <Button title={t('auth.login')} onPress={submit} loading={loading} style={{ flex: 1 }} />
          {bio && bioEnabled && (
            <Pressable onPress={bioLogin} accessibilityLabel={t('auth.biometric')} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="finger-print" size={26} color={p.primary} />
            </Pressable>
          )}
        </Row>
        <GoogleSignIn onSignedIn={(isNew) => (isNew ? router.replace({ pathname: '/(auth)/role', params: { google: '1' } }) : go())} onError={(k) => setErr(t(k))} />
        </FadeIn>
        <FadeIn delay={420}>
        <Row style={{ justifyContent: 'center', marginTop: 20 }} gap={4}>
          <T v="small">{t('auth.noAccount')}</T>
          <T v="small" color={p.primary} style={{ fontFamily: 'Inter_600SemiBold' }} onPress={() => router.push('/(auth)/register')}>{t('auth.createAccount')}</T>
        </Row>
        <Pressable onPress={() => router.push('/discover')} style={{ alignSelf: 'center', marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: p.primarySoft }}>
          <Ionicons name="play-circle" size={16} color={p.primary} />
          <T v="caption" color={p.primary} style={{ fontSize: 13 }}>{t('auth.discover')}</T>
        </Pressable>
        </FadeIn>

      </View>
    </ScrollView>
  );
}
