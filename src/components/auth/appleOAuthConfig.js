import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Apple web Sign In uses a Services ID (not the iOS bundle id).
 * Expo only inlines static process.env.EXPO_PUBLIC_* reads.
 */
function trim(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function getAppleWebClientId() {
  if (Platform.OS !== 'web') return '';
  return (
    trim(process.env.EXPO_PUBLIC_APPLE_CLIENT_ID) ||
    trim(Constants.expoConfig?.extra?.appleClientId) ||
    ''
  );
}

export function shouldEnableAppleWebSignIn() {
  return getAppleWebClientId().length > 0;
}

/** Must match a Return URL registered on the Services ID (same origin as the page). */
export function getAppleWebRedirectUri() {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return '';
  }
  return `${window.location.origin}/`;
}
