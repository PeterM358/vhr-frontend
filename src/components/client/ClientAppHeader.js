/**
 * Client nested chrome: icon-only back + language + notifications bell.
 * Compact (phones): omit chrome title so long BG strings don't fight the icons.
 */

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Badge } from 'react-native-paper';

import AppNavigationBar from '../common/AppNavigationBar';
import CompactLanguageSelector from '../common/CompactLanguageSelector';
import BackHeaderButton, {
  backControlAccessibilityLabel,
  useEffectiveIconOnlyBack,
} from '../../navigation/BackHeaderButton';
import GlassNavIconButton from '../../navigation/GlassNavIconButton';
import { useIsCompactChrome } from '../../hooks/useCompactChrome';
import useClientHeaderChrome from '../../hooks/useClientHeaderChrome';
import { useTranslation } from '../../i18n';

export default function ClientAppHeader({
  title,
  subtitle,
  showBack = true,
  backLabel = 'Back',
  onBack,
  iconOnlyBack = true,
  showNotifications = true,
  unreadCount: unreadProp,
  onNotificationsPress,
  scrolled = false,
  compact = false,
  style,
  ...rest
}) {
  const { t } = useTranslation();
  const isCompactChrome = useIsCompactChrome();
  const effectiveIconOnlyBack = useEffectiveIconOnlyBack(true);
  const chrome = useClientHeaderChrome();
  const unreadCount = unreadProp != null ? unreadProp : chrome.unreadCount;
  const handleNotifications = onNotificationsPress || chrome.openNotifications;
  // Phones: body already has section headings — keep chrome for actions only.
  const chromeTitle = isCompactChrome ? undefined : title;
  const chromeSubtitle = isCompactChrome ? undefined : subtitle;

  return (
    <AppNavigationBar
      title={chromeTitle}
      subtitle={chromeSubtitle}
      showBack={false}
      backLabel={backLabel}
      onBack={onBack}
      iconOnlyBack={iconOnlyBack || effectiveIconOnlyBack}
      scrolled={scrolled}
      compact={compact || isCompactChrome}
      showLanguageSelector={false}
      leftAction={
        showBack && onBack ? (
          <BackHeaderButton
            onPress={onBack}
            label={backLabel}
            variant="glass"
            iconOnly
            accessibilityLabel={backControlAccessibilityLabel(backLabel)}
          />
        ) : null
      }
      rightAction={
        <View style={styles.rightRow}>
          <CompactLanguageSelector
            variant="dark"
            compact
            presentation={Platform.OS === 'web' ? 'portalDropdown' : 'modal'}
            style={styles.languageSelector}
          />
          {showNotifications ? (
            <View style={styles.iconWrap}>
              <GlassNavIconButton
                icon="bell-outline"
                onPress={handleNotifications}
                accessibilityLabel={t('clientChrome.notifications', null, 'Notifications')}
                title={t('clientChrome.notifications', null, 'Notifications')}
              />
              {unreadCount > 0 ? <Badge style={styles.badge}>{unreadCount}</Badge> : null}
            </View>
          ) : null}
        </View>
      }
      style={style}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  languageSelector: {
    maxWidth: 92,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#ef4444',
    color: '#fff',
    fontSize: 10,
    minWidth: 16,
    height: 16,
    lineHeight: 16,
  },
});
