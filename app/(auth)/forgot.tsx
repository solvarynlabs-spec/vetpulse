import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { AuthScene } from '@/components/AuthScene';
import { newPassword } from '@/components/vet/replies';
import { Button, Input, Notice, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { isEmail, passwordScore, resetPassword, sendCode } from '@/services/auth';

export default function Forgot() {
  const router = useRouter();
  const { t } = useI18n();
  const pending = useApp((s) => s.pendingVerify);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState<string>();

  const send = async () => {
    setErr(undefined);
    if (!isEmail(email)) return setErr(t('auth.err.email'));
    try { await sendCode(email.trim().toLowerCase()); setStep(2); } catch (e) { setErr(t((e as Error).message)); }
  };
  const reset = async () => {
    setErr(undefined);
    if (passwordScore(pwd) < 3) return setErr(t('auth.err.pwdWeak'));
    try { await resetPassword(email, code, pwd); haptic.success(); setStep(3); } catch (e) { setErr(t((e as Error).message)); }
  };

  return (
    <AuthScene hello={t('vet.hiForgot')} error={err} back title={step === 3 ? undefined : t('scene.forgot.a')} glow={t(step === 3 ? 'forgot.doneTitle' : 'scene.forgot.b')} subtitle={t(step === 1 ? 'forgot.sub1' : step === 2 ? 'forgot.sub2' : 'forgot.doneSub')}>
        {step === 1 && (
          <>
            <Input label={t('auth.email')} icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
            <Button title={t('forgot.send')} icon="send" onPress={send} />
          </>
        )}
        {step === 2 && (
          <>
            {pending?.emailSent === false && <Notice tone="warning" icon="mail-unread-outline" text={t('verify.notSent')} style={{ marginBottom: 14 }} />}
            <Input label={t('forgot.code')} icon="keypad-outline" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
            <Input label={t('forgot.newPwd')} icon="lock-closed-outline" value={pwd} onChangeText={setPwd} coach={newPassword} secure hint={t('auth.pwdRules')} />
            {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
            <Button title={t('forgot.reset')} onPress={reset} disabled={code.length < 6} />
          </>
        )}
        {step === 3 && <Button title={t('auth.login')} onPress={() => router.replace('/(auth)/login')} />}
    </AuthScene>
  );
}
