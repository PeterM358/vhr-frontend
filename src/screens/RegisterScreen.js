import React, { useContext, useState, useMemo } from 'react';
import { Platform, StyleSheet, View, Pressable } from 'react-native';
import { Text, TextInput, Button, Portal, Dialog, ActivityIndicator, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { composeAuthPhone, register, googleLogin, appleLogin } from '../api/auth';
import { AuthContext } from '../context/AuthManager';
import BaseStyles from '../styles/base';
import ScreenBackground from '../components/ScreenBackground';
import { COLORS } from '../constants/colors';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { buildShopAuthReset, resolveShopEntryRoute } from '../utils/shopAuthNavigation';
import { consumeAuthReturnUrl, resetToClientDashboard } from '../navigation/authNavigation';
import { resetNavigationToCanonicalPath } from '../navigation/webLinking';
import { safeError } from '../utils/logger';
import DashboardCard from '../components/dashboard/DashboardCard';
import AuthPublicEscape from '../components/auth/AuthPublicEscape';
import AuthLegalLinks from '../components/auth/AuthLegalLinks';
import PhoneCountryField from '../components/auth/PhoneCountryField';
import SocialAuthButtons from '../components/auth/SocialAuthButtons';
import { useTranslation } from '../i18n';
import { applyAuthSession } from '../utils/authSession';

export default function RegisterScreen({ navigation }) {
  const theme = useTheme();
  const { t, locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const { setIsAuthenticated, setAuthToken, setUserEmailOrPhone } = useContext(AuthContext);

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

  const [contactMethod, setContactMethod] = useState('email');
  const [email, setEmail] = useState('');
  const [phonePrefix, setPhonePrefix] = useState('+359');
  const [phoneNational, setPhoneNational] = useState('');
  const [password, setPassword] = useState('');
  const [accountKind, setAccountKind] = useState('person');
  const [saving, setSaving] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [dialogMessage, setDialogMessage] = useState('');

  const applyLocalAuthSession = async (data, identifier) => {
    await applyAuthSession(data, identifier, {
      setAuthToken,
      setIsAuthenticated,
      setUserEmailOrPhone,
    });
  };

  const finishSocialSignup = async (data) => {
    const identifier =
      (data.email && String(data.email).trim()) ||
      (data.phone && String(data.phone).trim()) ||
      '';
    await applyLocalAuthSession(data, identifier);
    await AsyncStorage.setItem(STORAGE_KEYS.SIGNUP_ACCOUNT_KIND, accountKind);
    const returnPath = await consumeAuthReturnUrl();
    if (returnPath && resetNavigationToCanonicalPath(navigation, returnPath)) {
      return;
    }
    if (accountKind === 'company') {
      navigation.reset(buildShopAuthReset({ name: 'OrgOnboarding' }));
      return;
    }
    if (data.is_client) {
      resetToClientDashboard(navigation);
      return;
    }
    const route = await resolveShopEntryRoute({
      wizardWhenIncomplete: true,
      authData: data,
    });
    navigation.reset(buildShopAuthReset(route));
  };

  const handleGoogleIdToken = async (idToken) => {
    setSaving(true);
    try {
      const data = await googleLogin(idToken);
      await finishSocialSignup(data);
    } catch (err) {
      safeError('Google signup failed', err);
      setDialogMessage(t('auth.googleLoginFailed'));
      setDialogVisible(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAppleCredential = async (credential) => {
    setSaving(true);
    try {
      const data = await appleLogin({
        identityToken: credential.identityToken,
        email: credential.email,
      });
      await finishSocialSignup(data);
    } catch (err) {
      safeError('Apple signup failed', err);
      setDialogMessage(t('auth.appleLoginFailed'));
      setDialogVisible(true);
    } finally {
      setSaving(false);
    }
  };

  const saveRegistration = async () => {
    let identifier = '';
    if (contactMethod === 'email') {
      identifier = email.trim();
      if (!identifier) {
        setDialogMessage(t('auth.emailRequired'));
        setDialogVisible(true);
        return;
      }
      if (!identifier.includes('@')) {
        setDialogMessage(t('auth.emailInvalid'));
        setDialogVisible(true);
        return;
      }
    } else {
      identifier = composeAuthPhone(phonePrefix, phoneNational);
      if (!identifier || !identifier.startsWith('+')) {
        setDialogMessage(t('auth.phoneRequired'));
        setDialogVisible(true);
        return;
      }
    }
    if (!(password || '').trim()) {
      setDialogMessage(t('auth.passwordRequired'));
      setDialogVisible(true);
      return;
    }

    setSaving(true);
    try {
      const isPerson = accountKind === 'person';
      const result = await register(identifier, password, isPerson, false, locale);

      await applyLocalAuthSession(result, identifier);
      await AsyncStorage.setItem(STORAGE_KEYS.SIGNUP_ACCOUNT_KIND, accountKind);

      const returnPath = await consumeAuthReturnUrl();
      if (returnPath && resetNavigationToCanonicalPath(navigation, returnPath)) {
        return;
      }
      if (returnPath && Platform.OS !== 'web') {
        // Native: return paths are invite deep links without web canonical mapper.
        if (String(returnPath).includes('organization-invite')) {
          const token = String(returnPath).split('organization-invite/')[1]?.split('?')[0] || '';
          if (token) {
            navigation.reset({
              index: 0,
              routes: [{ name: 'OrganizationMembershipInvite', params: { token: decodeURIComponent(token) } }],
            });
            return;
          }
        }
      }

      if (accountKind === 'company') {
        navigation.reset(buildShopAuthReset({ name: 'OrgOnboarding' }));
        return;
      }

      if (result.is_client) {
        resetToClientDashboard(navigation);
        return;
      }

      const route = await resolveShopEntryRoute({
        wizardWhenIncomplete: true,
        authData: result,
      });
      if (route.name === 'OrgHome' || route.name === 'OrgOnboarding' || route.name === 'Home' || result.is_shop) {
        navigation.reset(buildShopAuthReset(route));
      } else {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
      }
    } catch (err) {
      safeError('Registration failed', err);
      setDialogMessage(err.message || t('auth.registerFailed'));
      setDialogVisible(true);
    } finally {
      setSaving(false);
    }
  };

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
        <AuthPublicEscape preferLoginBack title={t('auth.signUpTitle')} />
        <DashboardCard style={styles.authPanel}>
          <Text style={styles.kicker}>{t('auth.signUp')}</Text>
          <Text style={styles.subtitle}>
            {Platform.OS === 'android'
              ? t('auth.signUpSubtitleGoogleOnly')
              : t('auth.signUpSubtitle')}
          </Text>

          <Text style={styles.rolePrompt}>{t('auth.accountKind')}</Text>

          <View style={styles.roleContainer}>
            <Pressable
              onPress={() => setAccountKind('person')}
              style={({ pressed }) => [
                styles.roleButton,
                accountKind === 'person' && styles.roleButtonSelected,
                pressed && styles.roleButtonPressed,
              ]}
            >
              <Text
                style={[styles.roleTitle, accountKind === 'person' && styles.roleTitleSelected]}
              >
                {t('auth.personRole')}
              </Text>
              <Text
                style={[styles.roleSub, accountKind === 'person' && styles.roleSubSelected]}
              >
                {t('auth.personRoleDescription')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setAccountKind('company')}
              style={({ pressed }) => [
                styles.roleButton,
                accountKind === 'company' && styles.roleButtonSelected,
                pressed && styles.roleButtonPressed,
              ]}
            >
              <Text
                style={[styles.roleTitle, accountKind === 'company' && styles.roleTitleSelected]}
              >
                {t('auth.companyRole')}
              </Text>
              <Text
                style={[styles.roleSub, accountKind === 'company' && styles.roleSubSelected]}
              >
                {t('auth.companyRoleDescription')}
              </Text>
            </Pressable>
          </View>

          <SocialAuthButtons
            disabled={saving}
            onGoogleIdToken={handleGoogleIdToken}
            onAppleCredential={handleAppleCredential}
            onError={(msg) => {
              setDialogMessage(msg);
              setDialogVisible(true);
            }}
          />

          <View style={styles.methodSwitchRow}>
            <Button
              mode={contactMethod === 'email' ? 'contained' : 'outlined'}
              onPress={() => setContactMethod('email')}
              style={styles.methodBtn}
              buttonColor={contactMethod === 'email' ? COLORS.PRIMARY : undefined}
              textColor={contactMethod === 'email' ? COLORS.ON_PRIMARY : COLORS.ACCENT}
            >
              {t('common.email')}
            </Button>
            <Button
              mode={contactMethod === 'phone' ? 'contained' : 'outlined'}
              onPress={() => setContactMethod('phone')}
              style={styles.methodBtn}
              buttonColor={contactMethod === 'phone' ? COLORS.PRIMARY : undefined}
              textColor={contactMethod === 'phone' ? COLORS.ON_PRIMARY : COLORS.ACCENT}
            >
              {t('auth.phoneNumber')}
            </Button>
          </View>

          {contactMethod === 'email' ? (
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

          {saving ? (
            <ActivityIndicator animating size="large" color={COLORS.ACCENT} style={styles.loading} />
          ) : (
            <Button
              mode="contained"
              onPress={saveRegistration}
              style={[BaseStyles.loginButton, styles.createButton]}
              contentStyle={BaseStyles.loginButtonContent}
              labelStyle={BaseStyles.loginButtonLabel}
              buttonColor={COLORS.PRIMARY}
              textColor={COLORS.ON_PRIMARY}
            >
              {t('auth.registerSubmit')}
            </Button>
          )}

          <Button
            mode="text"
            onPress={() => navigation.navigate('Login')}
            textColor={COLORS.ACCENT}
            style={styles.backBtn}
          >
            {t('auth.backToLogin')}
          </Button>
        </DashboardCard>
        <AuthLegalLinks />
      </KeyboardAwareScrollView>

      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)}>
          <Dialog.Title>{t('common.notice')}</Dialog.Title>
          <Dialog.Content>
            <Text>{dialogMessage}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button mode="text" onPress={() => setDialogVisible(false)}>
              {t('common.ok')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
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
    marginBottom: 22,
    lineHeight: 20,
  },
  input: {
    width: '100%',
    marginBottom: 12,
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
  rolePrompt: {
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
    fontWeight: '600',
    color: 'rgba(255,255,255,0.92)',
    letterSpacing: 0.2,
  },
  roleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  roleButton: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: 'rgba(148,163,184,0.35)',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.CARD_DARK,
    opacity: 0.72,
  },
  roleButtonSelected: {
    borderColor: COLORS.PRIMARY,
    backgroundColor: 'rgba(15,76,129,0.28)',
    opacity: 1,
  },
  roleButtonPressed: {
    opacity: 0.88,
  },
  roleTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.72)',
  },
  roleTitleSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  roleSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.55)',
    marginTop: 4,
    textAlign: 'center',
    lineHeight: 16,
  },
  roleSubSelected: {
    color: 'rgba(255,255,255,0.82)',
  },
  loading: {
    marginTop: 8,
  },
  createButton: {
    width: '100%',
    alignSelf: 'center',
    marginTop: 4,
  },
  backBtn: {
    marginTop: 12,
  },
});
