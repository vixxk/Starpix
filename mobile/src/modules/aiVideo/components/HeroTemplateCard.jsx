import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  Image,
  Modal,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppVideo, { ResizeMode } from '../../../components/AppVideo';
import Skeleton from '../../../components/Skeleton';
import { fontScale, wp, hp } from '../../../utils/responsive';
import { COLORS, FONTS } from '../../../constants/colors';
import { resolveMediaUrl } from '../../../utils/media';
import { downloadMediaToDevice, getCachedFileForUrl } from '../../../utils/templateDownload';
import { getLocalizedName } from '../../../utils/localized';
import { styles } from '../styles';

const formatDuration = (secs) => {
  const s = Math.max(0, Math.round(Number(secs) || 0));
  if (s <= 0) return null;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
};

export default function HeroTemplateCard({
  loading,
  selectedTemplate,
  language = 'en',
  isScreenFocused = true,
  requiredPhotosCount = 1,
  userFaces = [],
  userProfilePhoto = null,
  onPickFaceImage,
  onRemoveFace,
  onUseProfilePhoto,
  onCancelGeneration,
  isCurrentVideo,
  generatedResult,
  generating,
  jobStage,
  jobProgress,
  downloading,
  sharing,
  handleDownloadResult,
  handleShareResult,
  handleTriggerCreate,
  onRecreate,
  t,
}) {
  const insets = useSafeAreaInsets();
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [imageLoading, setImageLoading] = useState(true);
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenImageLoading, setFullscreenImageLoading] = useState(true);
  const [cachedVideoUri, setCachedVideoUri] = useState(null);

  const rawVideoCandidate =
    generatedResult?.resultUrl &&
    (generatedResult?.mediaType === 'video' ||
      /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(generatedResult.resultUrl))
      ? generatedResult.resultUrl
      : (selectedTemplate?.mediaType || 'video') === 'video' &&
        selectedTemplate?.videoUrl &&
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(selectedTemplate.videoUrl)
      ? selectedTemplate.videoUrl
      : null;

  useEffect(() => {
    setIsPlaying(true);
    setVideoFailed(false);
    setImageLoading(true);
    setFullscreenVisible(false);
    setFullscreenImageLoading(true);
  }, [selectedTemplate?._id, selectedTemplate?.videoUrl, generatedResult?.resultUrl]);

  // Check local disk cache first & warm cache silently so loops and fullscreen play with zero buffering
  useEffect(() => {
    let active = true;
    setCachedVideoUri(null);
    if (!rawVideoCandidate || !isScreenFocused) return undefined;

    getCachedFileForUrl(rawVideoCandidate, 'mp4', 'ai_prev').then((localHit) => {
      if (!active) return;
      if (localHit) {
        setCachedVideoUri(localHit);
      } else {
        downloadMediaToDevice(rawVideoCandidate, 'mp4', 'ai_prev').catch(() => {});
      }
    });

    return () => {
      active = false;
    };
  }, [rawVideoCandidate, isScreenFocused]);

  if (loading) {
    return (
      <View style={styles.heroCard}>
        <Skeleton width="65%" height={fontScale(18)} borderRadius={6} />
        <Skeleton width="100%" height={hp(0.38)} borderRadius={wp(0.036)} />
        <Skeleton width="100%" height={hp(0.11)} borderRadius={wp(0.032)} />
        <Skeleton width="100%" height={hp(0.056)} borderRadius={hp(0.028)} />
      </View>
    );
  }

  if (!selectedTemplate) return null;

  const localizedTitle =
    getLocalizedName(
      {
        name: selectedTemplate.title,
        nameTranslations: selectedTemplate.titleTranslations || selectedTemplate.nameTranslations,
      },
      language
    ) || selectedTemplate.title;

  const creditsCost =
    selectedTemplate.creditsRequired !== undefined && selectedTemplate.creditsRequired !== null
      ? Number(selectedTemplate.creditsRequired)
      : isCurrentVideo
      ? 35
      : 25;

  const uploadedCount = Array.from({ length: requiredPhotosCount }).filter((_, i) => Boolean(userFaces[i])).length;
  const hasAllUserFaces = uploadedCount === requiredPhotosCount;
  const isResultVideo = generatedResult?.mediaType
    ? generatedResult.mediaType === 'video'
    : Boolean(
        generatedResult?.resultUrl &&
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(generatedResult.resultUrl)
      );
  const isTemplateVideo =
    (selectedTemplate.mediaType || 'video') === 'video' &&
    Boolean(selectedTemplate.videoUrl && /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(selectedTemplate.videoUrl));
  const showVideoPlayer = !videoFailed && (generatedResult?.resultUrl ? isResultVideo : isTemplateVideo);

  const streamPreviewUri = resolveMediaUrl(
    generatedResult?.resultUrl ||
      (showVideoPlayer ? selectedTemplate.videoUrl : selectedTemplate.thumbnailUrl || selectedTemplate.videoUrl)
  );
  const previewUri = showVideoPlayer && cachedVideoUri ? cachedVideoUri : streamPreviewUri;
  const posterUri = resolveMediaUrl(selectedTemplate.thumbnailUrl || '');
  const durationLabel = formatDuration(selectedTemplate.durationSeconds);

  const openFullscreenPreview = async () => {
    if (generating || (!previewUri && !posterUri)) return;
    if (showVideoPlayer && rawVideoCandidate && !cachedVideoUri) {
      const localHit = await getCachedFileForUrl(rawVideoCandidate, 'mp4', 'ai_prev');
      if (localHit) setCachedVideoUri(localHit);
    }
    setFullscreenImageLoading(true);
    setFullscreenVisible(true);
  };

  return (
    <View style={styles.heroCard}>
      {/* Template Title & Cost Header */}
      <View style={styles.heroHeaderRow}>
        <View style={styles.heroTitleCol}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {localizedTitle}
          </Text>
        </View>

        <View style={[styles.creditCostPill, creditsCost <= 0 && styles.creditCostPillFree]}>
          {creditsCost <= 0 ? (
            <>
              <Ionicons name="checkmark-circle" size={fontScale(13)} color="#059669" />
              <Text style={styles.creditCostFreeText}>
                {t('free', { defaultValue: 'Free' })}
              </Text>
            </>
          ) : (
            <>
              <View style={styles.creditCostIconWrap}>
                <Ionicons name="diamond" size={fontScale(11)} color="#B45309" />
              </View>
              <Text style={styles.creditCostValue}>{creditsCost}</Text>
              <Text style={styles.creditCostUnit} numberOfLines={1}>
                {t('credits_label', { defaultValue: 'Credits' })}
              </Text>
            </>
          )}
        </View>
      </View>

      {/* Main Portrait Preview (tap media or Preview button for fullscreen) */}
      <Pressable
        style={styles.previewWrap}
        onPress={openFullscreenPreview}
        disabled={generating}
      >
        {showVideoPlayer && isScreenFocused && !fullscreenVisible ? (
          <AppVideo
            key={`ai_preview_${previewUri}`}
            source={{ uri: previewUri }}
            style={styles.previewMedia}
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay={isPlaying && !generating}
            isLooping={true}
            isMuted={isMuted}
            onError={() => {
              if (cachedVideoUri) {
                setCachedVideoUri(null);
              } else {
                setVideoFailed(true);
              }
            }}
          />
        ) : showVideoPlayer ? (
          posterUri ? (
            <Image source={{ uri: posterUri }} style={styles.previewMedia} resizeMode="contain" resizeMethod="resize" />
          ) : (
            <View style={[styles.previewMedia, { backgroundColor: '#1C1917' }]} />
          )
        ) : (
          <>
            <Image
              source={{ uri: previewUri || posterUri }}
              style={styles.previewMedia}
              resizeMode="contain"
              resizeMethod="resize"
              onLoadStart={() => setImageLoading(true)}
              onLoadEnd={() => setImageLoading(false)}
              onError={() => setImageLoading(false)}
            />
            {imageLoading && (previewUri || posterUri) ? (
              <View style={spinnerStyles.overlay} pointerEvents="none">
                <View style={spinnerStyles.badge}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
              </View>
            ) : null}
          </>
        )}

        {/* Top Status Badges — Preview badge opens fullscreen */}
        <View style={styles.previewTopBadges} pointerEvents="box-none">
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={generating}
            onPress={openFullscreenPreview}
            style={[
              styles.previewStatusBadge,
              (generatedResult?.resultUrl || hasAllUserFaces) && styles.previewStatusBadgeReady,
            ]}
            accessibilityRole="button"
          >
            {generatedResult?.resultUrl || hasAllUserFaces ? (
              <Ionicons
                name={generatedResult?.resultUrl ? 'checkmark-circle' : 'checkmark'}
                size={fontScale(12)}
                color="#FFFFFF"
              />
            ) : null}
            <Text style={styles.previewStatusBadgeText}>
              {generatedResult?.resultUrl
                ? t('ai_result_ready', { defaultValue: 'Your AI Result' })
                : hasAllUserFaces
                ? t('photo_ready', { defaultValue: 'Photo Ready' })
                : t('ai_template_preview', { defaultValue: 'Preview' })}
            </Text>
            {!generating ? (
              <Ionicons name="expand-outline" size={fontScale(11)} color="#FFFFFF" />
            ) : null}
          </TouchableOpacity>

          {showVideoPlayer && durationLabel ? (
            <View style={styles.durationBadge} pointerEvents="none">
              <Text style={styles.durationText}>{durationLabel}</Text>
            </View>
          ) : null}
        </View>

        {/* Video Playback Controls */}
        {showVideoPlayer && !generating ? (
          <View style={styles.videoControlsWrap}>
            <TouchableOpacity
              onPress={() => setIsMuted((m) => !m)}
              style={styles.circleControlBtn}
              activeOpacity={0.8}
              accessibilityLabel={isMuted ? t('sound_unmute') : t('sound_mute')}
            >
              <Ionicons name={isMuted ? 'volume-mute' : 'volume-high'} size={fontScale(17)} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setIsPlaying((p) => !p)}
              style={styles.circleControlBtn}
              activeOpacity={0.8}
            >
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={fontScale(17)} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Real Async Generation Progress Overlay — ONLY while actively generating */}
        {generating ? (
          <View style={styles.genOverlay}>
            <View style={styles.genBadge}>
              <MaterialCommunityIcons name="lightning-bolt" size={fontScale(12)} color="#FDE68A" />
              <Text style={styles.genBadgeText}>{t('ai_rendering_badge', { defaultValue: 'AI RENDERING' })}</Text>
            </View>

            <ActivityIndicator size="large" color="#F59E0B" />

            <Text style={styles.genTitle}>{jobStage || t('generating_ai_magic')}</Text>
            <Text style={styles.genSubtitle}>
              {t('ai_can_leave_hint', { defaultValue: 'You can leave anytime — your result will appear in Downloads.' })}
            </Text>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.max(8, Math.min(100, jobProgress || 12))}%` }]} />
            </View>

            {onCancelGeneration ? (
              <TouchableOpacity style={styles.cancelJobBtn} onPress={onCancelGeneration} activeOpacity={0.8}>
                <Text style={styles.cancelJobText}>{t('cancel', { defaultValue: 'Cancel' })}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </Pressable>

      {/* Step 1: Clear Face Photo Upload Slots */}
      {!generatedResult ? (
        <View style={styles.stepSection}>
          <View style={styles.stepHeaderRow}>
            <View style={styles.stepTitleWrap}>
              <View style={[styles.stepNumberBadge, hasAllUserFaces && styles.stepNumberBadgeDone]}>
                {hasAllUserFaces ? (
                  <Ionicons name="checkmark" size={fontScale(13)} color="#FFFFFF" />
                ) : (
                  <Text style={styles.stepNumberText}>1</Text>
                )}
              </View>
              <Text style={styles.stepTitleText}>
                {t('ai_step_1_title', {
                  count: requiredPhotosCount,
                  defaultValue: requiredPhotosCount > 1 ? `Add ${requiredPhotosCount} face photos` : 'Add your face photo',
                })}
              </Text>
            </View>

            {userProfilePhoto && !userFaces[0] && onUseProfilePhoto ? (
              <TouchableOpacity
                style={styles.useProfileBtn}
                onPress={onUseProfilePhoto}
                disabled={generating}
                activeOpacity={0.8}
              >
                <Ionicons name="person-circle-outline" size={fontScale(13)} color={COLORS.maroon} />
                <Text style={styles.useProfileBtnText}>
                  {t('ai_use_profile_photo', { defaultValue: 'Use mine' })}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.slotsWrap}>
            {Array.from({ length: requiredPhotosCount }).map((_, idx) => {
              const faceUri = userFaces[idx];
              const slotLabel =
                requiredPhotosCount > 1
                  ? t('ai_face_n', { n: idx + 1, defaultValue: `Face ${idx + 1}` })
                  : t('ai_your_photo', { defaultValue: 'Your Photo' });

              return (
                <TouchableOpacity
                  key={`face_slot_${idx}`}
                  style={[styles.faceSlotCard, faceUri && styles.faceSlotCardFilled]}
                  onPress={() => onPickFaceImage(idx)}
                  disabled={generating}
                  activeOpacity={0.82}
                >
                  {faceUri ? (
                    <>
                      <Image source={{ uri: faceUri }} style={styles.faceSlotImage} resizeMode="contain" resizeMethod="resize" />
                      <TouchableOpacity
                        style={styles.faceSlotRemoveBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          onRemoveFace(idx);
                        }}
                        disabled={generating}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="close" size={fontScale(13)} color="#FFFFFF" />
                      </TouchableOpacity>
                      <View style={styles.faceSlotCheckBadge}>
                        <Ionicons name="checkmark" size={fontScale(10)} color="#FFFFFF" />
                        <Text style={styles.faceSlotCheckText}>{slotLabel}</Text>
                      </View>
                    </>
                  ) : (
                    <View style={styles.faceSlotEmptyInner}>
                      <Ionicons name="camera-outline" size={fontScale(22)} color={COLORS.primary} />
                      <Text style={styles.faceSlotLabel} numberOfLines={1}>
                        {slotLabel}
                      </Text>
                      <Text style={styles.faceSlotHint} numberOfLines={1}>
                        {t('ai_tap_to_upload', { defaultValue: 'Tap to add' })}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Step 2: Generate Action OR Completed Result Actions */}
      {generatedResult ? (
        <View style={styles.resultActionsRow}>
          <TouchableOpacity
            style={[styles.resultActionBtn, styles.downloadBtn]}
            onPress={handleDownloadResult}
            disabled={downloading || sharing}
            activeOpacity={0.85}
          >
            {downloading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="download-outline" size={fontScale(16)} color="#FFFFFF" />
                <Text style={styles.resultActionBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  {t('download')}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.resultActionBtn, styles.shareBtn]}
            onPress={handleShareResult}
            disabled={downloading || sharing}
            activeOpacity={0.85}
          >
            {sharing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="share-social-outline" size={fontScale(16)} color="#FFFFFF" />
                <Text style={styles.resultActionBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  {t('share')}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.resultActionBtn, styles.createAgainBtn]}
            onPress={onRecreate || handleTriggerCreate}
            disabled={generating}
            activeOpacity={0.85}
          >
            <Ionicons name="refresh" size={fontScale(15)} color={COLORS.maroon} />
            <Text style={styles.createAgainBtnText} numberOfLines={1} adjustsFontSizeToFit>
              {t('create_again', { defaultValue: 'Recreate' })}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.stepSection}>
          <View style={styles.stepTitleWrap}>
            <View style={[styles.stepNumberBadge, !hasAllUserFaces && { backgroundColor: '#CBD5E1' }]}>
              <Text style={styles.stepNumberText}>2</Text>
            </View>
            <Text style={styles.stepTitleText}>
              {t('ai_step_2_title', { defaultValue: 'Generate & download' })}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.createButton,
              (!hasAllUserFaces || generating || selectedTemplate.isFallbackOnly) && styles.createButtonDisabled,
            ]}
            onPress={handleTriggerCreate}
            disabled={generating}
            activeOpacity={0.88}
          >
            {generating ? (
              <>
                <ActivityIndicator size="small" color="#64748B" />
                <Text style={[styles.createButtonText, styles.createButtonTextDisabled]}>
                  {t('generating_video', { defaultValue: 'Generating...' })}
                </Text>
              </>
            ) : (
              <>
                <Ionicons
                  name="flash"
                  size={fontScale(17)}
                  color={hasAllUserFaces && !selectedTemplate.isFallbackOnly ? '#FFFFFF' : '#64748B'}
                />
                <Text
                  style={[
                    styles.createButtonText,
                    (!hasAllUserFaces || selectedTemplate.isFallbackOnly) && styles.createButtonTextDisabled,
                  ]}
                  numberOfLines={1}
                >
                  {isCurrentVideo ? t('create_video') : t('create_image')}
                  {creditsCost > 0 ? ` • ${creditsCost}` : ''}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {!hasAllUserFaces ? (
            <Text style={styles.helperNote}>
              {t('ai_clear_face_tip', { defaultValue: 'Tip: Use a clear, well-lit front-facing photo for the best result.' })}
            </Text>
          ) : null}
        </View>
      )}
      <Modal
        visible={fullscreenVisible}
        transparent={false}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setFullscreenVisible(false)}
      >
        <View style={fullscreenStyles.container}>
          {fullscreenVisible && showVideoPlayer ? (
            <AppVideo
              key={`ai_fullscreen_${previewUri}`}
              source={{ uri: previewUri }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={isPlaying}
              isLooping={true}
              isMuted={isMuted}
            />
          ) : fullscreenVisible ? (
            <>
              <Image
                source={{ uri: previewUri || posterUri }}
                style={StyleSheet.absoluteFill}
                resizeMode="contain"
                onLoadStart={() => setFullscreenImageLoading(true)}
                onLoadEnd={() => setFullscreenImageLoading(false)}
                onError={() => setFullscreenImageLoading(false)}
              />
              {fullscreenImageLoading ? (
                <View style={spinnerStyles.overlay} pointerEvents="none">
                  <View style={spinnerStyles.badge}>
                    <ActivityIndicator size="large" color="#FFFFFF" />
                  </View>
                </View>
              ) : null}
            </>
          ) : null}

          {/* Top Bar */}
          <View style={[fullscreenStyles.topBar, { paddingTop: Math.max(insets.top, hp(0.016)) }]}>
            <Text style={fullscreenStyles.title} numberOfLines={1}>
              {localizedTitle}
            </Text>
            <TouchableOpacity
              onPress={() => setFullscreenVisible(false)}
              style={fullscreenStyles.closeBtn}
              activeOpacity={0.8}
              accessibilityLabel={t('close', { defaultValue: 'Close' })}
            >
              <Ionicons name="close" size={fontScale(22)} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Bottom Video Controls */}
          {showVideoPlayer ? (
            <View
              style={[
                fullscreenStyles.bottomControls,
                { paddingBottom: Math.max(insets.bottom, hp(0.02)) + hp(0.012) },
              ]}
            >
              <TouchableOpacity
                onPress={() => setIsMuted((m) => !m)}
                style={fullscreenStyles.controlBtn}
                activeOpacity={0.8}
                accessibilityLabel={isMuted ? t('sound_unmute') : t('sound_mute')}
              >
                <Ionicons name={isMuted ? 'volume-mute' : 'volume-high'} size={fontScale(20)} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setIsPlaying((p) => !p)}
                style={fullscreenStyles.controlBtn}
                activeOpacity={0.8}
              >
                <Ionicons name={isPlaying ? 'pause' : 'play'} size={fontScale(20)} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const fullscreenStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(0.045),
    paddingBottom: hp(0.012),
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    gap: wp(0.03),
  },
  title: {
    flex: 1,
    fontSize: fontScale(15),
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  closeBtn: {
    width: Math.round(hp(0.048)),
    height: Math.round(hp(0.048)),
    borderRadius: Math.round(hp(0.024)),
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomControls: {
    position: 'absolute',
    bottom: 0,
    right: wp(0.045),
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(0.03),
  },
  controlBtn: {
    width: Math.round(hp(0.056)),
    height: Math.round(hp(0.056)),
    borderRadius: Math.round(hp(0.028)),
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const spinnerStyles = StyleSheet.create({
  overlay: {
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
  badge: {
    width: Math.round(hp(0.064)),
    height: Math.round(hp(0.064)),
    borderRadius: Math.round(hp(0.032)),
    backgroundColor: 'rgba(17, 24, 39, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
});
