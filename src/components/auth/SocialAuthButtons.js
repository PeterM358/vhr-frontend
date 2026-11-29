import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import * as AppleAuthentication from 'expo-apple-authentication';

import { useTranslation } from '../../i18n';
import { shouldEnableGoogleOAuth } from './googleOAuthConfig';
import LoginGoogleOAuthBridge from './LoginGoogleOAuthBridge';

/**
 * Google + Apple social login actions for Login / Register.
 * Google works on web + native when client IDs are set.
 * Apple is native iOS (and mac Catalyst); web SIWA is follow-up.
 */
export default function SocialAuthButtons({
  onGoogleIdToken,
  onAppleCredential,
  onError,
  disabled = false,
}) {
  const { t } = useTranslation();
  const googlePromptRef = useRef(null);
  const [googleReady, setGoogleReady] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const googleEnabled = shouldEnableGoogleOAuth();

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (Platform.OS !== 'ios') {
        if (mounted) setAppleAvailable(false);
        return;
      }
      try {
        const ok = await AppleAuthentication.isAvailableAsync();
        if (mounted) setAppleAvailable(Boolean(ok));
      } catch {
        if (mounted) setAppleAvailable(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleGoogleReady = useCallback((api) => {
    googlePromptRef.current = api?.promptAsync || null;
    setGoogleReady(Boolean(api?.ready && api?.promptAsync));
  }, []);

  const handleGoogleIdToken = useCallback(
    async (idToken, err) => {
      setBusy(false);
      if (err || !idToken) {
        if (err?.message === 'missing_id_token') {
          onError?.(t('auth.googleNoToken'));
        } else if (err) {
          onError?.(t('auth.googleLoginFailed'));
        }
        return;
      }
      try {
        await onGoogleIdToken?.(idToken);
      } catch (e) {
        onError?.(t('auth.googleLoginFailed'));
      }
    },
    [onGoogleIdToken, onError, t]
  );

  const startGoogle = async () => {
    if (!googlePromptRef.current || busy || disabled) return;
    setBusy(true);
    try {
      await googlePromptRef.current();
    } catch {
      setBusy(false);
      onError?.(t('auth.googleLoginFailed'));
    }
  };

  const startApple = async () => {
    if (!appleAvailable || busy || disabled) return;
    setBusy(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential?.identityToken) {
        onError?.(t('auth.appleNoToken'));
        return;
      }
      await onAppleCredential?.({
        identityToken: credential.identityToken,
        email: credential.email || null,
        fullName: credential.fullName || null,
        user: credential.user || null,
      });
    } catch (e) {
      if (e?.code === 'ERR_REQUEST_CANCELED') {
        return;
      }
      onError?.(t('auth.appleLoginFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (!googleEnabled && !appleAvailable) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      {googleEnabled ? (
        <LoginGoogleOAuthBridge onIdToken={handleGoogleIdToken} onReady={handleGoogleReady} />
      ) : null}

      <View style={styles.dividerRow}>
        <View style={styles.line} />
        <Text style={styles.orText}>{t('auth.orContinueWith')}</Text>
        <View style={styles.line} />
      </View>

      {googleEnabled ? (
        <Button
          mode="outlined"
          onPress={startGoogle}
          disabled={disabled || busy || !googleReady}
          style={styles.btn}
          textColor="#f8fafc"
          icon="google"
        >
          {t('auth.continueWithGoogle')}
        </Button>
      ) : null}

      {appleAvailable ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={8}
          style={styles.appleBtn}
          onPress={startApple}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    marginBottom: 4,
    gap: 10,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(148,163,184,0.45)',
  },
  orText: {
    color: 'rgba(226,232,240,0.65)',
    fontSize: 12,
    fontWeight: '600',
  },
  btn: {
    borderColor: 'rgba(148,163,184,0.45)',
  },
  appleBtn: {
    width: '100%',
    height: 44,
  },
});
