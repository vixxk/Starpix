import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { hp } from '../utils/responsive';

export const ResizeMode = {
  COVER: 'cover',
  CONTAIN: 'contain',
  STRETCH: 'fill',
};

export default function AppVideo({
  source,
  style,
  resizeMode = 'cover',
  shouldPlay = true,
  isLooping = true,
  isMuted = false,
  useNativeControls = false,
  showLoadingSpinner = true,
  spinnerSize = 'large',
  spinnerColor = '#FFFFFF',
  onLoad,
  onReadyForDisplay,
  onError,
}) {
  const uri = typeof source === 'string' ? source : source?.uri;
  const initialUriRef = useRef(uri);
  const onLoadRef = useRef(onLoad);
  const onErrorRef = useRef(onError);
  onLoadRef.current = onLoad;
  onErrorRef.current = onError;
  const [isReady, setIsReady] = React.useState(false);
  const [hasFirstFrame, setHasFirstFrame] = React.useState(false);
  const [isBuffering, setIsBuffering] = React.useState(true);
  const [hasError, setHasError] = React.useState(false);

  const player = useVideoPlayer(uri || '', (p) => {
    p.loop = isLooping;
    p.muted = isMuted;
    try {
      p.volume = 1.0;
    } catch (e) {}
    if (shouldPlay) {
      try {
        p.play();
      } catch (e) {}
    }
  });

  // Keep player properties synchronized
  useEffect(() => {
    if (!player) return;
    try {
      player.loop = isLooping;
    } catch (e) {}
  }, [player, isLooping]);

  useEffect(() => {
    if (!player) return;
    try {
      player.muted = isMuted;
      if (!isMuted) {
        player.volume = 1.0;
      }
    } catch (e) {}
  }, [player, isMuted]);

  // Update source if changed
  useEffect(() => {
    if (!player || !uri) return;
    if (initialUriRef.current !== uri) {
      initialUriRef.current = uri;
      setIsReady(false);
      setHasFirstFrame(false);
      setIsBuffering(true);
      setHasError(false);
      try {
        player.replace(uri);
        player.loop = isLooping;
        if (shouldPlay) {
          player.play();
        }
      } catch (e) {}
    }
  }, [player, uri, shouldPlay, isLooping]);

  // Handle play / pause state and loop enforcement
  useEffect(() => {
    if (!player) return;
    try {
      player.loop = isLooping;
      if (shouldPlay && uri) {
        player.play();
      } else if (!shouldPlay) {
        player.pause();
      }
    } catch (e) {}
  }, [player, shouldPlay, uri, isLooping]);

  // Robust loop handling: if video reaches the end before container duration, replay immediately
  useEffect(() => {
    if (!player) return;
    const endSub = player.addListener('playToEnd', () => {
      if (isLooping) {
        try {
          player.loop = true;
          player.replay();
        } catch (e) {
          try {
            player.currentTime = 0;
            player.play();
          } catch (e2) {}
        }
      }
    });
    return () => {
      try {
        endSub?.remove?.();
      } catch (e) {}
    };
  }, [player, isLooping]);

  // Listen for status changes & errors
  useEffect(() => {
    if (!player) return;
    const sub = player.addListener('statusChange', (payload) => {
      if (payload.status === 'loading') {
        setIsBuffering(true);
      } else if (payload.status === 'readyToPlay') {
        setIsReady(true);
        setIsBuffering(false);
        setHasError(false);
        try {
          player.loop = isLooping;
        } catch (e) {}
        if (shouldPlay) {
          try {
            player.play();
          } catch (e) {}
        }
        if (onLoadRef.current) onLoadRef.current(payload);
      } else if (payload.status === 'idle' && isLooping && shouldPlay) {
        try {
          player.replay();
        } catch (e) {}
      } else if (payload.status === 'error') {
        setIsReady(false);
        setIsBuffering(false);
        setHasFirstFrame(false);
        setHasError(true);
        console.log('[AppVideo] error playing video:', payload.error);
        if (onErrorRef.current) onErrorRef.current(payload.error);
      }
    });
    return () => {
      try {
        sub?.remove?.();
      } catch (e) {}
    };
  }, [player, shouldPlay, isLooping]);

  const contentFit =
    resizeMode === ResizeMode.CONTAIN || resizeMode === 'contain'
      ? 'contain'
      : resizeMode === ResizeMode.STRETCH || resizeMode === 'fill'
      ? 'fill'
      : 'cover';

  if (!uri || hasError) {
    return null;
  }

  const showSpinner = showLoadingSpinner && ((!isReady && !hasFirstFrame) || isBuffering);
  const badgeSize = Math.round(spinnerSize === 'small' ? hp(0.036) : hp(0.064));

  // Use textureView on Android so VideoView integrates seamlessly into the view hierarchy
  // without punching black holes through views or overflowing rounded borders
  return (
    <View style={[styles.wrapper, style]}>
      <VideoView
        style={StyleSheet.absoluteFill}
        player={player}
        contentFit={contentFit}
        surfaceType="textureView"
        nativeControls={useNativeControls}
        onFirstFrameRender={() => {
          setHasFirstFrame(true);
          setIsBuffering(false);
          if (onReadyForDisplay) onReadyForDisplay();
        }}
      />
      {showSpinner ? (
        <View style={styles.spinnerOverlay} pointerEvents="none">
          <View
            style={[
              styles.spinnerBadge,
              {
                width: badgeSize,
                height: badgeSize,
                borderRadius: Math.round(badgeSize / 2),
              },
            ]}
          >
            <ActivityIndicator size={spinnerSize} color={spinnerColor} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    overflow: 'hidden',
  },
  spinnerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
    elevation: 5,
  },
  spinnerBadge: {
    backgroundColor: 'rgba(17, 24, 39, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
});

export const Video = AppVideo;
