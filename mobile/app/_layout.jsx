import React, { useEffect } from 'react';
import { View, ActivityIndicator, Text } from 'react-native';
import { Stack, usePathname, useRouter, useGlobalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { Anton_400Regular } from '@expo-google-fonts/anton';
import { useAuthStore } from '../src/store/useAuthStore';
import { hydrateDownloadedCreations } from '../src/store/useCreationStore';
import { checkHasActiveSubscription } from '../src/utils/subscription';
import { initPlayBilling, endPlayBilling, recoverUnfinishedPurchases } from '../src/services/playBilling';
import AppErrorBoundary from '../src/components/AppErrorBoundary';
import { BRUTAL, COLORS } from '../src/constants/colors';
import * as SplashScreen from 'expo-splash-screen';
import { setAudioModeAsync } from 'expo-audio';
import '../src/i18n';

try {
  setAudioModeAsync({
    playsInSilentMode: true,
  }).catch(() => {});
} catch (e) {}

try {
  SplashScreen.hideAsync().catch(() => {});
} catch (e) {}

function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <ActivityIndicator size="large" color={COLORS.primary} />
      <Text style={{ color: COLORS.inkMuted, fontSize: 13 }}>Loading...</Text>
    </View>
  );
}

/**
 * Central auth guard for every route.
 * - Unsigned users go to login.
 * - Newly signed-up users on /edit-profile?isFirstTime=true (or users without a profile photo yet) can capture their selfie before hitting /vip.
 * - Authenticated users without active subscription are directed to /vip.
 */
function AuthGate({ children }) {
  const rawPathname = usePathname();
  const pathname = typeof rawPathname === 'string' ? rawPathname : '';
  const searchParams = useGlobalSearchParams();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);

  const isAuthRoute =
    pathname.startsWith('/(auth)') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/verify') ||
    pathname.includes('(auth)') ||
    pathname.includes('login') ||
    pathname.includes('signup') ||
    pathname.includes('verify');

  const isSubscriptionRoute =
    pathname === '/vip' ||
    pathname.startsWith('/vip') ||
    pathname.includes('vip');

  const isOnboardingProfileRoute =
    (pathname === '/edit-profile' || pathname.startsWith('/edit-profile')) &&
    (searchParams?.isFirstTime === 'true' || !user?.profilePhoto);

  const hasActiveSub = checkHasActiveSubscription(user);

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      if (!isAuthRoute) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (!hasActiveSub) {
      if (!isSubscriptionRoute && !isOnboardingProfileRoute) {
        router.replace('/vip');
      }
    } else if (isAuthRoute) {
      router.replace('/(tabs)');
    }
  }, [isLoading, isAuthRoute, isSubscriptionRoute, isOnboardingProfileRoute, hasActiveSub, user, pathname, router]);

  if (isLoading || (!user && !isAuthRoute)) {
    return <LoadingScreen />;
  }

  if (user && !hasActiveSub && !isSubscriptionRoute && !isOnboardingProfileRoute) {
    return <LoadingScreen />;
  }

  return children;
}

export default function RootLayout() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const hasActiveSub = checkHasActiveSubscription(user);

  const [, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
    Poppins_900Black,
    Anton_400Regular,
  });

  useEffect(() => {
    if (fontError) {
      console.warn('[Fonts] Font load warning:', fontError?.message);
    }
  }, [fontError]);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    initializeAuth();
    hydrateDownloadedCreations();
    initPlayBilling();
    return () => {
      endPlayBilling();
    };
  }, [initializeAuth]);

  useEffect(() => {
    if (token) {
      recoverUnfinishedPurchases();
    }
  }, [token]);

  return (
    <AppErrorBoundary>
      <AuthGate>
        <React.Fragment>
          <StatusBar style="dark" backgroundColor={BRUTAL.bone} />
          <Stack
            initialRouteName={user && hasActiveSub ? '(tabs)' : (user ? 'vip' : '(auth)')}
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: BRUTAL.bone },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="ai-video" options={{ headerShown: false }} />
            <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
            <Stack.Screen name="template/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
            <Stack.Screen name="preview/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
            <Stack.Screen name="campaign/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="settings" options={{ headerShown: false }} />
            <Stack.Screen name="feedback" options={{ headerShown: false }} />
            <Stack.Screen name="contact" options={{ headerShown: false }} />
            <Stack.Screen name="my-reports" options={{ headerShown: false }} />
            <Stack.Screen name="buy-credits" options={{ headerShown: false }} />
            <Stack.Screen name="transaction-history" options={{ headerShown: false }} />
            <Stack.Screen name="vip" options={{ headerShown: false }} />
          </Stack>
        </React.Fragment>
      </AuthGate>
    </AppErrorBoundary>
  );
}
