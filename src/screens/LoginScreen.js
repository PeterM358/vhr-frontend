import React, { useCallback, useContext, useState, useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Text, TextInput, Button, ActivityIndicator, useTheme } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { composeAuthPhone, login, googleLogin, appleLogin } from '../api/auth';
import { buildShopAuthReset, resolveShopEntryRoute } from '../utils/shopAuthNavigation';
import {
  resetToClientDashboard,
  consumeAuthReturnUrl,
  waitForAuthContextCommit,
} from '../navigation/authNavigation';
import { resetNavigationToCanonicalPath } from '../navigation/webLinking';
import { AuthContext } from '../context/AuthManager';
import { STORAGE_KEYS } from '../constants/storageKeys';
import BaseStyles from '../styles/base';
import ScreenBackground from '../components/ScreenBackground';
import { COLORS } from '../constants/colors';
import { shouldEnableGoogleOAuth } from '../components/auth/googleOAuthConfig';
import { safeError } from '../utils/logger';
import PhoneCountryField from '../components/auth/PhoneCountryField';
import SocialAuthButtons from '../components/auth/SocialAuthButtons';
import DashboardCard from '../components/dashboard/DashboardCard';
import { useTranslation } from '../i18n';
import AuthPublicEscape from '../components/auth/AuthPublicEscape';
import AuthLegalLinks from '../components/auth/AuthLegalLinks';
import { splitE164AgainstDialCatalogue } from '../constants/dialCountries';

export default function LoginScreen({ navigation, route }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { setIsAuthenticated, setAuthToken, setUserEmailOrPhone } = useContext(AuthContext);

  const [loginMethod, setLoginMethod] = useState('email');
  const [email, setEmail] = useState('');
  const [phonePrefix, setPhonePrefix] = useState('+359');
  const [phoneNational, setPhoneNational] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const googleOAuthEnabled = shouldEnableGoogleOAuth();

  const authInputTheme = useMemo(
    () => ({
      ...theme,
      colors: {
        ...theme.colors,
        primary: COLORS.ACCENT,
        background: '#07111f',
        placeholder: 'rgba(226,232,240,0.65)',
        text: '#ffffff',
      },
    }),
    [theme]
  );

  // route is optional on web deep links — never assume params exist
  void route;

  useEffect(() => {
    const loadLastLogin = async () => {
      try {
        const last = await AsyncStorage.getItem('@last_login_email');
        if (!last) return;
        if (last.startsWith('+')) {
          setLoginMethod('phone');
          const split = splitE164AgainstDialCatalogue(last);
          setPhonePrefix(split.prefix || '+359');
          setPhoneNational(split.national || '');
        } else {
          setLoginMethod('email');
          setEmail(last);
        }
      } finally {
        setReady(true);
      }
    };
    loadLastLogin();
  }, []);

  const finishClientLogin = useCallback(async (navigationRef) => {
    await waitForAuthContextCommit();
    const returnPath = await consumeAuthReturnUrl();
    if (returnPath && resetNavigationToCanonicalPath(navigationRef, returnPath)) {
      return;
    }
    resetToClientDashboard(navigationRef);
  }, []);

  const applySocialSession = useCallback(
    async (data) => {
      const identifier =
        (data.email && String(data.email).trim()) ||
        (data.phone && String(data.phone).trim()) ||
        '';
      setAuthToken(data.access);
      setIsAuthenticated(true);
      setUserEmailOrPhone(identifier);

      await AsyncStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, data.access);
      await AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, data.refresh);
      if (data.user_id != null) {
        await AsyncStorage.setItem(STORAGE_KEYS.USER_ID, String(data.user_id));
      }
      const shopMode =
        Boolean(data.is_shop) ||
        (Array.isArray(data.shop_profiles) && data.shop_profiles.length > 0) ||
        (Array.isArray(data.shop_memberships) && data.shop_memberships.length > 0);
      await AsyncStorage.setItem(STORAGE_KEYS.IS_SHOP, shopMode ? 'true' : 'false');
      await AsyncStorage.setItem(STORAGE_KEYS.IS_CLIENT, data.is_client ? 'true' : 'false');
      await AsyncStorage.setItem(
        STORAGE_KEYS.EMAIL_VERIFIED,
        data.email_verified ? 'true' : 'false',
      );
      if (data.is_client) {
        await AsyncStorage.removeItem(STORAGE_KEYS.SIGNUP_ACCOUNT_KIND);
      }
      if (identifier) {
        await AsyncStorage.setItem('@last_login_email', identifier);
      }

      if (shopMode) {
        const shopRoute = await resolveShopEntryRoute({ authData: data });
        await waitForAuthContextCommit();
        navigation.reset(buildShopAuthReset(shopRoute));
      } else {
        await finishClientLogin(navigation);
      }
    },
    [navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone, finishClientLogin]
  );

  const handleGoogleIdToken = useCallback(
    async (idToken) => {
      setError('');
      setLoading(true);
      try {
        const data = await googleLogin(idToken);
        await applySocialSession(data);
      } catch (oauthError) {
        safeError('Google login failed', oauthError);
        setError(t('auth.googleLoginFailed'));
      } finally {
        setLoading(false);
      }
    },
    [applySocialSession, t]
  );

  const handleAppleCredential = useCallback(
    async (credential) => {
      setError('');
      setLoading(true);
      try {
        const data = await appleLogin({
          identityToken: credential.identityToken,
          email: credential.email,
        });
        await applySocialSession(data);
      } catch (oauthError) {
        safeError('Apple login failed', oauthError);
        setError(t('auth.appleLoginFailed'));
      } finally {
        setLoading(false);
      }
    },
    [applySocialSession, t]
  );

  const handleLogin = async () => {
    const identifier =
      loginMethod === 'phone'
        ? composeAuthPhone(phonePrefix, phoneNational)
        : (email || '').trim();
    if (loginMethod === 'email') {
      if (!identifier) {
        setError(t('auth.emailRequired'));
        return;
      }
      if (!identifier.includes('@')) {
        setError(t('auth.emailInvalid'));
        return;
      }
    }
    if (loginMethod === 'phone' && (!identifier || !identifier.startsWith('+'))) {
      setError(t('auth.phoneRequired'));
      return;
    }
    if (!(password || '').trim()) {
      setError(t('auth.passwordRequired'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      await AsyncStorage.setItem('@last_login_email', identifier);
      const data = await login(identifier, password);

      setAuthToken(data.access);
      setIsAuthenticated(true);
      setUserEmailOrPhone(identifier);

      await AsyncStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, data.access);
      await AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, data.refresh);
      await AsyncStorage.setItem(STORAGE_KEYS.USER_ID, data.user_id.toString());
      const shopMode =
        Boolean(data.is_shop) ||
        (Array.isArray(data.shop_profiles) && data.shop_profiles.length > 0) ||
        (Array.isArray(data.shop_memberships) && data.shop_memberships.length > 0);
      await AsyncStorage.setItem(STORAGE_KEYS.IS_SHOP, shopMode ? 'true' : 'false');
      await AsyncStorage.setItem(STORAGE_KEYS.IS_CLIENT, data.is_client ? 'true' : 'false');
      await AsyncStorage.setItem(
        STORAGE_KEYS.EMAIL_VERIFIED,
        data.email_verified ? 'true' : 'false',
      );
      // Drop leftover company-signup intent from another session on this browser.
      if (data.is_client) {
        await AsyncStorage.removeItem(STORAGE_KEYS.SIGNUP_ACCOUNT_KIND);
      }

      if (data.shop_profiles && data.shop_profiles.length > 0) {
        await AsyncStorage.setItem(STORAGE_KEYS.SHOP_PROFILES, JSON.stringify(data.shop_profiles));
        await AsyncStorage.setItem(STORAGE_KEYS.CURRENT_SHOP_ID, data.shop_profiles[0].id.toString());
      } else if (data.shop_memberships && data.shop_memberships.length > 0) {
        await AsyncStorage.removeItem(STORAGE_KEYS.SHOP_PROFILES);
        const membershipShopId =
          data.shop_memberships[0]?.shop_id ?? data.shop_memberships[0]?.shopId;
        if (membershipShopId != null) {
          await AsyncStorage.setItem(STORAGE_KEYS.CURRENT_SHOP_ID, String(membershipShopId));
        } else {
          await AsyncStorage.removeItem(STORAGE_KEYS.CURRENT_SHOP_ID);
        }
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.SHOP_PROFILES);
        await AsyncStorage.removeItem(STORAGE_KEYS.CURRENT_SHOP_ID);
      }

      if (data.shop_memberships && data.shop_memberships.length > 0) {
        await AsyncStorage.setItem(STORAGE_KEYS.SHOP_MEMBERSHIPS, JSON.stringify(data.shop_memberships));
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.SHOP_MEMBERSHIPS);
      }

      const orgMemberships = Array.isArray(data.organization_memberships)
        ? data.organization_memberships
        : [];
      if (orgMemberships.length) {
        await AsyncStorage.setItem(
          STORAGE_KEYS.ORGANIZATION_MEMBERSHIPS,
          JSON.stringify(orgMemberships),
        );
        await AsyncStorage.setItem(
          STORAGE_KEYS.CURRENT_ORGANIZATION_ID,
          String(orgMemberships[0].id),
        );
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.ORGANIZATION_MEMBERSHIPS);
        await AsyncStorage.removeItem(STORAGE_KEYS.CURRENT_ORGANIZATION_ID);
      }

      const shopRoute = await resolveShopEntryRoute({ authData: data });
      if (
        shopRoute.name === 'OrgHome' ||
        (shopRoute.name === 'OrgOnboarding' && !data.is_client) ||
        shopRoute.name === 'Home' ||
        shopMode
      ) {
        const returnPath = await consumeAuthReturnUrl();
        if (returnPath && resetNavigationToCanonicalPath(navigation, returnPath)) {
          return;
        }
        await waitForAuthContextCommit();
        navigation.reset(buildShopAuthReset(shopRoute));
      } else {
        await finishClientLogin(navigation);
      }
    } catch (err) {
      safeError('Login failed', err);
      const retrySec = Number(err?.retryAfterSeconds) || 0;
      if (err?.status === 429 || retrySec > 0) {
        const minutes = Math.max(1, Math.ceil(retrySec / 60));
        setError(t('auth.loginRateLimited', { minutes }));
      } else if (err?.message && err.message !== 'Login failed. Please check your credentials.') {
        setError(err.message);
      } else {
        setError(t('auth.loginFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  const goToRegister = () => navigation.navigate('Register');

  if (!ready) {
    return (
      <ScreenBackground safeArea={false}>
        <View style={styles.loadingCenter}>
          <ActivityIndicator size="large" color={COLORS.PRIMARY} />
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground safeArea={false}>
      <KeyboardAwareScrollView
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={96}
        keyboardOpeningTime={0}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Math.max(insets.top, 12) + 12,
            // Extra room so password + submit stay scrollable above the keyboard.
            paddingBottom: Math.max(insets.bottom, 24) + 180,
          },
        ]}
      >
        <AuthPublicEscape title={t('auth.welcomeBack')} />
        <DashboardCard style={styles.authPanel}>
          <Text style={styles.kicker}>{t('auth.signIn')}</Text>
          <Text style={styles.subtitle}>
            {googleOAuthEnabled
              ? Platform.OS === 'android'
                ? t('auth.loginSubtitleOAuthGoogleOnly')
                : t('auth.loginSubtitleOAuth')
              : t('auth.loginSubtitle')}
          </Text>

          <SocialAuthButtons
            disabled={loading}
            onGoogleIdToken={handleGoogleIdToken}
            onAppleCredential={handleAppleCredential}
            onError={setError}
          />

          {error ? (
            <Text style={[styles.errorText, { color: theme.colors.error }]}>{error}</Text>
          ) : null}

          <View style={styles.methodSwitchRow}>
            <Button
              mode={loginMethod === 'email' ? 'contained' : 'outlined'}
              compact
              onPress={() => setLoginMethod('email')}
              style={styles.methodBtn}
            >
              {t('common.email')}
            </Button>
            <Button
              mode={loginMethod === 'phone' ? 'contained' : 'outlined'}
              compact
              onPress={() => setLoginMethod('phone')}
              style={styles.methodBtn}
            >
              {t('common.phone')}
            </Button>
          </View>

          {loginMethod === 'email' ? (
            <TextInput
              label={t('common.email')}
              mode="outlined"
              theme={authInputTheme}
              outlineColor="rgba(148,163,184,0.45)"
              activeOutlineColor={COLORS.ACCENT}
              textColor="#ffffff"
              outlineStyle={styles.inputOutline}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
          ) : (
            <PhoneCountryField
              prefix={phonePrefix}
              national={phoneNational}
              onChangePrefix={setPhonePrefix}
              onChangeNational={setPhoneNational}
              inputTheme={authInputTheme}
              style={styles.phoneField}
            />
          )}

          <TextInput
            label={t('auth.password')}
            mode="outlined"
            theme={authInputTheme}
            outlineColor="rgba(148,163,184,0.45)"
            activeOutlineColor={COLORS.ACCENT}
            textColor="#ffffff"
            outlineStyle={styles.inputOutline}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            style={styles.input}
          />

          <Button
            mode="text"
            onPress={() => navigation.navigate('PasswordRequestReset')}
            textColor={COLORS.ACCENT}
            compact
          >
            {t('auth.forgotPassword')}
          </Button>

          {loading ? (
            <ActivityIndicator size="large" style={BaseStyles.loginLoading} color={COLORS.ACCENT} />
          ) : (
            <Button
              mode="contained"
              onPress={handleLogin}
              style={[BaseStyles.loginButton, styles.fullBtn]}
              contentStyle={BaseStyles.loginButtonContent}
              labelStyle={BaseStyles.loginButtonLabel}
              buttonColor={COLORS.PRIMARY}
              textColor={COLORS.ON_PRIMARY}
            >
              {t('auth.signIn')}
            </Button>
          )}

          <Text style={styles.subText}>{t('auth.noAccount')}</Text>
          <Button mode="text" onPress={goToRegister} textColor={COLORS.ACCENT}>
            {t('auth.createAccount')}
          </Button>
        </DashboardCard>
        <AuthLegalLinks />
      </KeyboardAwareScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  loadingCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  authPanel: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  kicker: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.ACCENT,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.78)',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  errorText: {
    textAlign: 'center',
    marginBottom: 12,
  },
  input: {
    width: '100%',
    marginBottom: 10,
    backgroundColor: '#07111f',
    borderRadius: 14,
    color: '#ffffff',
  },
  inputOutline: {
    borderRadius: 14,
    overflow: 'visible',
  },
  methodSwitchRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  methodBtn: {
    flex: 1,
  },
  phoneField: {
    marginBottom: 8,
  },
  fullBtn: {
    width: '100%',
    alignSelf: 'center',
    marginTop: 8,
  },
  subText: {
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
    color: 'rgba(255,255,255,0.72)',
  },
});
