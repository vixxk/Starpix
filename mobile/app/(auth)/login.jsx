import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import AuthHeader from '../../src/components/AuthHeader';
import { FONTS } from '../../src/constants/colors';
import { fontScale, wp, hp } from '../../src/utils/responsive';
import { useAuthStore } from '../../src/store/useAuthStore';
import { checkHasActiveSubscription } from '../../src/utils/subscription';
import { hapticTap } from '../../src/utils/haptics';
import { getPublicWebUrl } from '../../src/utils/api';

function GoogleLogoSvg({ size = 22 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  );
}

export default function LoginScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { signInWithGoogle, isAuthenticating, error, clearError } = useAuthStore();

  useEffect(() => {
    if (clearError) clearError();
  }, [clearError]);

  const handleGoogleSignIn = async () => {
    if (isAuthenticating) return;
    hapticTap();
    if (clearError) clearError();

    try {
      const signedInUser = await signInWithGoogle({
        notConfigured: t('auth_google_not_configured'),
        buildRequired: t('auth_google_build_required'),
        playServices: t('auth_google_play_services'),
        failed: t('auth_google_failed'),
      });

      if (!signedInUser) return; // user cancelled picker

      if (signedInUser.isNewUser && !signedInUser.profilePhoto) {
        router.replace({
          pathname: '/edit-profile',
          params: { isFirstTime: 'true' },
        });
      } else if (checkHasActiveSubscription(signedInUser)) {
        router.replace('/(tabs)');
      } else {
        router.replace('/vip');
      }
    } catch (_) {
      // Error is stored in useAuthStore and displayed in the inline error box
    }
  };

  const openLink = (url) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" translucent backgroundColor="transparent" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <AuthHeader showBack={false} />

        <View
          style={[
            styles.card,
            { paddingBottom: Math.max(insets.bottom, hp(0.03)) + hp(0.025) },
          ]}
        >
          <View style={styles.topContent}>
            <Text allowFontScaling={false} style={styles.title}>
              {t('auth_welcome_title')}
            </Text>
            <Text allowFontScaling={false} style={styles.subtitle}>
              {t('auth_google_subtitle')}
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={fontScale(16)} color="#EF4444" />
                <Text allowFontScaling={false} style={styles.errorText}>
                  {error}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={handleGoogleSignIn}
              activeOpacity={0.85}
              disabled={isAuthenticating}
              style={[styles.googleButton, isAuthenticating && styles.buttonDisabled]}
            >
              {isAuthenticating ? (
                <ActivityIndicator size="small" color="#EE1D24" style={styles.googleIconWrap} />
              ) : (
                <View style={styles.googleIconWrap}>
                  <GoogleLogoSvg size={fontScale(22)} />
                </View>
              )}
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                style={styles.googleButtonText}
              >
                {isAuthenticating ? t('auth_signing_in') : t('auth_continue_with_google')}
              </Text>
            </TouchableOpacity>

            <View style={styles.securityRow}>
              <View style={styles.securityIconBox}>
                <Ionicons name="shield-checkmark" size={fontScale(14)} color="#16A34A" />
              </View>
              <Text allowFontScaling={false} style={styles.securityText}>
                {t('auth_google_note')}
              </Text>
            </View>
          </View>

          <View style={styles.termsFooter}>
            <Text allowFontScaling={false} style={styles.termsText}>
              {t('auth_terms_prefix')}
              <Text
                style={styles.termsLink}
                onPress={() => openLink(getPublicWebUrl('/terms'))}
              >
                {t('auth_terms_of_service')}
              </Text>
              {t('auth_and')}
              <Text
                style={styles.termsLink}
                onPress={() => openLink(getPublicWebUrl('/privacy'))}
              >
                {t('auth_privacy_policy')}
              </Text>
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
  },
  card: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: wp(0.08),
    borderTopRightRadius: wp(0.08),
    marginTop: -hp(0.032),
    paddingHorizontal: wp(0.065),
    paddingTop: hp(0.045),
  },
  topContent: {
    width: '100%',
  },
  title: {
    fontSize: fontScale(24),
    fontFamily: FONTS.bold,
    color: '#111827',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontScale(13.5),
    fontFamily: FONTS.medium,
    color: '#6B7280',
    marginTop: hp(0.01),
    textAlign: 'center',
    lineHeight: fontScale(20),
    paddingHorizontal: wp(0.02),
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(0.02),
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: wp(0.03),
    paddingHorizontal: wp(0.035),
    paddingVertical: hp(0.013),
    marginTop: hp(0.025),
  },
  errorText: {
    color: '#DC2626',
    fontSize: fontScale(12),
    fontFamily: FONTS.medium,
    flex: 1,
    lineHeight: fontScale(17),
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: hp(0.068),
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: wp(0.04),
    marginTop: hp(0.042),
    paddingHorizontal: wp(0.05),
    paddingVertical: hp(0.014),
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  googleIconWrap: {
    width: fontScale(24),
    height: fontScale(24),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: wp(0.03),
  },
  googleButtonText: {
    fontSize: fontScale(15.5),
    fontFamily: FONTS.bold,
    color: '#111827',
    letterSpacing: 0.1,
    textAlign: 'center',
    flexShrink: 1,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: hp(0.022),
    paddingHorizontal: wp(0.02),
  },
  securityIconBox: {
    marginRight: wp(0.018),
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityText: {
    fontSize: fontScale(11.5),
    fontFamily: FONTS.medium,
    color: '#6B7280',
    textAlign: 'center',
    flexShrink: 1,
  },
  termsFooter: {
    marginTop: hp(0.05),
    alignItems: 'center',
    paddingHorizontal: wp(0.04),
  },
  termsText: {
    fontSize: fontScale(10.5),
    fontFamily: FONTS.medium,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: fontScale(16),
  },
  termsLink: {
    color: '#EE1D24',
    fontFamily: FONTS.semibold,
    textDecorationLine: 'underline',
  },
});
