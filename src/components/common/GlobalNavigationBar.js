/**
 * Client drawer home — floating glass nav with menu, title, notifications, profile, logout.
 */

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Badge } from 'react-native-paper';
import AppNavigationBar from './AppNavigationBar';
import GlassNavIconButton from '../navigation/GlassNavIconButton';
import CompactLanguageSelector from './CompactLanguageSelector';
import { useTranslation } from '../../i18n';

export default function GlobalNavigationBar({
  title,
  unreadNotifications = 0,
  menuBadge = 0,
  onMenuPress,
  onNotificationsPress,
  onProfilePress,
  onLogoutPress,
  scrolled = false,
  showProfile = true,
}) {
  const { t } = useTranslation();

  return (
    <AppNavigationBar
      showBack={false}
      title={title}
      scrolled={scrolled}
      showLanguageSelector={false}
      leftAction={
        <View style={styles.leftRow}>
          <View style={styles.bellWrap}>
            <GlassNavIconButton
              icon="menu"
              onPress={onMenuPress}
              accessibilityLabel={t('common.menu', null, 'Open menu')}
            />
            {menuBadge > 0 ? (
              <Badge style={styles.notificationBadge}>{menuBadge}</Badge>
            ) : null}
          </View>
          <CompactLanguageSelector
            variant="dark"
            compact
            presentation={Platform.OS === 'web' ? 'portalDropdown' : 'modal'}
            style={styles.languageSelector}
          />
        </View>
      }
      rightAction={
        <View style={styles.rightRow}>
          <View style={styles.bellWrap}>
            <GlassNavIconButton
              icon="bell-outline"
              onPress={onNotificationsPress}
              accessibilityLabel={t('clientChrome.notifications', null, 'Notifications')}
            />
            {unreadNotifications > 0 ? (
              <Badge style={styles.notificationBadge}>{unreadNotifications}</Badge>
            ) : null}
          </View>
          {showProfile && onProfilePress ? (
            <GlassNavIconButton
              icon="account-circle-outline"
              onPress={onProfilePress}
              accessibilityLabel={t('clientChrome.profile', null, 'Profile')}
            />
          ) : null}
          <GlassNavIconButton
            icon="logout"
            onPress={onLogoutPress}
            accessibilityLabel={t('common.logout')}
          />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  languageSelector: {
    maxWidth: 92,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bellWrap: {
    position: 'relative',
  },
  notificationBadge: {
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
