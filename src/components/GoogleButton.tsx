import React, { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import Svg, { Path } from 'react-native-svg';
import { Row, T, haptic } from '@/components/ui';
import { VetEyesCtx } from '@/components/vet/context';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { GOOGLE_IDS, googleConfigured, signInWithGoogle } from '@/services/google';

/** Official four-colour Google "G". */
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

function Face({ onPress, loading }: { onPress: () => void; loading?: boolean }) {
  const p = useTheme();
  const { t } = useI18n();
  const [pressed, setPressed] = useState(false);
  const eyes = useContext(VetEyesCtx);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => eyes?.point('vet.google')}
      onHoverOut={() => eyes?.point()}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={t('auth.google')}
      style={{
        height: p.cinema ? 60 : 52, borderRadius: p.cinema ? 30 : 16, borderWidth: 1.5, borderColor: pressed ? '#4285F4' : p.border, backgroundColor: p.surface,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, transform: [{ scale: pressed ? 0.98 : 1 }],
      }}
    >
      {loading ? <ActivityIndicator color="#4285F4" /> : <GoogleG />}
      <T v="bodyStrong" style={{ fontSize: 15 }}>{t('auth.google')}</T>
    </Pressable>
  );
}

function LiveGoogleButton({ onSignedIn, onError }: { onSignedIn: (isNew: boolean) => void; onError: (key: string) => void }) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: GOOGLE_IDS.web,
    androidClientId: GOOGLE_IDS.android,
    iosClientId: GOOGLE_IDS.ios,
    selectAccount: true,
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!response) return;
    if (response.type === 'success' && response.params.id_token) {
      setBusy(true);
      signInWithGoogle(response.params.id_token)
        .then(({ isNew }) => { haptic.success(); onSignedIn(isNew); })
        .catch(() => { haptic.error(); onError('auth.googleFailed'); })
        .finally(() => setBusy(false));
    } else if (response.type === 'error') onError('auth.googleFailed');
  }, [response]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Face loading={busy || !request} onPress={() => { haptic.tap(); promptAsync().catch(() => onError('auth.googleFailed')); }} />;
}

/** "or" divider + "Continue with Google" button. */
export function GoogleSignIn({ onSignedIn, onError }: { onSignedIn: (isNew: boolean) => void; onError: (key: string) => void }) {
  const p = useTheme();
  const { t } = useI18n();
  return (
    <View style={{ marginTop: 18 }}>
      <Row gap={10} style={{ marginBottom: 14 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: p.border }} />
        <T v="caption" color={p.textFaint}>{t('auth.or')}</T>
        <View style={{ flex: 1, height: 1, backgroundColor: p.border }} />
      </Row>
      {googleConfigured()
        ? <LiveGoogleButton onSignedIn={onSignedIn} onError={onError} />
        : <Face onPress={() => { haptic.warn(); onError('auth.googleNotConfigured'); }} />}
    </View>
  );
}
