// Reusable full-screen background with optional blur and a vertical
// dark gradient overlay so on-screen content stays readable on top of any image.
//
// Implementation note: the gradient is rendered via react-native-svg (already
// shipped in this project) instead of expo-linear-gradient, so the bundle does
// NOT need a native dev-client rebuild to render correctly on iOS or Android.
// Children render above the gradient and are NOT blurred.

import React, { useContext } from 'react';
import {
  Animated,
  ImageBackground,
  StyleSheet,
  SafeAreaView,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Rect } from 'react-native-svg';

import { useGarageScene } from '../context/GarageSceneContext';
import { useGarageSceneCrossfade } from '../hooks/useGarageSceneCrossfade';
import { DEFAULT_SCENE_ID, getSceneById, getSceneImageSource } from '../theme/garageScenes';
import { AuthContext } from '../context/AuthManager';
import { useHideStickyChromeForKeyboard } from '../hooks/useCompactChrome';
import AppFooter from './common/AppFooter';
import { RouteFooterBridge } from './screenBackgroundRoute';

/** Shared with web — calendar/dense screens may pass a wider column on web only. */
export const WEB_CONTENT_MAX_WIDTH_DEFAULT = 720;
export const WEB_CONTENT_MAX_WIDTH_WIDE = 1100;

const DEFAULT_STOPS = [
  { offset: '0', color: '#000', opacity: '0.65' },
  { offset: '0.5', color: '#000', opacity: '0.45' },
  { offset: '1', color: '#000', opacity: '0.75' },
];

/** Dark underlay while scene images load / remount — matches App.js / web ScreenBackground. */
const SCENE_UNDERLAY = '#0b1220';

// Hoisted: creating Animated.createAnimatedComponent inside render remounts the
// image on every parent setState (e.g. typing) and flashes white on iOS.
const AnimatedImageBackground = Animated.createAnimatedComponent(ImageBackground);

function SceneGradientOverlay({ stops }) {
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      preserveAspectRatio="none"
    >
      <Defs>
        <SvgLinearGradient id="screenBgOverlay" x1="0" y1="0" x2="0" y2="1">
          {stops.map((s, i) => (
            <Stop
              key={i}
              offset={s.offset}
              stopColor={s.color}
              stopOpacity={s.opacity}
            />
          ))}
        </SvgLinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#screenBgOverlay)" />
    </Svg>
  );
}

function NativeSceneLayer({ scene, opacity, blurRadius, style }) {
  return (
    <AnimatedImageBackground
      source={getSceneImageSource(scene)}
      style={[StyleSheet.absoluteFill, style, { opacity }]}
      resizeMode="cover"
      blurRadius={blurRadius}
    />
  );
}

function GarageSceneBackgroundLayers({ blurRadius = 2 }) {
  const { selectedSceneId, isReady } = useGarageScene();
  const { activeScene, outgoingScene, incomingOpacity, outgoingOpacity } =
    useGarageSceneCrossfade(selectedSceneId, { enabled: isReady });

  const stops = activeScene.overlay ?? DEFAULT_STOPS;
  const sceneBlur = activeScene.blur?.native ?? blurRadius;

  return (
    <>
      {outgoingScene ? (
        <NativeSceneLayer
          scene={outgoingScene}
          opacity={outgoingOpacity}
          blurRadius={outgoingScene.blur?.native ?? blurRadius}
        />
      ) : null}
      <NativeSceneLayer
        scene={activeScene}
        opacity={outgoingScene ? incomingOpacity : 1}
        blurRadius={sceneBlur}
      />
      <SceneGradientOverlay stops={stops} />
    </>
  );
}

export default function ScreenBackground({
  source,
  blurRadius = 2,
  resizeMode = 'cover',
  safeArea = true,
  gradientStops,
  /** Web-only; ignored on native (kept for a shared call site). */
  contentMaxWidth: _contentMaxWidth,
  style,
  contentStyle,
  children,
  routeName = null,
  enableRouteDetection = true,
}) {
  const stops = gradientStops ?? DEFAULT_STOPS;
  const Wrapper = safeArea ? SafeAreaView : View;
  const useGarageSceneBackground = source == null;
  const authContext = useContext(AuthContext);
  const isAuthenticated = !!authContext?.isAuthenticated;
  const hideFooterForKeyboard = useHideStickyChromeForKeyboard();

  const renderBackground = (showFooter) => {
    const footerVisible = showFooter && !hideFooterForKeyboard;
    if (useGarageSceneBackground) {
      return (
        <View style={[styles.image, style]}>
          <GarageSceneBackgroundLayers blurRadius={blurRadius} />
          <Wrapper style={[styles.content, contentStyle]}>
            <View style={styles.contentWrapper}>{children}</View>
            {footerVisible ? <AppFooter /> : null}
          </Wrapper>
        </View>
      );
    }

    const fallbackSource = getSceneImageSource(getSceneById(DEFAULT_SCENE_ID));

    return (
      <ImageBackground
        source={source ?? fallbackSource}
        style={[styles.image, style]}
        resizeMode={resizeMode}
        blurRadius={blurRadius}
      >
        <SceneGradientOverlay stops={stops} />
        <Wrapper style={[styles.content, contentStyle]}>
          <View style={styles.contentWrapper}>{children}</View>
          {footerVisible ? <AppFooter /> : null}
        </Wrapper>
      </ImageBackground>
    );
  };

  return (
    <RouteFooterBridge
      isAuthenticated={isAuthenticated}
      routeName={routeName}
      enableRouteDetection={enableRouteDetection}
    >
      {renderBackground}
    </RouteFooterBridge>
  );
}

const styles = StyleSheet.create({
  image: {
    flex: 1,
    backgroundColor: SCENE_UNDERLAY,
  },
  content: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  contentWrapper: {
    flex: 1,
  },
});
