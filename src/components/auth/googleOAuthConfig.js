import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Expo/Metro only inlines *static* process.env.EXPO_PUBLIC_* access.
 * Dynamic process.env[key] is always empty in the web bundle.
 */
function trim(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function fromExtra(...keys) {
  const extra = Constants.expoConfig?.extra || Constants.manifest?.extra || {};
  for (const key of keys) {
    const value = trim(extra?.[key]);
    if (value) return value;
  }
  return '';
}

function googleClientIdWeb() {
  return (
    trim(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID) ||
    trim(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) ||
    fromExtra('googleClientId')
  );
}

function googleClientIdIos() {
  return trim(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID) || fromExtra('googleIosClientId');
}

function googleClientIdAndroid() {
  return (
    trim(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID) ||
    fromExtra('googleAndroidClientId')
  );
}

/**
 * Enable Google only when the platform has a usable client id.
 * Android: require the Android OAuth client — enabling with web-only ids
 * often crashes expo-auth-session and took down Login/Register entirely.
 */
export function shouldEnableGoogleOAuth() {
  if (Platform.OS === 'web') {
    return googleClientIdWeb().length > 0;
  }
  if (Platform.OS === 'ios') {
    return googleClientIdIos().length > 0 || googleClientIdWeb().length > 0;
  }
  if (Platform.OS === 'android') {
    return googleClientIdAndroid().length > 0;
  }
  return false;
}

export function getGoogleOAuthClientConfig() {
  const expoClientId = googleClientIdWeb();
  const androidClientId = googleClientIdAndroid();
  const iosClientId = googleClientIdIos();
  const webClientId =
    Platform.OS === 'web'
      ? expoClientId
      : expoClientId || trim(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);

  const config = {};
  if (expoClientId) config.expoClientId = expoClientId;
  if (androidClientId) config.androidClientId = androidClientId;
  if (iosClientId) config.iosClientId = iosClientId;
  if (webClientId) config.webClientId = webClientId;
  return config;
}
