import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ScreenBackground from '../ScreenBackground';
import { safeError } from '../../utils/logger';

/**
 * Recovery UI for LoginScreen. Must not use react-native Paper-style <Button mode>
 * with the core RN Button — that requires `title: string` and crashes Android
 * with "The title prop of a Button must be a string" (seen on Play 1.0.4).
 */
export default class LoginErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    const message = error?.message || String(error || '');
    return { hasError: true, errorMessage: message.slice(0, 280) };
  }

  componentDidCatch(error) {
    safeError('LoginScreen render error', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ScreenBackground>
          <View style={styles.center}>
            <Text style={styles.title}>Sign in unavailable</Text>
            <Text style={styles.body}>
              The login form could not load. You can try again or create a new account.
            </Text>
            {this.state.errorMessage ? (
              <Text style={styles.errorDetail} selectable>
                {this.state.errorMessage}
              </Text>
            ) : null}
            <Pressable
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              onPress={() => {
                this.setState({ hasError: false });
                this.props.onRetry?.();
              }}
            >
              <Text style={styles.primaryBtnText}>Try again</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              onPress={() => this.props.onGoHome?.()}
            >
              <Text style={styles.secondaryBtnText}>Back to home</Text>
            </Pressable>
          </View>
        </ScreenBackground>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 8,
  },
  errorDetail: {
    color: 'rgba(252, 165, 165, 0.95)',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  primaryBtn: {
    marginTop: 8,
    minWidth: 200,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: '#0F4C81',
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    color: '#7dd3fc',
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
});
