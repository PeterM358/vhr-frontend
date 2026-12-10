/**
 * Google OAuth bridge — useIdTokenAuthRequest so native/web get an id_token
 * without shipping a client secret for code exchange.
 */
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import { getGoogleOAuthClientConfig, shouldEnableGoogleOAuth } from './googleOAuthConfig';

function LoginGoogleOAuthBridgeInner({ onIdToken, onReady, clientConfig }) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(clientConfig);

  useEffect(() => {
    if (!onReady) return;
    onReady({
      promptAsync: () => promptAsync(),
      ready: Boolean(request),
    });
  }, [onReady, promptAsync, request]);

  useEffect(() => {
    if (!response) return;
    if (response.type !== 'success') {
      if (response.type === 'error') {
        onIdToken?.(null, response.error || new Error('Google sign-in cancelled'));
      }
      return;
    }
    const idToken =
      response.params?.id_token ||
      response.authentication?.idToken ||
      null;
    if (!idToken) {
      onIdToken?.(null, new Error('missing_id_token'));
      return;
    }
    onIdToken?.(idToken, null);
  }, [response, onIdToken]);

  return null;
}

export default function LoginGoogleOAuthBridge({ onIdToken, onReady }) {
  if (!shouldEnableGoogleOAuth()) {
    return null;
  }

  const clientConfig = getGoogleOAuthClientConfig();
  if (Platform.OS === 'android' && !clientConfig.androidClientId) {
    return null;
  }
  if (Platform.OS === 'ios' && !clientConfig.iosClientId && !clientConfig.webClientId && !clientConfig.expoClientId) {
    return null;
  }
  if (Platform.OS === 'web' && !clientConfig.webClientId && !clientConfig.expoClientId) {
    return null;
  }

  return (
    <LoginGoogleOAuthBridgeInner
      onIdToken={onIdToken}
      onReady={onReady}
      clientConfig={clientConfig}
    />
  );
}
