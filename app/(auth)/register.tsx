import React, { useState } from 'react';
import { GoogleSignIn } from '@/components/GoogleButton';
import { useApp } from '@/store';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthHero } from '@/components/AuthHero';
import { Button, FadeIn, Input, Notice, ProgressBar, T, haptic, Row } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { isEmail, passwordScore, signUp } from '@/services/auth';

export default function Register() {
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const [f, setF] = useState({ name: '', email: '', phone: '', pwd: '', pwd2: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [accept, setAccept] = useState(false);
  const [err, setErr] = useState<string>();
  const score = passwordScore(f.pwd);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = t('auth.err.name');
    if (!isEmail(f.email)) e.email = t('auth.err.email');
    if (f.phone && !/^\+?[0-9 ]{9,16}$/.test(f.phone)) e.phone = t('auth.err.phone');
    if (score < 3) e.pwd = t('auth.err.pwdWeak');
    if (f.pwd !== f.pwd2) e.pwd2 = t('auth.err.pwdMatch');
    setErrs(e);
    if (Object.keys(e).length) return haptic.error();
    if (!accept) return setErr(t('auth.err.terms'));
    // role chosen on the next screen; registered as breeder by default until then
    signUp.draft = { name: f.name, email: f.email, phone: f.phone, password: f.pwd };
    router.push('/(auth)/role');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
      <AuthHero title={t('auth.createAccount')} subtitle={t('auth.registerSub')} photo="goats_kabylie" height={210} />
      <View style={{ paddingHorizontal: 22, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <FadeIn delay={150}>
        <Input label={t('auth.fullName')} icon="person-outline" value={f.name} onChangeText={set('name')} error={errs.name} placeholder="Karim Benali" autoComplete="name" />
        </FadeIn>
        <FadeIn delay={220}>
        <Input label={t('auth.email')} icon="mail-outline" value={f.email} onChangeText={set('email')} error={errs.email} autoCapitalize="none" keyboardType="email-address" placeholder="nom@exemple.dz" />
        </FadeIn>
        <FadeIn delay={290}>
        <Input label={t('auth.phone')} icon="call-outline" value={f.phone} onChangeText={set('phone')} error={errs.phone} keyboardType="phone-pad" placeholder="+213 5xx xx xx xx" />
        </FadeIn>
        <FadeIn delay={360}>
        <Input label={t('auth.password')} icon="lock-closed-outline" value={f.pwd} onChangeText={set('pwd')} error={errs.pwd} secure hint={t('auth.pwdRules')} />
        </FadeIn>
        {f.pwd.length > 0 && (
          <View style={{ marginTop: -6, marginBottom: 14 }}>
            <ProgressBar value={score * 25} color={score >= 3 ? p.success : score === 2 ? p.warning : p.danger} />
            <T v="caption" style={{ marginTop: 4 }}>{t(`auth.pwdScore.${score}`)}</T>
          </View>
        )}
        <FadeIn delay={430}>
        <Input label={t('auth.confirmPassword')} icon="lock-closed-outline" value={f.pwd2} onChangeText={set('pwd2')} error={errs.pwd2} secure />
        </FadeIn>
        <Pressable onPress={() => { setAccept(!accept); setErr(undefined); }} accessibilityRole="checkbox" aria-checked={accept} accessibilityState={{ checked: accept }} accessibilityLabel={t('auth.terms')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, marginBottom: 8 }}>
          <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: accept ? p.primary : p.textFaint, backgroundColor: accept ? p.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {accept && <T v="caption" color="#fff">✓</T>}
          </View>
          <T v="small" style={{ flex: 1 }}>{t('auth.terms')}</T>
        </Pressable>
        {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 14 }} />}
        <Button title={t('common.continue')} icon="arrow-forward" onPress={submit} />
        <GoogleSignIn onSignedIn={(isNew) => {
          const s = useApp.getState();
          const u = s.users.find((x) => x.id === s.userId);
          if (isNew) router.replace({ pathname: '/(auth)/role', params: { google: '1' } });
          else if (u?.role === 'breeder' && !u.farmIds.length) router.replace('/(auth)/farm-setup');
          else router.replace('/(tabs)');
        }} onError={(k) => setErr(t(k))} />
        <Row style={{ justifyContent: 'center', marginTop: 18 }} gap={4}>
          <T v="small">{t('auth.haveAccount')}</T>
          <T v="small" color={p.primary} onPress={() => router.replace('/(auth)/login')}>{t('auth.login')}</T>
        </Row>
      </View>
    </ScrollView>
  );
}

