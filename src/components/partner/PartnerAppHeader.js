/**
 * Unified partner chrome: dashboard (menu/logout) or nested (back) + calendar + bell.
 * Wraps AppNavigationBar — does not replace DashboardHero.
 *
 * Same chrome layout rule as OrgAppHeader:
 * - Dashboard: menu + language left; icons right — one row.
 * - Nested: back left; language + icons in one right cluster — no wrap/stack.
 */

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Badge } from 'react-native-paper';

import AppNavigationBar from '../common/AppNavigationBar';
import CompactLanguageSelector from '../common/CompactLanguageSelector';
import BackHeaderButton, {
  backControlAccessibilityLabel,
  useEffectiveIconOnlyBack,
} from '../navigation/BackHeaderButton';
import GlassNavIconButton from '../navigation/GlassNavIconButton';
import { useIsCompactChrome } from '../../hooks/useCompactChrome';
import usePartnerHeaderChrome from '../../hooks/usePartnerHeaderChrome';
import { useTranslation } from '../../i18n';

export default function PartnerAppHeader({
  title,
  subtitle,
  mode = 'nested',
  showBack,
  backLabel = 'Back',
  onBack,
  iconOnlyBack = true,
  onTitlePress,
  profileIncomplete = false,
  showCalendar = true,
  showNotifications = true,
  showLogout = mode === 'dashboard',
  // Sandwich on nested screens too (repair wizard step 3 → Home via drawer).
  showMenu = true,
  calendarBadgeCount: calendarBadgeProp,
  unreadCount: unreadProp,
  onCalendarPress,
  onNotificationsPress,
  onLogoutPress,
  onMenuPress,
  rightAction,
  scrolled = false,
  compact = false,
  loadCalendarBadge = true,
  style,
  ...rest
}) {
  const { t } = useTranslation();
  const isDashboard = mode === 'dashboard';
  const isCompactChrome = useIsCompactChrome();
  const effectiveIconOnlyBack = useEffectiveIconOnlyBack(iconOnlyBack);
  // Compact (phones / native): no chrome title — long BG strings truncate against
  // language + calendar + bell. Screen body already carries the section heading.
  const chromeTitle = isDashboard || isCompactChrome ? undefined : title;
  const chromeSubtitle = isDashboard || isCompactChrome ? undefined : subtitle;
  const chrome = usePartnerHeaderChrome({
    loadCalendarBadge: showCalendar && loadCalendarBadge && calendarBadgeProp == null,
    refreshCalendarBadge: isDashboard,
  });

  const unreadCount = unreadProp != null ? unreadProp : chrome.unreadCount;
  const calendarBadgeCount =
    calendarBadgeProp != null ? calendarBadgeProp : chrome.calendarBadgeCount;
  const handleCalendar = onCalendarPress || chrome.openCalendar;
  const handleNotifications = onNotificationsPress || chrome.openNotifications;
  const handleMenu = onMenuPress || chrome.openMenu;
  const nestedShowBack = showBack != null ? showBack : Boolean(onBack);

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
            onPress={handleCalendar}
            accessibilityLabel={t('partnerChrome.calendar', null, 'Calendar')}
            title={t('partnerChrome.calendar', null, 'Calendar')}
          />
          {calendarBadgeCount > 0 ? (
            <Badge style={styles.badge}>{calendarBadgeCount}</Badge>
          ) : null}
        </View>
      ) : null}
      {showNotifications ? (
        <View style={styles.iconWrap}>
          <GlassNavIconButton
            icon="bell-outline"
            onPress={handleNotifications}
            accessibilityLabel={t('partnerChrome.notifications', null, 'Notifications')}
            title={t('partnerChrome.notifications', null, 'Notifications')}
          />
          {unreadCount > 0 ? <Badge style={styles.badge}>{unreadCount}</Badge> : null}
        </View>
      ) : null}
      {onTitlePress ? (
        <View style={styles.iconWrap}>
          <GlassNavIconButton
            icon="storefront-outline"
            onPress={onTitlePress}
            accessibilityLabel={t('partnerChrome.centerDetails', null, 'Center details')}
            title={t('partnerChrome.centerDetails', null, 'Center details')}
          />
          {profileIncomplete ? (
            <Badge style={styles.profileBadge} size={10} />
          ) : null}
        </View>
      ) : null}
      {showLogout && onLogoutPress ? (
        <GlassNavIconButton
          icon="logout"
          onPress={onLogoutPress}
          accessibilityLabel={t('partnerChrome.logOut', null, 'Log out')}
          title={t('partnerChrome.logOut', null, 'Log out')}
        />
      ) : null}
      {rightAction}
    </>
  );

  if (isDashboard) {
    return (
      <AppNavigationBar
        showBack={false}
        title={chromeTitle}
        subtitle={chromeSubtitle}
        scrolled={scrolled}
        compact={compact || isCompactChrome}
        showLanguageSelector={false}
        style={style}
        leftAction={
          <View style={styles.leftRow}>
            {showMenu ? (
              <GlassNavIconButton
                icon="menu"
                onPress={handleMenu}
                accessibilityLabel="Open menu"
              />
            ) : null}
            {languageSelector}
          </View>
        }
        rightAction={<View style={styles.rightRow}>{iconActions}</View>}
        {...rest}
      />
    );
  }

  return (
    <AppNavigationBar
      title={isCompactChrome ? undefined : title}
      subtitle={isCompactChrome ? undefined : subtitle}
      showBack={false}
      backLabel={backLabel}
      onBack={onBack}
      iconOnlyBack
      scrolled={scrolled}
      compact={compact || isCompactChrome}
      showLanguageSelector={false}
      leftAction={
        <View style={styles.leftRow}>
          {nestedShowBack && onBack ? (
            <BackHeaderButton
              onPress={onBack}
              label={backLabel}
              variant="glass"
              iconOnly={effectiveIconOnlyBack}
              accessibilityLabel={backControlAccessibilityLabel(backLabel)}
            />
          ) : null}
          {showMenu ? (
            <GlassNavIconButton
              icon="menu"
              onPress={handleMenu}
              accessibilityLabel="Open menu"
            />
          ) : null}
        </View>
      }
      rightAction={
        <View style={styles.rightRow}>
          {languageSelector}
          {iconActions}
        </View>
      }
      style={style}
      {...rest}
    />
  );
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
  profileBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: '#f59e0b',
    minWidth: 10,
    height: 10,
  },
});
