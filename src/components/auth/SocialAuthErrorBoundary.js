import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { safeError } from '../../utils/logger';

/**
 * Isolates Google/Apple bridge failures so Login/Register email forms still render.
 * (A throw inside SocialAuthButtons previously took down the whole auth screen.)
 */
export default class SocialAuthErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    safeError('SocialAuthButtons render error', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.text}>
            {this.props.fallbackText || 'Social sign-in unavailable — use email or phone.'}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  text: {
    color: 'rgba(226,232,240,0.7)',
    fontSize: 13,
    textAlign: 'center',
  },
});
