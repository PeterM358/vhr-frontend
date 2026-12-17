/**
 * Org workspace chrome: menu + calendar + notifications + profile + logout
 * (mirrors client/partner headers).
 *
 * Layout rule:
 * - Dashboard: hamburger left; language + action icons on the right — one row.
 * - Nested/detail: back + menu left; language + actions right — no wrap/stack.
 * - Title (org name): wide/web only. Compact/mobile hides it (long names belong in
 *   body / company account). When shown, ellipsis + soft char cap.
 */

import React, { useCallback, useContext } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Badge } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';

import AppNavigationBar from '../common/AppNavigationBar';
import CompactLanguageSelector from '../common/CompactLanguageSelector';
import BackHeaderButton, {
  backControlAccessibilityLabel,
  useEffectiveIconOnlyBack,
} from '../navigation/BackHeaderButton';
import GlassNavIconButton from '../navigation/GlassNavIconButton';
import { AuthContext } from '../../context/AuthManager';
import { logout } from '../../api/auth';
import { useIsCompactChrome } from '../../hooks/useCompactChrome';
import { useTranslation } from '../../i18n';
import useOrgHeaderChrome from '../../hooks/useOrgHeaderChrome';

export default function OrgAppHeader({
  title,
  subtitle,
  mode = 'dashboard',
  onBack,
  onTitlePress,
  showBack,
  backLabel,
  iconOnlyBack = true,
  rightAction,
  scrolled = false,
  compact = false,
  style,
  showCalendar = true,
  showNotifications = true,
  showProfile = true,
  loadCalendarBadge = true,
}) {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { setAuthToken, setIsAuthenticated, setUserEmailOrPhone } = useContext(AuthContext);
  const isDashboard = mode === 'dashboard';
  const isCompactChrome = useIsCompactChrome();
  const effectiveIconOnlyBack = useEffectiveIconOnlyBack(iconOnlyBack);
  // Wide web/desktop: show org name. Phones / narrow: hide (avoids crush vs icons).
  const chromeTitle = isCompactChrome ? undefined : truncateChromeTitle(title);
  const chromeSubtitle = isCompactChrome ? undefined : subtitle;
  const chrome = useOrgHeaderChrome({
    loadCalendarBadge: showCalendar && loadCalendarBadge,
  });
  const nestedShowBack = showBack != null ? showBack : Boolean(onBack);

  const handleLogout = useCallback(async () => {
    await logout(navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone);
  }, [navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone]);

  const languageSelector = (
    <CompactLanguageSelector
      variant="dark"
      compact
      presentation={Platform.OS === 'web' ? 'portalDropdown' : 'modal'}
      style={styles.languageSelector}
    />
  );

  const iconActions = (
    <>
      {showCalendar ? (
        <View style={styles.iconWrap}>
          <GlassNavIconButton
            icon="calendar-month-outline"
            onPress={chrome.openCalendar}
            accessibilityLabel={t('org.chrome.calendar', null, 'Fleet deadlines')}
          />
          {chrome.calendarBadgeCount > 0 ? (
            <Badge style={styles.badge}>{chrome.calendarBadgeCount}</Badge>
          ) : null}
        </View>
      ) : null}
      {showNotifications ? (
        <View style={styles.iconWrap}>
          <GlassNavIconButton
            icon="bell-outline"
            onPress={chrome.openNotifications}
            accessibilityLabel={t('org.chrome.notifications', null, 'Notifications')}
          />
          {chrome.unreadCount > 0 ? <Badge style={styles.badge}>{chrome.unreadCount}</Badge> : null}
        </View>
      ) : null}
      {showProfile ? (
        <GlassNavIconButton
          icon="account-circle-outline"
          onPress={chrome.openProfile}
          accessibilityLabel={t('org.chrome.companyAccount', null, 'Company account')}
        />
      ) : null}
      {rightAction}
      <GlassNavIconButton
        icon="logout"
        onPress={handleLogout}
        accessibilityLabel={t('common.logout')}
      />
    </>
  );

  if (isDashboard) {
    return (
      <AppNavigationBar
        showBack={false}
        title={chromeTitle}
        subtitle={chromeSubtitle}
        onTitlePress={onTitlePress}
        scrolled={scrolled}
        compact={compact || isCompactChrome}
        showLanguageSelector={false}
        style={style}
        leftAction={
          <View style={styles.iconWrap}>
            <GlassNavIconButton
              icon="menu"
              onPress={chrome.openMenu}
              accessibilityLabel={t('common.menu', null, 'Open menu')}
            />
            {chrome.menuBadge > 0 ? <Badge style={styles.badge}>{chrome.menuBadge}</Badge> : null}
          </View>
        }
        rightAction={
          <View style={styles.rightRow}>
            {languageSelector}
            {iconActions}
          </View>
        }
      />
    );
  }

  return (
    <AppNavigationBar
      title={title}
      subtitle={subtitle}
      showBack={false}
      onBack={onBack}
      onTitlePress={onTitlePress}
      backLabel={backLabel}
      iconOnlyBack={iconOnlyBack}
      scrolled={scrolled}
      compact={compact}
      showLanguageSelector={false}
      style={style}
      leftAction={
        <View style={styles.leftRow}>
          {nestedShowBack && onBack ? (
            <BackHeaderButton
              onPress={onBack}
              label={backLabel || t('common.back', null, 'Back')}
              variant="glass"
              iconOnly={effectiveIconOnlyBack}
              accessibilityLabel={backControlAccessibilityLabel(
                backLabel || t('common.back', null, 'Back')
              )}
            />
          ) : null}
          <View style={styles.iconWrap}>
            <GlassNavIconButton
              icon="menu"
              onPress={chrome.openMenu}
              accessibilityLabel={t('common.menu', null, 'Open menu')}
            />
            {chrome.menuBadge > 0 ? <Badge style={styles.badge}>{chrome.menuBadge}</Badge> : null}
          </View>
        </View>
      }
      rightAction={
        <View style={styles.rightRow}>
          {languageSelector}
          {iconActions}
        </View>
      }
    />
  );
}

/** Soft cap so a long legal company name cannot dominate the glass pill. */
function truncateChromeTitle(value, maxChars = 28) {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

const styles = StyleSheet.create({
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'nowrap',
  },
  languageSelector: {
    maxWidth: 80,
    flexShrink: 0,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'nowrap',
    justifyContent: 'flex-end',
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
