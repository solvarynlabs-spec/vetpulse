import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useApp } from '@/store';

export const brand = {
  emerald: '#059669',
  emeraldDark: '#047857',
  emeraldLight: '#D1FAE5',
  night: '#0F172A',
  white: '#FFFFFF',
  bg: '#F5F7F9',
  red: '#DC2626',
  orange: '#F59E0B',
  blue: '#2563EB',
  violet: '#7C3AED',
};

export type Palette = {
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  info: string;
  infoSoft: string;
  tabBar: string;
  overlay: string;
  /** opening and sign-in screens: large rounded green buttons */
  cinema?: boolean;
};

const light: Palette = {
  dark: false,
  bg: '#F3F6F4',
  surface: '#FFFFFF',
  surface2: '#EDF2EF',
  border: '#E3EAE6',
  text: brand.night,
  textMuted: '#52615A',
  textFaint: '#95A39C',
  primary: brand.emerald,
  primarySoft: '#DDF5EA',
  onPrimary: '#FFFFFF',
  danger: brand.red,
  dangerSoft: '#FDE8E8',
  warning: '#D97706',
  warningSoft: '#FEF3DC',
  success: brand.emerald,
  successSoft: '#DDF5EA',
  info: brand.blue,
  infoSoft: '#E3ECFE',
  tabBar: 'rgba(255,255,255,0.97)',
  overlay: 'rgba(15,23,42,0.45)',
};

const dark: Palette = {
  dark: true,
  bg: '#0B1120',
  surface: '#131C2E',
  surface2: '#1C273B',
  border: '#24324A',
  text: '#F1F5F9',
  textMuted: '#A5B4C8',
  textFaint: '#64748B',
  primary: '#10B981',
  primarySoft: 'rgba(16,185,129,0.16)',
  onPrimary: '#04231A',
  danger: '#F87171',
  dangerSoft: 'rgba(248,113,113,0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251,191,36,0.16)',
  success: '#34D399',
  successSoft: 'rgba(52,211,153,0.16)',
  info: '#60A5FA',
  infoSoft: 'rgba(96,165,250,0.16)',
  tabBar: 'rgba(19,28,46,0.97)',
  overlay: 'rgba(0,0,0,0.6)',
};

const fresh: Palette = { ...light, bg: '#FFFFFF', surface: '#F2F8F5', border: '#DCE9E2', primarySoft: '#DDF5EA', cinema: true };

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = (n: number) => n * 4;

export const shadow = (p: Palette, level = 1) =>
  p.dark
    ? {}
    : {
        shadowColor: '#0B3B2C',
        shadowOpacity: 0.05 + 0.025 * level,
        shadowRadius: 8 + 8 * level,
        shadowOffset: { width: 0, height: 4 * level },
        elevation: 2 * level,
      };

const ThemeCtx = createContext<Palette>(light);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pref = useApp((s) => s.settings.theme);
  const sys = useColorScheme();
  const isDark = pref === 'dark' || (pref === 'system' && sys === 'dark');
  const value = useMemo(() => (isDark ? dark : light), [isDark]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

/** White and green look of the sign-in screens, whatever the light/dark choice. */
export const FreshTheme = ({ children }: { children: React.ReactNode }) => <ThemeCtx.Provider value={fresh}>{children}</ThemeCtx.Provider>;

export const useTheme = () => useContext(ThemeCtx);

export type Level = 'normal' | 'watch' | 'critical';
export const levelColor = (p: Palette, l: Level) =>
  l === 'critical' ? p.danger : l === 'watch' ? p.warning : p.success;
export const levelSoft = (p: Palette, l: Level) =>
  l === 'critical' ? p.dangerSoft : l === 'watch' ? p.warningSoft : p.successSoft;
