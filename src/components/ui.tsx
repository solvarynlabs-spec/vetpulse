import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput,
  View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@/components/icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useTheme, radius, shadow, levelColor, levelSoft, type Palette } from '@/theme';
import { VetEyesCtx, type Coach } from '@/components/vet/context';
import { useI18n } from '@/i18n';
import type { Level } from '@/types';

export type IonName = keyof typeof Ionicons.glyphMap;
export type MciName = keyof typeof MaterialCommunityIcons.glyphMap;

export const haptic = {
  tap: () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); },
  impact: () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); },
  success: () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
  warn: () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); },
  error: () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); },
};

// ---------------- Typography ----------------
type Variant = 'display' | 'h1' | 'h2' | 'h3' | 'title' | 'body' | 'bodyStrong' | 'small' | 'caption' | 'label' | 'metric' | 'mono';
const VARIANTS: Record<Variant, { size: number; weight: 400 | 500 | 600 | 700 | 800; lh?: number; ls?: number }> = {
  display: { size: 34, weight: 800, lh: 40, ls: -0.8 },
  h1: { size: 28, weight: 700, lh: 34, ls: -0.5 },
  h2: { size: 22, weight: 700, lh: 28, ls: -0.3 },
  h3: { size: 18, weight: 600, lh: 24, ls: -0.2 },
  title: { size: 16, weight: 600, lh: 21 },
  body: { size: 15, weight: 400, lh: 21 },
  bodyStrong: { size: 15, weight: 600, lh: 21 },
  small: { size: 13, weight: 400, lh: 18 },
  caption: { size: 12, weight: 500, lh: 16 },
  label: { size: 11, weight: 600, lh: 14, ls: 0.6 },
  metric: { size: 30, weight: 700, lh: 34, ls: -0.8 },
  mono: { size: 12, weight: 500, lh: 16 },
};

export function fontFamily(lang: string, weight: number) {
  if (lang === 'ar') return weight >= 700 ? 'Cairo_700Bold' : weight >= 600 ? 'Cairo_600SemiBold' : 'Cairo_400Regular';
  if (weight >= 800) return 'Inter_800ExtraBold';
  if (weight >= 700) return 'Inter_700Bold';
  if (weight >= 600) return 'Inter_600SemiBold';
  if (weight >= 500) return 'Inter_500Medium';
  return 'Inter_400Regular';
}

const INTER: Record<string, number> = { Inter_800ExtraBold: 800, Inter_700Bold: 700, Inter_600SemiBold: 600, Inter_500Medium: 500, Inter_400Regular: 400 };
/** Inter has no Arabic letters: a screen that asks for it gets the matching Cairo weight. */
function arabicFont(lang: string, style: StyleProp<TextStyle>) {
  const w = lang === 'ar' && style ? INTER[StyleSheet.flatten(style)?.fontFamily ?? ''] : undefined;
  return w ? { fontFamily: fontFamily('ar', w) } : undefined;
}

export function T({ v = 'body', color, style, children, numberOfLines, center, upper, onPress }: {
  v?: Variant; color?: string; style?: StyleProp<TextStyle>; children?: React.ReactNode; numberOfLines?: number; center?: boolean; upper?: boolean; onPress?: () => void;
}) {
  const p = useTheme();
  const { lang } = useI18n();
  const spec = VARIANTS[v];
  return (
    <Text
      onPress={onPress}
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: spec.size,
          lineHeight: lang === 'ar' && spec.lh ? spec.lh + 4 : spec.lh,
          letterSpacing: lang === 'ar' ? 0 : spec.ls,
          fontFamily: fontFamily(lang, spec.weight),
          color: color ?? (v === 'caption' || v === 'small' || v === 'label' ? p.textMuted : p.text),
          textAlign: center ? 'center' : undefined,
          textTransform: upper && lang !== 'ar' ? 'uppercase' : undefined,
          writingDirection: lang === 'ar' ? 'rtl' : 'ltr',
        },
        style,
        arabicFont(lang, style),
      ]}
    >
      {children}
    </Text>
  );
}

// ---------------- Layout ----------------
export function Screen({ children, scroll = true, pad = true, style, contentStyle, edges = ['top'], refresh }: {
  children: React.ReactNode; scroll?: boolean; pad?: boolean; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; edges?: ('top' | 'bottom')[]; refresh?: React.ReactElement;
}) {
  const p = useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[pad && { paddingHorizontal: 18, paddingBottom: 120 }, contentStyle]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={refresh}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, pad && { paddingHorizontal: 18 }, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: p.bg }, style]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>{body}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Row({ children, gap = 8, style, center = true, wrap }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle>; center?: boolean; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', gap, alignItems: center ? 'center' : undefined, flexWrap: wrap ? 'wrap' : undefined }, style]}>{children}</View>;
}
export const Gap = ({ h = 12, w }: { h?: number; w?: number }) => <View style={{ height: w ? undefined : h, width: w }} />;

export function Header({ title, subtitle, back = true, right, transparent, onBack }: {
  title?: string; subtitle?: string; back?: boolean; right?: React.ReactNode; transparent?: boolean; onBack?: () => void;
}) {
  const router = useRouter();
  const p = useTheme();
  const { isRTL } = useI18n();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10, backgroundColor: transparent ? 'transparent' : undefined }}>
      {back && (
        <IconBtn
          icon="chevron-back"
          onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          label="back"
        />
      )}
      <View style={{ flex: 1 }}>
        {!!title && <T v="h3" numberOfLines={1}>{title}</T>}
        {!!subtitle && <T v="caption" numberOfLines={1} color={p.textMuted}>{subtitle}</T>}
      </View>
      {right}
    </View>
  );
}

// ---------------- Surfaces ----------------
export function Card({ children, style, onPress, pad = 16, tone, accessibilityLabel }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; pad?: number; tone?: 'primary' | 'danger' | 'warning' | 'night'; accessibilityLabel?: string;
}) {
  const p = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const bg = tone === 'primary' ? p.primary : tone === 'danger' ? p.danger : tone === 'warning' ? p.warning : tone === 'night' ? '#0F172A' : p.surface;
  const content = (
    <Animated.View
      style={[
        { backgroundColor: bg, borderRadius: radius.lg, padding: pad, borderWidth: tone ? 0 : StyleSheet.hairlineWidth, borderColor: p.border, transform: [{ scale }] },
        shadow(p, 1),
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => { haptic.tap(); onPress(); }}
      onPressIn={() => Animated.spring(scale, { toValue: 0.975, useNativeDriver: Platform.OS !== 'web', speed: 40 }).start()}
      onPressOut={() => Animated.spring(scale, { toValue: 1, useNativeDriver: Platform.OS !== 'web', speed: 30 }).start()}
    >
      {content}
    </Pressable>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, small, style, full = true }: {
  title: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'night'; icon?: IonName; loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; full?: boolean;
}) {
  const p = useTheme();
  const map = {
    primary: { bg: p.primary, fg: p.onPrimary, bd: p.primary },
    secondary: { bg: p.primarySoft, fg: p.dark ? p.primary : '#047857', bd: p.primarySoft },
    ghost: { bg: 'transparent', fg: p.text, bd: 'transparent' },
    danger: { bg: p.danger, fg: '#fff', bd: p.danger },
    outline: { bg: 'transparent', fg: p.text, bd: p.border },
    night: { bg: '#0F172A', fg: '#fff', bd: '#0F172A' },
  }[variant];
  const { isRTL } = useI18n();
  const eyes = useContext(VetEyesCtx);
  const round = p.cinema && variant === 'primary' && !small; // pill ending in a round arrow
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onHoverIn={() => eyes?.point('vet.go')}
      onHoverOut={() => eyes?.point()}
      onPress={() => { haptic.tap(); eyes?.point(); onPress?.(); }}
      style={({ pressed }) => [
        {
          height: small ? 40 : p.cinema ? 60 : 52, paddingHorizontal: small ? 14 : round ? 7 : 20, borderRadius: p.cinema ? 30 : small ? 12 : 16, backgroundColor: map.bg, borderWidth: 1, borderColor: map.bd,
          alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          alignSelf: full ? 'stretch' : 'flex-start', transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {({ hovered }: { pressed: boolean; hovered?: boolean }) => loading ? <ActivityIndicator color={map.fg} /> : round ? (
        <>
          <View style={{ flex: 1, alignItems: 'center', paddingStart: 14 }}><T v="bodyStrong" color={map.fg} style={{ fontSize: 18 }} numberOfLines={1}>{title}</T></View>
          <View style={[{ width: 46, height: 46, borderRadius: 23, backgroundColor: map.fg, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: icon && icon !== 'arrow-forward' ? '0deg' : hovered ? '0deg' : isRTL ? '45deg' : '-45deg' }] }, Platform.OS === 'web' ? ({ transitionProperty: 'transform', transitionDuration: '250ms' } as object) : null]}>
            <Ionicons name={icon ?? 'arrow-forward'} size={22} color={map.bg} />
          </View>
        </>
      ) : (
        <>
          {icon && <Ionicons name={icon} size={small ? 16 : 19} color={map.fg} />}
          <T v={small ? 'caption' : 'bodyStrong'} color={map.fg} style={small ? { fontSize: 13 } : undefined}>{title}</T>
        </>
      )}
    </Pressable>
  );
}

export function IconBtn({ icon, onPress, badge, label, tone, size = 42, mci }: { icon: IonName | MciName; onPress?: () => void; badge?: number; label?: string; tone?: 'primary' | 'plain' | 'glass'; size?: number; mci?: boolean }) {
  const p = useTheme();
  const bg = tone === 'primary' ? p.primary : tone === 'glass' ? 'rgba(15,23,42,0.45)' : p.surface;
  const fg = tone === 'primary' || tone === 'glass' ? '#fff' : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => { haptic.tap(); onPress?.(); }}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: tone ? 0 : StyleSheet.hairlineWidth, borderColor: p.border, opacity: pressed ? 0.7 : 1 }, tone ? undefined : shadow(p, 1)]}
    >
      {mci ? <MaterialCommunityIcons name={icon as MciName} size={size * 0.48} color={fg} /> : <Ionicons name={icon as IonName} size={size * 0.48} color={fg} />}
      {!!badge && (
        <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: p.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: p.bg }}>
          <Text style={{ color: '#fff', fontSize: 10, fontFamily: 'Inter_700Bold' }}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Input({ label, icon, coach, error, secure, style, hint, ...rest }: TextInputProps & { label?: string; icon?: IonName; error?: string; secure?: boolean; coach?: Coach; hint?: string }) {
  const p = useTheme();
  const { lang, isRTL } = useI18n();
  const [show, setShow] = useState(false);
  const [focus, setFocus] = useState(false);
  const eyes = useContext(VetEyesCtx);
  return (
    <View style={{ marginBottom: 14 }}>
      {!!label && <T v="caption" style={{ marginBottom: 6 }} color={p.textMuted}>{label}</T>}
      <View style={{ flexDirection: 'row', alignItems: rest.multiline ? 'flex-start' : 'center', backgroundColor: p.surface, borderRadius: p.cinema ? 30 : 14, borderWidth: p.cinema ? 1 : 1.5, borderColor: error ? p.danger : focus ? p.primary : p.border, paddingHorizontal: p.cinema ? 20 : 14, minHeight: p.cinema ? 56 : 52, gap: 10, paddingVertical: rest.multiline ? 12 : 0 }}>
        {icon && <Ionicons name={icon} size={19} color={focus ? p.primary : p.textFaint} />}
        <TextInput
          placeholderTextColor={p.textFaint}
          secureTextEntry={secure && !show}
                    style={[{ flex: 1, color: p.text, fontSize: 16 /* under 16 an iPhone zooms the page and cuts it */, fontFamily: fontFamily(lang, 400), textAlign: isRTL ? 'right' : 'left', minHeight: rest.multiline ? 80 : 48, textAlignVertical: rest.multiline ? 'top' : 'center' }, Platform.OS === 'web' ? ({ outlineStyle: 'none', colorScheme: p.dark ? 'dark' : 'light' } as object) : null, style]}
          {...rest}
          onFocus={(e) => { setFocus(true); eyes?.focus(icon ?? '', !!secure, rest.value ?? '', coach); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); eyes?.blur(icon ?? '', rest.value ?? ''); rest.onBlur?.(e); }}
          onChangeText={(v) => { eyes?.type(v, coach); rest.onChangeText?.(v); }}
        />
        {secure && (
          <Pressable {...({ onMouseDown: (e: any) => e.preventDefault() } as object) /* the field keeps the cursor */} onPress={() => { setShow(!show); eyes?.peek(!show); }} accessibilityLabel="toggle password">
            <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={p.textFaint} />
          </Pressable>
        )}
      </View>
      {!!error && <T v="caption" color={p.danger} style={{ marginTop: 4 }}>{error}</T>}
      {!error && !!hint && <T v="caption" color={p.textFaint} style={{ marginTop: 4 }}>{hint}</T>}
    </View>
  );
}

export function Pill({ text, level, color, bg, icon, small }: { text: string; level?: Level; color?: string; bg?: string; icon?: IonName; small?: boolean }) {
  const p = useTheme();
  const fg = color ?? (level ? levelColor(p, level) : p.textMuted);
  const b = bg ?? (level ? levelSoft(p, level) : p.surface2);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: b, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, borderRadius: 99, alignSelf: 'flex-start' }}>
      {icon ? <Ionicons name={icon} size={small ? 11 : 13} color={fg} /> : level ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: fg }} /> : null}
      <T v="caption" color={fg} style={{ fontSize: small ? 10.5 : 12 }}>{text}</T>
    </View>
  );
}

export function LevelPill({ level, small }: { level: Level; small?: boolean }) {
  const { t } = useI18n();
  return <Pill level={level} small={small} text={t(`level.${level}`)} />;
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IonName }) {
  const p = useTheme();
  return (
    <Pressable
      onPress={() => { haptic.tap(); onPress?.(); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: active ? (p.dark ? p.primary : '#0F172A') : p.surface, borderWidth: 1, borderColor: active ? 'transparent' : p.border }}
    >
      {icon && <Ionicons name={icon} size={15} color={active ? (p.cinema ? p.onPrimary : '#fff') : p.textMuted} />}
      <T v="caption" color={active ? (p.cinema ? p.onPrimary : '#fff') : p.textMuted} style={{ fontSize: 13 }}>{label}</T>
    </Pressable>
  );
}

export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const p = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: p.surface2, borderRadius: 12, padding: 3 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => { haptic.tap(); onChange(o.key); }} style={[{ flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.surface : 'transparent' }, on && shadow(p, 1)]}>
            <T v="caption" color={on ? p.text : p.textMuted} style={{ fontSize: 12.5 }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTitle({ title, action, onAction, style }: { title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  const p = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 12 }, style]}>
      <T v="h3">{title}</T>
      {!!action && <T v="caption" color={p.primary} style={{ fontSize: 13 }} onPress={onAction}>{action}</T>}
    </View>
  );
}

export function ListItem({ icon, mci, title, subtitle, right, onPress, color, danger, last }: {
  icon?: IonName | MciName; mci?: boolean; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; color?: string; danger?: boolean; last?: boolean;
}) {
  const p = useTheme();
  const { isRTL } = useI18n();
  const c = danger ? p.danger : color ?? p.primary;
  return (
    <Pressable
      disabled={!onPress}
      onPress={() => { haptic.tap(); onPress?.(); }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: pressed ? p.surface2 : 'transparent', borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: p.border })}
    >
      {icon && (
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c + '1A', alignItems: 'center', justifyContent: 'center' }}>
          {mci ? <MaterialCommunityIcons name={icon as MciName} size={19} color={c} /> : <Ionicons name={icon as IonName} size={19} color={c} />}
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T v="bodyStrong" color={danger ? p.danger : p.text} numberOfLines={1}>{title}</T>
        {!!subtitle && <T v="small" numberOfLines={2}>{subtitle}</T>}
      </View>
      {right}
      {onPress && !right && <Ionicons name="chevron-forward" size={18} color={p.textFaint} />}
    </Pressable>
  );
}

export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useTheme();
  return <View style={[{ backgroundColor: p.surface, borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: p.border }, shadow(p, 1), style]}>{children}</View>;
}

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const p = useTheme();
  return <Switch value={value} onValueChange={(v) => { haptic.tap(); onChange(v); }} trackColor={{ true: p.primary, false: p.surface2 }} thumbColor="#fff" />;
}

export function Avatar({ name, size = 44, uri, color }: { name: string; size?: number; uri?: string; color?: string }) {
  const p = useTheme();
  const initials = name.replace(/^Dr\.?\s*/i, '').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? p.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" /> : <Text style={{ color: '#fff', fontFamily: 'Inter_700Bold', fontSize: size * 0.36 }}>{initials}</Text>}
    </View>
  );
}

export function EmptyState({ icon = 'leaf-outline', title, text, action, onAction }: { icon?: IonName; title: string; text?: string; action?: string; onAction?: () => void }) {
  const p = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 8 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
        <Ionicons name={icon} size={28} color={p.primary} />
      </View>
      <T v="title" center>{title}</T>
      {!!text && <T v="small" center>{text}</T>}
      {!!action && <Button title={action} onPress={onAction} small full={false} style={{ marginTop: 10, alignSelf: 'center' }} />}
    </View>
  );
}

export function ProgressBar({ value, color, height = 6, track }: { value: number; color?: string; height?: number; track?: string }) {
  const p = useTheme();
  const w = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(w, { toValue: Math.max(0, Math.min(100, value)), duration: 600, useNativeDriver: false }).start(); }, [value, w]);
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track ?? p.surface2, overflow: 'hidden' }}>
      <Animated.View style={{ height, borderRadius: height, backgroundColor: color ?? p.primary, width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: p.overlay }} onPress={onClose} />
      <View style={{ backgroundColor: p.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 10, paddingBottom: insets.bottom + 18, maxHeight: '88%', width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: p.border, alignSelf: 'center', marginBottom: 12 }} />
        {!!title && <T v="h3" style={{ marginBottom: 12 }}>{title}</T>}
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

export function StatusDot({ color, pulse }: { color: string; pulse?: boolean }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1400, useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [pulse, a]);
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      {pulse && <Animated.View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: color, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }} />}
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
    </View>
  );
}

export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: 420, delay, useNativeDriver: Platform.OS !== 'web' }).start(); }, [a, delay]);
  return <Animated.View style={[{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }, style]}>{children}</Animated.View>;
}

export function Notice({ icon = 'information-circle-outline', text, tone = 'info', style }: { icon?: IonName; text: string; tone?: 'info' | 'warning' | 'danger' | 'demo' | 'success'; style?: StyleProp<ViewStyle> }) {
  const p = useTheme();
  const c = { info: [p.info, p.infoSoft], warning: [p.warning, p.warningSoft], danger: [p.danger, p.dangerSoft], demo: ['#7C3AED', '#7C3AED1A'], success: [p.success, p.successSoft] }[tone];
  return (
    <View style={[{ flexDirection: 'row', gap: 10, backgroundColor: c[1], padding: 12, borderRadius: 14, alignItems: 'flex-start' }, style]}>
      <Ionicons name={icon} size={18} color={c[0]} style={{ marginTop: 1 }} />
      <T v="small" color={p.text} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

export function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  const p = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: p.border, gap: 12 }}>
      <T v="small" color={p.textMuted}>{label}</T>
      {typeof value === 'string' || typeof value === 'number' ? <T v="bodyStrong" style={{ fontSize: 14, flexShrink: 1, textAlign: 'right' }}>{value}</T> : value}
    </View>
  );
}

export function usePalette(): Palette { return useTheme(); }

/** Number that counts up/down smoothly to its new value. */
export function AnimatedNumber({ value, decimals = 0, duration = 900, style, v = 'h2', color, suffix = '' }: { value: number; decimals?: number; duration?: number; style?: StyleProp<TextStyle>; v?: Variant; color?: string; suffix?: string }) {
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = a.addListener(({ value: x }) => setShown(x));
    Animated.timing(a, { toValue: Number.isFinite(value) ? value : 0, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [value, a, duration]);
  return <T v={v} color={color} style={style}>{shown.toFixed(decimals)}{suffix}</T>;
}

/** Spring "pop" entrance (scale + fade) with an optional delay — for tiles and chips. */
export function PopIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([Animated.delay(delay), Animated.spring(a, { toValue: 1, friction: 6, tension: 90, useNativeDriver: Platform.OS !== 'web' })]).start();
  }, [a, delay]);
  return <Animated.View style={[{ opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }, style]}>{children}</Animated.View>;
}

/** Heart icon beating at the animal's real heart rate. */
export function Heartbeat({ bpm, size = 18, color = '#EF4444' }: { bpm?: number; size?: number; color?: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!bpm) return;
    const period = Math.max(250, 60000 / bpm);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: period * 0.15, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(a, { toValue: 0, duration: period * 0.35, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.delay(period * 0.5),
    ]));
    loop.start();
    return () => loop.stop();
  }, [bpm, a]);
  return (
    <Animated.View style={{ transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.28] }) }] }}>
      <Ionicons name="heart" size={size} color={color} />
    </Animated.View>
  );
}
