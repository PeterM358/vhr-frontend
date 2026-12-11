import React, { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Dialog, Portal, Text, TextInput } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';

import { deleteAccount } from '../../api/erp';
import { invalidateLocalSession } from '../../api/auth';
import { AuthContext } from '../../context/AuthManager';
import { STORAGE_KEYS } from '../../constants/storageKeys';
import { COLORS } from '../../constants/colors';
import { useTranslation } from '../../i18n';
import { resetToPublicHome } from '../../navigation/authNavigation';
import { openPolicyPath } from '../../policies/policyPaths';
import { POLICY_SLUGS } from '../../policies/policySlugs';
import { safeError } from '../../utils/logger';

/**
 * Apple 5.1.1(v): account deletion must be available in-app when registration exists.
 * Backend requires confirm=DELETE|ИЗТРИЙ; password required only when the user has one.
 */
export default function DeleteAccountSection({ variant = 'card' }) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { setAuthToken, setIsAuthenticated, setUserEmailOrPhone } = useContext(AuthContext);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setDialogOpen(false);
    setPassword('');
    setConfirmText('');
    setError('');
  };

  const handleDelete = async () => {
    const confirmNorm = String(confirmText || '').trim().toUpperCase();
    if (confirmNorm !== 'DELETE' && confirmNorm !== 'ИЗТРИЙ') {
      setError(t('profile.deleteAccountReauthRequired'));
      return;
    }

    setBusy(true);
    setError('');
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (!token) throw new Error(t('profile.deleteAccountError'));
      await deleteAccount(token, {
        password: password || undefined,
        confirm: confirmNorm === 'ИЗТРИЙ' ? 'ИЗТРИЙ' : 'DELETE',
      });
      await invalidateLocalSession('account_deleted');
      setAuthToken(null);
      setIsAuthenticated(false);
      setUserEmailOrPhone('');
      setDialogOpen(false);
      resetToPublicHome(navigation);
    } catch (err) {
      safeError('Account delete failed', err);
      setError(err?.message || t('profile.deleteAccountError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={variant === 'card' ? styles.cardBlock : styles.inlineBlock}>
      {variant === 'card' ? (
        <>
          <Text style={styles.sectionTitle}>{t('profile.accountSection')}</Text>
          <Text style={styles.helper}>{t('profile.deleteAccountHelper')}</Text>
          <Button
            mode="text"
            compact
            onPress={() => openPolicyPath(POLICY_SLUGS.accountDeletion, navigation)}
            style={styles.policyLink}
          >
            {t('profile.deleteAccountLearnMore')}
          </Button>
        </>
      ) : null}

      <Button
        mode={variant === 'card' ? 'outlined' : 'text'}
        textColor="#b91c1c"
        onPress={() => setDialogOpen(true)}
        icon="account-remove-outline"
        style={styles.deleteBtn}
      >
        {t('profile.deleteAccount')}
      </Button>

      <Portal>
        <Dialog visible={dialogOpen} onDismiss={close}>
          <Dialog.Title>{t('profile.deleteAccountConfirmTitle')}</Dialog.Title>
          <Dialog.Content>
            <Text style={styles.dialogBody}>{t('profile.deleteAccountConfirmBody')}</Text>
            <TextInput
              label={t('profile.deleteAccountPassword')}
              mode="outlined"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              autoCapitalize="none"
            />
            <TextInput
              label={t('profile.deleteAccountTypeDelete')}
              mode="outlined"
              value={confirmText}
              onChangeText={setConfirmText}
              style={styles.input}
              autoCapitalize="characters"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={close} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              onPress={handleDelete}
              loading={busy}
              disabled={busy}
              textColor="#b91c1c"
            >
              {t('profile.deleteAccountConfirmAction')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  cardBlock: {
    marginTop: 4,
  },
  inlineBlock: {
    marginTop: 4,
  },
  sectionTitle: {
    color: COLORS.TEXT_DARK,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 8,
  },
  helper: {
    color: COLORS.TEXT_MUTED,
    marginBottom: 4,
    lineHeight: 18,
  },
  policyLink: {
    alignSelf: 'flex-start',
    marginBottom: 8,
    marginLeft: -8,
  },
  deleteBtn: {
    alignSelf: 'stretch',
    borderColor: 'rgba(185,28,28,0.45)',
  },
  dialogBody: {
    marginBottom: 12,
    lineHeight: 20,
  },
  input: {
    marginBottom: 10,
  },
  error: {
    color: '#b91c1c',
    marginTop: 4,
  },
});
