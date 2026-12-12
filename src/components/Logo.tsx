import React from 'react';
import { Image } from 'expo-image';
import { useTheme } from '@/theme';

/** Pictures cut from the team's drawing by tools/make_logo.py. */
const DARK_INK = require('../../assets/brand/logo.png');
const LIGHT_INK = require('../../assets/brand/logo_light.png');
const RATIO = 800 / 417;

/** The whole logo. `light`: on dark backgrounds; `white`: one colour, on green or on a photo. */
export function Logo({ width = 120, light, white }: { width?: number; light?: boolean; white?: boolean }) {
  const p = useTheme();
  return <Image source={light || white || p.dark ? LIGHT_INK : DARK_INK} style={{ width, height: width / RATIO }} contentFit="contain" tintColor={white ? "#fff" : undefined} accessibilityLabel="VetPulse" />;
}
