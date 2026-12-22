import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/colors';
import { fontScale, wp, hp } from '../utils/responsive';

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('[AppErrorBoundary]', error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.iconCircle}>
            <Ionicons name="alert-circle-outline" size={fontScale(38)} color={COLORS.primary} />
          </View>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.subtitle} numberOfLines={3}>
            {this.state.message}
          </Text>
          <TouchableOpacity style={styles.button} activeOpacity={0.85} onPress={this.handleRetry}>
            <Ionicons name="refresh" size={fontScale(16)} color="#FFFFFF" />
            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(0.08),
  },
  iconCircle: {
    width: wp(0.18),
    height: wp(0.18),
    borderRadius: wp(0.09),
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: hp(0.02),
  },
  title: {
    fontSize: fontScale(18),
    fontFamily: FONTS.bold,
    color: COLORS.ink,
    marginBottom: hp(0.008),
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontScale(13),
    fontFamily: FONTS.regular,
    color: COLORS.inkMuted,
    textAlign: 'center',
    marginBottom: hp(0.028),
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: wp(0.07),
    paddingVertical: hp(0.015),
    borderRadius: 24,
  },
  buttonText: {
    fontSize: fontScale(14),
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
});

