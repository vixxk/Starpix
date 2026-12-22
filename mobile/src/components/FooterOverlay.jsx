import React, { useEffect, useState } from 'react';
import { View, Image, StyleSheet, ActivityIndicator } from 'react-native';
import AppVideo, { ResizeMode } from './AppVideo';
import Skeleton from './Skeleton';

/**
 * Shared footer/frame overlay renderer with instant skeleton loading UI
 * whenever the selected footer changes or loads (image or video).
 */
export default function FooterOverlay({
  uri,
  isVideo = false,
  width,
  height,
  left = 0,
  top = 0,
  zIndex = 10,
  elevation = 12,
  resizeMode = 'stretch',
  videoResizeMode = ResizeMode.STRETCH,
  shouldPlay = true,
  isLooping = true,
  isMuted = true,
  showSkeleton = true,
  onLoadComplete,
  style,
}) {
  const [loadedUri, setLoadedUri] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const retryTimerRef = React.useRef(null);
  const isLoaded = !uri || loadedUri === uri;

  useEffect(() => {
    setRetryCount(0);
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (!uri) return undefined;
    // Also warm the image cache immediately so first-mounted footers display reliably
    if (!isVideo) {
      Image.prefetch(uri).catch(() => {});
    }
    const timer = setTimeout(() => {
      setLoadedUri(uri);
      if (onLoadComplete) onLoadComplete();
    }, 6500);
    return () => {
      clearTimeout(timer);
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, isVideo]);

  if (!uri) return null;

  const markLoaded = () => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setLoadedUri((prev) => (prev === uri ? prev : uri));
    if (onLoadComplete) onLoadComplete();
  };

  const handleLoadError = () => {
    if (!isVideo && retryCount < 3) {
      const delay = retryCount === 0 ? 350 : retryCount === 1 ? 900 : 2000;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        setRetryCount((c) => c + 1);
      }, delay);
      return;
    }
    markLoaded();
  };

  const w = Math.max(0, Math.round(width || 0));
  const h = Math.max(0, Math.round(height || 0));
  if (w < 4 || h < 4) return null;
  const avatarPlaceholderSize = Math.max(24, Math.min(54, Math.round(Math.min(w * 0.16, h * 0.56))));
  const barHeight = Math.max(8, Math.min(14, Math.round(h * 0.12)));

  return (
    <View
      style={[
        {
          position: 'absolute',
          left,
          top,
          width: w,
          height: h,
          overflow: 'hidden',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex,
          elevation,
        },
        style,
      ]}
      pointerEvents="none"
    >
      {isVideo ? (
        <AppVideo
          key={`footer_vid_${uri}`}
          source={{ uri }}
          style={{ width: w, height: h }}
          resizeMode={videoResizeMode}
          shouldPlay={shouldPlay}
          isLooping={isLooping}
          isMuted={isMuted}
          showLoadingSpinner={false}
          onReadyForDisplay={markLoaded}
          onLoad={markLoaded}
          onError={markLoaded}
        />
      ) : (
        <Image
          key={`footer_img_${uri}_r${retryCount}`}
          source={{ uri, cache: 'force-cache' }}
          style={{ width: w, height: h }}
          resizeMode={resizeMode}
          fadeDuration={120}
          onLoad={markLoaded}
          onError={handleLoadError}
        />
      )}

      {showSkeleton && !isLoaded ? (
        <View style={styles.skeletonWrap} pointerEvents="none">
          <Skeleton
            width={w}
            height={h}
            borderRadius={Math.min(10, Math.round(h * 0.08))}
            style={styles.skeletonBase}
          >
            <View style={styles.skeletonContent}>
              <View
                style={[
                  styles.skeletonTextBar,
                  { height: barHeight, borderRadius: Math.round(barHeight / 2) },
                ]}
              />
              <View
                style={[
                  styles.skeletonAvatar,
                  {
                    width: avatarPlaceholderSize,
                    height: avatarPlaceholderSize,
                    borderRadius: Math.round(avatarPlaceholderSize / 2),
                  },
                ]}
              />
            </View>
          </Skeleton>
          <View style={styles.spinnerCenter}>
            <View style={styles.spinnerPill}>
              <ActivityIndicator size="small" color="#9F1239" />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  skeletonWrap: {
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
  skeletonBase: {
    backgroundColor: 'rgba(241, 245, 249, 0.9)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(203, 213, 225, 0.8)',
  },
  skeletonContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: '6%',
    paddingBottom: '8%',
    gap: 12,
  },
  skeletonTextBar: {
    width: '48%',
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
  },
  skeletonAvatar: {
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.7)',
  },
  spinnerCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  spinnerPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
  },
});

