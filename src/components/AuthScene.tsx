import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from 'expo-router/react-navigation';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bubble } from '@/components/Bubble';
import { EMERALD, Headline, INK, MINT, NIGHT, Reveal } from '@/components/Cinema';
import { Logo } from '@/components/Logo';
import { IconBtn, T } from '@/components/ui';
import { VetEyesCtx, type VetEyes, type VetHandle } from '@/components/vet/context';
import { firstName, replyTo, type Reply } from '@/components/vet/replies';
import { Vet } from '@/components/vet/Vet';
import { LANGS, useI18n } from '@/i18n';
import { useApp } from '@/store';

/** Height left above the keyboard. */
function useFreeHeight(height: number) {
  const [free, setFree] = useState<number>();
  useEffect(() => {
    if (Platform.OS !== 'web') {
      const a = Keyboard.addListener('keyboardDidShow', (e) => setFree(height - e.endCoordinates.height));
      const b = Keyboard.addListener('keyboardDidHide', () => setFree(undefined));
      return () => { a.remove(); b.remove(); };
    }
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const open = window.innerHeight - vv.height > 120 && vv.scale < 1.05;
      setFree(open ? Math.round(vv.height) : undefined);
      if (open) { window.scrollTo(0, 0); setTimeout(() => document.activeElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 450); }
    };
    vv.addEventListener('resize', fit);
    return () => vv.removeEventListener('resize', fit);
  }, [height]);
  return free ?? height;
}

/** Frame of the sign-in screens: the vet greets, follows what is typed and looks away from passwords; the form is on a white sheet. */
export function AuthScene({ title, glow, subtitle, hello, error, back, step, children }: {
  title?: string; glow?: string; subtitle?: string; hello: string; error?: string; back?: boolean; step?: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, lang } = useI18n();
  const { width, height } = useWindowDimensions();
  const setSettings = useApp((s) => s.setSettings);
  const active = useIsFocused(); // only the screen in front draws its vet
  const vet = useRef<VetHandle>(null);
  const fieldNow = useRef('');
  const pwd = useRef(false); // in a password field
  const [field, setField] = useState<string>();
  const [reply, setReply] = useState<Reply>(); // answer to what is being typed
  const [pointed, setPointed] = useState<string>(); // button under the mouse
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [name, setName] = useState('');
  const [fixed, setFixed] = useState<string>(); // the error already being corrected
  const rtl = lang === 'ar';
  const wide = width >= 760;

  const eyes = useMemo<VetEyes>(() => {
    // the caret goes from one side of the field to the other: the eyes follow it
    const at = (text: string) => { const x = -0.75 + Math.min(1, text.length / 26) * 1.5; return wide ? (rtl ? 0.75 - x * 0.25 : 0.75 + x * 0.25) : rtl ? -x : x; };
    const down = wide ? 0.5 : 1;
    return {
      point: setPointed,
      focus: (f, secure, text, coach) => { clearTimeout(pause.current); fieldNow.current = f; setField(f); setReply(coach ? coach(text) : replyTo(f, text)); pwd.current = secure; vet.current?.send(secure ? { look: 0, hide: true } : { look: at(text), down, hide: false }); },
      type: (text, coach) => {
        if (!pwd.current) vet.current?.send({ look: at(text), down });
        // the vet reads, then answers when the writing stops for a moment
        clearTimeout(pause.current);
        pause.current = setTimeout(() => setReply(coach ? coach(text) : replyTo(fieldNow.current, text)), 550);
      },
      peek: (shown) => { if (pwd.current) vet.current?.send({ peek: shown }); },
      blur: (f, text) => { clearTimeout(pause.current); setField(undefined); setReply(undefined); if (f === 'person-outline') setName(/\d/.test(text) ? '' : firstName(text)); vet.current?.send({ look: null, hide: false }); },
    };
  }, [rtl, wide]);

  useEffect(() => { if (error) vet.current?.send({ mood: 'no' }); }, [error]);
  useEffect(() => { if (reply?.good) vet.current?.send({ mood: 'yes' }); }, [reply?.good, reply?.key]);
  useEffect(() => () => clearTimeout(pause.current), []);
  const greet = useCallback(() => vet.current?.send({ wave: true }), []);
  const focusAndForgive: VetEyes = { ...eyes, focus: (...a) => { setFixed(error); eyes.focus(...a); } };

  const say = pointed ? t(pointed) : error && error !== fixed ? error : reply ? t(reply.key, reply.vars) : name.length > 1 ? t('vet.nice', { name }) : hello;

  // when the keyboard takes half of the screen, the vet gets smaller but the whole face stays in view
  const free = useFreeHeight(height);
  const compact = !wide && !!field && free < 720;
  const full = Math.round(Math.max(270, Math.min(height * 0.4, 380))) + insets.top;
  const small = Math.min(full, 226 + insets.top);
  const [h] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(h, { toValue: compact ? 1 : 0, duration: 420, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: false }).start(); }, [compact, h]);

  const bar = (
    <Reveal kind="drop" delay={100} style={{ position: 'absolute', top: insets.top + 14, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      {back
        ? <IconBtn tone="glass" icon="chevron-back" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))} />
        : <Logo width={112} white />}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {LANGS.map((l) => (
          <Pressable key={l.code} onPress={() => setSettings({ lang: l.code })} accessibilityRole="button" accessibilityState={{ selected: lang === l.code }}
            style={{ minWidth: 36, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 99, alignItems: 'center', backgroundColor: lang === l.code ? '#fff' : 'rgba(255,255,255,0.16)' }}>
            <T v="caption" color={lang === l.code ? EMERALD : '#fff'}>{l.code.toUpperCase()}</T>
          </Pressable>
        ))}
      </View>
    </Reveal>
  );
  const stageH = wide ? Math.min(height * 0.74, 700) : full - insets.top - 54;
  const stage = (
    <>
      <LinearGradient colors={[NIGHT, '#047857', '#10B981']} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View pointerEvents="none" style={{ position: 'absolute', top: wide ? height - stageH * 0.98 : insets.top + 50, alignSelf: 'center', width: stageH * 0.95, height: stageH * 0.95, borderRadius: stageH, backgroundColor: 'rgba(167,243,208,0.16)' }} />
      <Animated.View style={{ position: 'absolute', top: wide ? height - stageH : insets.top + 42, left: 0, right: 0, height: stageH, alignItems: wide ? 'center' : 'flex-end', transformOrigin: rtl ? 'left top' : 'right top', transform: [{ scale: h.interpolate({ inputRange: [0, 1], outputRange: [1, Math.min(1, 205 / (stageH * 0.8))] }) }] }}>
        {active && <Vet ref={vet} height={stageH} waveRight={rtl} onReady={greet} style={{ marginEnd: wide ? 0 : -6 }} />}
      </Animated.View>
      {bar}
      <View pointerEvents="none" style={{ position: 'absolute', top: wide ? Math.max(90, height - stageH - 70) : insets.top + 82, left: wide ? 40 : 16, right: 16, direction: rtl ? 'rtl' : 'ltr' } as object}>
        <Bubble text={say} style={{ maxWidth: wide ? 340 : Math.max(132, width * 0.43), borderBottomEndRadius: 6 }} />
      </View>
    </>
  );
  const form = (
    <>
      <View style={{ marginBottom: 20 }}>
        {!!step && <View style={{ alignSelf: 'flex-start', backgroundColor: MINT, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 6 }}><T v="caption" color={INK}>{step}</T></View>}
        <Headline size={Math.round(Math.min(width * 0.135, 62))} color={INK} hotColor={EMERALD} delay={150} lines={[...(title ? [{ text: title }] : []), ...(glow ? [{ text: glow, hot: true, end: !!title }] : [])]} />
        {!!subtitle && <T v="body" color="#52615A" style={{ marginTop: 4 }}>{subtitle}</T>}
      </View>
      {children}
    </>
  );
  const inner = { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: insets.bottom + 36 } as const;

  return (
    <VetEyesCtx.Provider value={focusAndForgive}>
      <StatusBar style="light" />
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row', backgroundColor: '#fff' }}>
          <View style={{ width: '48%', overflow: 'hidden' }}>{stage}</View>
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: 36 }}><View style={inner}>{form}</View></ScrollView>
        </View>
      ) : (
        <KeyboardAvoidingView style={[{ backgroundColor: '#fff' }, Platform.OS === 'web' && free < height ? { height: free } : { flex: 1 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Animated.View style={{ height: h.interpolate({ inputRange: [0, 1], outputRange: [full, small] }), overflow: 'hidden' }}>{stage}</Animated.View>
          <View style={{ flex: 1, marginTop: -26, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: '#fff', overflow: 'hidden' }}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 24 }}><View style={inner}>{form}</View></ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}
    </VetEyesCtx.Provider>
  );
}
