import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { SplashView } from '@/components/SplashView';
import { ConfirmHost } from '@/components/Confirm';
import { NotificationBanner } from '@/components/NotificationBanner';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold } from '@expo-google-fonts/cairo';
import { Amiri_400Regular, Amiri_700Bold } from '@expo-google-fonts/amiri';
import { PlayfairDisplay_400Regular, PlayfairDisplay_400Regular_Italic } from '@expo-google-fonts/playfair-display';
import { ThemeProvider, useTheme } from '@/theme';
import { useApp } from '@/store';
import { applyDirection } from '@/i18n';
import { useTelemetryEngine } from '@/services/engine';
import { useStationLinks } from '@/services/station';
import { usePeriodicChecks } from '@/services/checks';
import { useSharing } from '@/services/share';
import { SessionBar } from '@/components/SessionBar';
import { initNotifications } from '@/services/notify';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Shell() {
  const p = useTheme();
  const hydrated = useApp((s) => s.hydrated);
  const userId = useApp((s) => s.userId);
  const lang = useApp((s) => s.settings.lang);
  useTelemetryEngine(hydrated && !!userId);
  useStationLinks(hydrated && !!userId);
  usePeriodicChecks(hydrated && !!userId);
  useSharing(hydrated ? userId : undefined);

  const router = useRouter();
  const [splash, setSplash] = useState(true);
  const onSplashDone = useCallback(() => {
    const s = useApp.getState();
    const u = s.users.find((x) => x.id === s.userId);
    if (!u) router.replace('/onboarding');
    else if (u.role === 'breeder' && u.farmIds.length === 0) router.replace('/(auth)/farm-setup');
    setSplash(false);
  }, [router]);
  useEffect(() => { applyDirection(lang); }, [lang]);
  useEffect(() => { if (userId) initNotifications(); }, [userId]);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <StatusBar style={p.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg }, animation: 'slide_from_right', animationDuration: 280, gestureEnabled: true }}>
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="discover" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      </Stack>
      {!!userId && <SessionBar />}
      <ConfirmHost />
      {!!userId && <NotificationBanner />}
      {splash && <SplashView onDone={onSplashDone} />}
    </View>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold, Amiri_400Regular, Amiri_700Bold, PlayfairDisplay_400Regular, PlayfairDisplay_400Regular_Italic });
  const hydrated = useApp((s) => s.hydrated);
  useEffect(() => { if (loaded && hydrated) SplashScreen.hideAsync().catch(() => {}); }, [loaded, hydrated]);
  if (!loaded || !hydrated) return <View style={{ flex: 1, backgroundColor: '#030A08' }} />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
