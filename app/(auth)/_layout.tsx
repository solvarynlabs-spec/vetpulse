import { Stack } from 'expo-router';
import { FreshTheme, useTheme } from '@/theme';

function Screens() {
  const p = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg }, animation: 'slide_from_right' }} />;
}

export default function AuthLayout() {
  return <FreshTheme><Screens /></FreshTheme>;
}
