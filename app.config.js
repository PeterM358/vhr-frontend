// app.config.js
import { loadProjectEnv } from '@expo/env';
import fs from 'fs';
import path from 'path';

// Load .env.local / .env.development.local / .env (same order as Expo CLI)
loadProjectEnv(process.cwd());

const IOS_GOOGLE_SERVICES = './GoogleService-Info.plist';
const ANDROID_GOOGLE_SERVICES = './android/app/google-services.json';

function googleServicesFileIfExists(relativePath) {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  return fs.existsSync(absolutePath) ? relativePath : undefined;
}

const iosGoogleServicesFile = googleServicesFileIfExists(IOS_GOOGLE_SERVICES);
const androidGoogleServicesFile = googleServicesFileIfExists(ANDROID_GOOGLE_SERVICES);

export default {
  expo: {
    name: "Veversal",
    slug: "vhr-frontend",
    // Primary deep-link scheme is veversal://. Keep service1001 for older installs.
    scheme: ["veversal", "service1001"],
    version: "1.0.8",
    orientation: "portrait",
    icon: "./src/assets/icons/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    platforms: ["ios", "android", "web"],
    plugins: [
      "expo-notifications",
      "expo-apple-authentication",
      "@react-native-firebase/app",
      "@react-native-firebase/messaging",
      [
        "expo-build-properties",
        {
          android: {
            compileSdkVersion: 36,
            targetSdkVersion: 36,
            minSdkVersion: 24,
            usesCleartextTraffic: true
          },
          ios: {
            useFrameworks: "static"
          }
        }
      ]
    ],
    splash: {
      image: "./src/assets/icons/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#0b1220"
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.mihailovv.vhrfrontend",
      buildNumber: "33",
      usesAppleSignIn: true,
      // Exempt encryption (HTTPS only) — skips App Store Connect compliance prompt each build.
      // Home-screen label (ASC name can differ; CFBundleDisplayName is what users see under the icon).
      infoPlist: {
        CFBundleDisplayName: 'Veversal',
        ITSAppUsesNonExemptEncryption: false,
        // Required for APNs/FCM background delivery; expo-notifications usually
        // injects this on prebuild, but the checked-in ios/ tree was missing it.
        UIBackgroundModes: ['remote-notification'],
      },
      // Universal Links: https://…/path opens the installed app (emails, share).
      // Requires apple-app-site-association on the host + TEAMID replaced (see docs).
      associatedDomains: [
        "applinks:beta.veversal.com",
        "applinks:veversal.com",
        "applinks:www.veversal.com",
        "applinks:app.veversal.com",
      ],
      ...(iosGoogleServicesFile ? { googleServicesFile: iosGoogleServicesFile } : {}),
      // Enables react-native-google-maps + GMSServices on iOS (PROVIDER_GOOGLE).
      config: {
        googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
      },
    },
    android: {
      package: "com.mihailovv.vhrfrontend",
      versionCode: 10,
      adaptiveIcon: {
        foregroundImage: "./src/assets/icons/adaptive-icon.png",
        backgroundColor: "#ffffff"
      },
      // App Links: verified https hosts open the app when installed.
      // Requires assetlinks.json on the host (Play signing SHA-256 must be listed).
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          category: ["BROWSABLE", "DEFAULT"],
          data: [
            { scheme: "https", host: "beta.veversal.com", pathPrefix: "/" },
            { scheme: "https", host: "veversal.com", pathPrefix: "/" },
            { scheme: "https", host: "www.veversal.com", pathPrefix: "/" },
            { scheme: "https", host: "app.veversal.com", pathPrefix: "/" },
          ],
        },
      ],
      ...(androidGoogleServicesFile ? { googleServicesFile: androidGoogleServicesFile } : {}),
      config: {
        googleMaps: {
          apiKey: process.env.GOOGLE_MAPS_API_KEY
        }
      }
    },
    web: {
      name: "Veversal",
      shortName: "Veversal",
      description: "Your vehicle service universe.",
      favicon: "./src/assets/icons/favicon.png",
      bundler: "metro",
      output: "single",
      meta: {
        viewport: "width=device-width, initial-scale=1",
        "application-name": "Veversal",
        "apple-mobile-web-app-title": "Veversal",
      },
    },
    extra: {
      eas: {
        projectId: "cde03e84-e27d-4ec0-9712-519a847ceb2d"
      },
      firebaseMessagingEnabled: {
        ios: Boolean(iosGoogleServicesFile),
        android: Boolean(androidGoogleServicesFile),
      },
      googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
      googleClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
      googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
      googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
      appleClientId: process.env.EXPO_PUBLIC_APPLE_CLIENT_ID,
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL,
      wsBaseUrl: process.env.EXPO_PUBLIC_WS_BASE_URL,
      wsEnabled: process.env.EXPO_PUBLIC_WS_ENABLED,
    },
    owner: "mihailovv"
  }
};
