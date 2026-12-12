import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { AuthScene } from '@/components/AuthScene';
import { Big } from '@/components/Cinema';
import { Ionicons } from '@/components/icons';
import { Button, Notice, T, haptic } from '@/components/ui';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { PHOTOS } from '@/data/photos';
import { register, signUp } from '@/services/auth';
import { setGoogleRole } from '@/services/google';
import { setRole, useApp } from '@/store';
import type { Role } from '@/types';

export default function RoleSelect() {
  const router = useRouter();
  const p = useTheme();
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{ google?: string }>();
  const [role, setR] = useState<Role>('breeder');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string>();

  const options: { key: Role; img: keyof typeof PHOTOS; icon: keyof typeof Ionicons.glyphMap; feats: string[] }[] = [
    { key: 'breeder', img: 'pasture_seraidi', icon: 'leaf', feats: ['role.breeder.f1', 'role.breeder.f2', 'role.breeder.f3'] },
    { key: 'vet', img: 'vet_team', icon: 'medkit', feats: ['role.vet.f1', 'role.vet.f2', 'role.vet.f3'] },
  ];

  const submit = async () => {
    setLoading(true);
    setErr(undefined);
    try {
      if (params.google) {
        // first Google sign-in: the e-mail is already verified by Google
        await setGoogleRole(role);
        haptic.success();
        router.replace(role === 'breeder' ? '/(auth)/farm-setup' : '/(tabs)');
        return;
      }
      if (signUp.draft) { await register({ ...signUp.draft, role }); signUp.draft = undefined; }
      else if (useApp.getState().userId) setRole(role);
      else return router.replace('/(auth)/register'); // page reloaded: the form is gone
      haptic.success();
      router.replace(role === 'breeder' ? '/(auth)/farm-setup' : '/(tabs)');
    } catch (e) {
      setErr(t((e as Error).message));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScene hello={t('vet.hiRole')} error={err} back title={t('scene.role.a')} glow={t('scene.role.b')} subtitle={t('role.sub')}>
        {options.map((o) => {
          const on = role === o.key;
          return (
            <Pressable key={o.key} onPress={() => { haptic.tap(); setR(o.key); }} style={[{ borderRadius: 24, overflow: 'hidden', marginBottom: 16, borderWidth: 1.5, borderColor: on ? p.primary : p.border, backgroundColor: p.surface }, shadow(p, 2)]}>
              <View style={{ height: 130 }}>
                <Image source={PHOTOS[o.img]} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                <LinearGradient colors={['transparent', 'rgba(5,59,44,0.92)']} style={{ position: 'absolute', inset: 0 } as any} />
                <View style={{ position: 'absolute', left: 16, right: 16, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: p.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={o.icon} size={20} color={p.onPrimary} />
                  </View>
                  <Big size={34} ar={lang === 'ar'} color={on ? '#6EE7B7' : '#fff'} style={{ flex: 1 }}>{t(`role.${o.key}`)}</Big>
                  {on && <Ionicons name="checkmark-circle" size={28} color="#6EE7B7" />}
                </View>
              </View>
              <View style={{ padding: 16, gap: 8 }}>
                {o.feats.map((f) => (
                  <View key={f} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Ionicons name="checkmark" size={16} color={p.primary} />
                    <T v="small" color={p.text}>{t(f)}</T>
                  </View>
                ))}
              </View>
            </Pressable>
          );
        })}
        {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
        <Button title={t('common.continue')} icon="arrow-forward" onPress={submit} loading={loading} />
    </AuthScene>
  );
}
