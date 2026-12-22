import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as FileSystem from 'expo-file-system/legacy';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import Toast from '../src/components/Toast';
import ConfirmModal from '../src/components/ConfirmModal';
import InsufficientCreditsModal from '../src/components/InsufficientCreditsModal';
import PressableScale from '../src/components/PressableScale';
import BackButton from '../src/components/BackButton';
import { BRAND } from '../src/constants/brand';
import { COLORS } from '../src/constants/colors';
import { fontScale, hp } from '../src/utils/responsive';
import { hapticTap, hapticSuccess, hapticError } from '../src/utils/haptics';
import API from '../src/utils/api';
import { resolveMediaUrl } from '../src/utils/media';
import { uploadUserMedia } from '../src/utils/upload';
import { downloadMediaToDevice, shareLocalFile } from '../src/utils/templateDownload';
import { getLocalizedName } from '../src/utils/localized';
import { useAuthStore } from '../src/store/useAuthStore';
import { useCreationStore } from '../src/store/useCreationStore';

import {
  HeroTemplateCard,
  styles,
} from '../src/modules/aiVideo';

export default function AITrendsScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const addDownloadedCreation = useCreationStore((state) => state.addDownloadedCreation);
  const activeAiGenerations = useCreationStore((state) => state.activeAiGenerations);

  const flatListRef = useRef(null);
  const viewedTemplateIds = useRef(new Set());
  const pollTimersRef = useRef(new Map());
  const mountedRef = useRef(true);

  const [templates, setTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'video' | 'image'
  const [visibleTemplateId, setVisibleTemplateId] = useState(null);

  // Per-template independent state so every card works identically to the main card
  const [facesByTemplate, setFacesByTemplate] = useState({});
  const [activeJobsByTemplate, setActiveJobsByTemplate] = useState({});
  const [resultsByTemplate, setResultsByTemplate] = useState({});

  const [confirmModalTemplate, setConfirmModalTemplate] = useState(null);
  const [startedModalVisible, setStartedModalVisible] = useState(false);
  const [noticeModal, setNoticeModal] = useState({ visible: false, title: '', message: '' });
  const [insufficientCreditsVisible, setInsufficientCreditsVisible] = useState(false);
  const [insufficientCreditsData, setInsufficientCreditsData] = useState({ needed: 25, available: 0 });
  const [toastMessage, setToastMessage] = useState(null);
  const [toastKey, setToastKey] = useState(0);
  const [downloadingId, setDownloadingId] = useState(null);
  const [sharingId, setSharingId] = useState(null);
  const [isScreenFocused, setIsScreenFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    setToastKey((k) => k + 1);
  }, []);

  const stopJobPolling = useCallback((jobId) => {
    if (!jobId) return;
    const timer = pollTimersRef.current.get(jobId);
    if (timer) {
      clearTimeout(timer);
      pollTimersRef.current.delete(jobId);
    }
  }, []);

  const stopAllPolling = useCallback(() => {
    pollTimersRef.current.forEach((timer) => clearTimeout(timer));
    pollTimersRef.current.clear();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopAllPolling();
    };
  }, [stopAllPolling]);

  const pollJobStatus = useCallback(
    (jobId, templateSnapshot) => {
      const tmplId = templateSnapshot?._id || templateSnapshot?.id || null;
      stopJobPolling(jobId);

      const tick = async () => {
        if (!mountedRef.current) return;
        try {
          const res = await API.get(`/ai-video/jobs/${jobId}`, { timeout: 20000 });
          const data = res.data?.data;
          if (!data || !mountedRef.current) return;

          if (data.remainingCredits !== undefined) {
            useAuthStore.getState().setUserCredits(data.remainingCredits);
          }

          const targetId = tmplId || data.templateId;
          if (targetId) {
            setActiveJobsByTemplate((prev) => ({
              ...prev,
              [targetId]: {
                jobId,
                stage: data.stage || t('generating_ai_magic'),
                progress: Number(data.progress) || 15,
              },
            }));
          }

          useCreationStore.getState().updateActiveAiGeneration(jobId, {
            stage: data.stage,
            progress: data.progress,
          });

          if (data.status === 'completed' && data.resultUrl) {
            stopJobPolling(jobId);
            if (targetId) {
              setActiveJobsByTemplate((prev) => {
                const next = { ...prev };
                delete next[targetId];
                return next;
              });
              setResultsByTemplate((prev) => ({
                ...prev,
                [targetId]: {
                  resultUrl: data.resultUrl,
                  mediaType: data.mediaType || templateSnapshot?.mediaType || 'image',
                  templateId: data.templateId || targetId,
                },
              }));
            }
            addDownloadedCreation({
              id: data.creationId || `ai_${jobId}`,
              creationId: data.creationId || undefined,
              name: data.templateTitle || templateSnapshot?.title || 'AI Trend Creation',
              localUri: data.resultUrl,
              image: data.resultUrl,
              mediaUrl: data.resultUrl,
              mediaType: data.mediaType || templateSnapshot?.mediaType || 'image',
              isAi: true,
              aiTemplateId: data.templateId || targetId || null,
              createdAt: data.completedAt || new Date().toISOString(),
              downloadedAt: data.completedAt || new Date().toISOString(),
              activeTemplate: templateSnapshot || null,
            });
            useCreationStore.getState().clearActiveAiGeneration(jobId);
            // Quietly pre-cache completed AI output so tapping Share/Download is instant
            const outExt = (data.mediaType || templateSnapshot?.mediaType) === 'video' ? 'mp4' : 'jpg';
            downloadMediaToDevice(data.resultUrl, outExt, 'ai').catch(() => {});
            hapticSuccess();
            showToast(t('video_ready_title') || 'Your AI creation is ready!');
            return;
          }

          if (data.status === 'failed' || data.status === 'cancelled') {
            stopJobPolling(jobId);
            if (targetId) {
              setActiveJobsByTemplate((prev) => {
                const next = { ...prev };
                delete next[targetId];
                return next;
              });
            }
            useCreationStore.getState().clearActiveAiGeneration(jobId);
            if (data.status === 'failed') {
              hapticError();
              setNoticeModal({
                visible: true,
                title: t('ai_generation_failed_title', { defaultValue: 'Generation Failed' }),
                message:
                  data.errorMessage ||
                  t('ai_generation_failed_msg', { defaultValue: 'Could not generate right now. Your credits have been refunded.' }),
              });
            }
            return;
          }
        } catch (pollErr) {
          console.warn('[AI Trends] Poll notice:', pollErr?.message);
        }

        if (mountedRef.current) {
          const timer = setTimeout(tick, 3000);
          pollTimersRef.current.set(jobId, timer);
        }
      };

      const startTimer = setTimeout(tick, 2200);
      pollTimersRef.current.set(jobId, startTimer);
    },
    [addDownloadedCreation, showToast, stopJobPolling, t]
  );

  // Resume all in-flight AI generation jobs on mount
  useEffect(() => {
    (activeAiGenerations || []).forEach((g) => {
      if (!g?.jobId) return;
      const tid = g.templateId || g.activeTemplate?._id || g.template?._id;
      if (tid) {
        setActiveJobsByTemplate((prev) => ({
          ...prev,
          [tid]: {
            jobId: g.jobId,
            stage: g.stage || t('generating_ai_magic'),
            progress: g.progress || 20,
          },
        }));
      }
      pollJobStatus(g.jobId, g.activeTemplate || g.template || (tid ? { _id: tid, title: g.title, mediaType: g.mediaType } : null));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    setFetchError(null);
    try {
      const res = await API.get('/ai-video/templates');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setTemplates(res.data.data);
        setVisibleTemplateId((prev) => {
          if (prev && res.data.data.some((x) => x._id === prev)) return prev;
          return res.data.data[0]?._id || null;
        });
      } else {
        setFetchError(t('failed_load_templates', { defaultValue: 'Unable to load AI templates.' }));
      }
    } catch (err) {
      setFetchError(
        err?.response?.data?.message ||
          t('failed_load_templates', { defaultValue: 'Unable to reach server. Please check your connection and retry.' })
      );
    } finally {
      setLoadingTemplates(false);
    }
  }, [t]);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const handleRefresh = async () => {
    setRefreshing(true);
    hapticTap();
    await fetchTemplates();
    setRefreshing(false);
  };

  const filteredTemplates = useMemo(() => {
    if (mediaFilter === 'all') return templates;
    return templates.filter((item) => (item.mediaType || 'video') === mediaFilter);
  }, [templates, mediaFilter]);

  useEffect(() => {
    if (filteredTemplates.length > 0 && !filteredTemplates.some((item) => item._id === visibleTemplateId)) {
      setVisibleTemplateId(filteredTemplates[0]._id);
    }
  }, [filteredTemplates, visibleTemplateId]);

  useEffect(() => {
    if (!visibleTemplateId || viewedTemplateIds.current.has(visibleTemplateId)) return;
    const item = templates.find((x) => x._id === visibleTemplateId);
    if (!item || item.isFallbackOnly) return;
    viewedTemplateIds.current.add(visibleTemplateId);
    API.post(`/ai-video/templates/${visibleTemplateId}/view`).catch(() => {});
  }, [visibleTemplateId, templates]);

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems && viewableItems.length > 0) {
      const topItem = viewableItems[0]?.item;
      if (topItem?._id) {
        setVisibleTemplateId(topItem._id);
      }
    }
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55 }).current;

  const getTemplateCost = (tmpl) =>
    tmpl && tmpl.creditsRequired !== undefined && tmpl.creditsRequired !== null
      ? Math.max(0, Number(tmpl.creditsRequired))
      : tmpl?.mediaType === 'video'
      ? 35
      : 25;

  const getLocalizedTitle = (tmpl) =>
    getLocalizedName(
      { name: tmpl?.title, nameTranslations: tmpl?.titleTranslations || tmpl?.nameTranslations },
      i18n.language
    ) || tmpl?.title || '';

  const handlePickFaceImage = async (tmplId, slotIndex = 0) => {
    try {
      hapticTap();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setNoticeModal({
          visible: true,
          title: t('photo_access_required'),
          message: t('gallery_permission_required'),
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        const pickedUri = result.assets[0].uri;
        setFacesByTemplate((prev) => {
          const next = [...(prev[tmplId] || [])];
          next[slotIndex] = pickedUri;
          return { ...prev, [tmplId]: next };
        });
        setResultsByTemplate((prev) => {
          if (!prev[tmplId]) return prev;
          const next = { ...prev };
          delete next[tmplId];
          return next;
        });
        hapticSuccess();
        showToast(t('ai_photo_added_ready', { defaultValue: 'Photo added!' }));
      }
    } catch (err) {
      console.log('Error picking face image:', err?.message);
    }
  };

  const handleUseProfilePhoto = async (tmplId) => {
    const raw = typeof user?.profilePhoto === 'string' ? user.profilePhoto.trim() : '';
    if (!raw) return;
    hapticTap();

    if (raw.startsWith('file://') || raw.startsWith('content://')) {
      try {
        const info = await FileSystem.getInfoAsync(raw);
        if (!info.exists || (info.size !== undefined && info.size <= 0)) {
          showToast(t('ai_upload_failed_msg', { defaultValue: 'Profile photo not found on device. Please pick a photo.' }));
          return;
        }
      } catch (_) {
        showToast(t('ai_upload_failed_msg', { defaultValue: 'Profile photo not found on device. Please pick a photo.' }));
        return;
      }
    }

    const displayUri = resolveMediaUrl(raw);
    setFacesByTemplate((prev) => {
      const next = [...(prev[tmplId] || [])];
      next[0] = displayUri;
      return { ...prev, [tmplId]: next };
    });
    setResultsByTemplate((prev) => {
      if (!prev[tmplId]) return prev;
      const next = { ...prev };
      delete next[tmplId];
      return next;
    });
    showToast(t('ai_photo_added_ready', { defaultValue: 'Profile photo selected!' }));
  };

  const handleRemoveFace = (tmplId, slotIndex) => {
    hapticTap();
    setFacesByTemplate((prev) => {
      const next = [...(prev[tmplId] || [])];
      next[slotIndex] = null;
      return { ...prev, [tmplId]: next };
    });
    setResultsByTemplate((prev) => {
      if (!prev[tmplId]) return prev;
      const next = { ...prev };
      delete next[tmplId];
      return next;
    });
  };

  const handleConfirmGeneration = async (templateSnapshot) => {
    setConfirmModalTemplate(null);
    if (!templateSnapshot) return;

    const tmplId = templateSnapshot._id;
    const reqCount = templateSnapshot.requiredPhotos || 1;
    const faces = facesByTemplate[tmplId] || [];
    const cost = getTemplateCost(templateSnapshot);

    try {
      setActiveJobsByTemplate((prev) => ({
        ...prev,
        [tmplId]: {
          jobId: null,
          stage: t('ai_uploading_photos', { defaultValue: 'Uploading your photo...' }),
          progress: 8,
        },
      }));

      const finalFaceUrls = [];
      for (let i = 0; i < reqCount; i++) {
        const localFace = faces[i];
        if (!localFace) {
          throw new Error(t('ai_add_all_photos_msg', { count: reqCount, defaultValue: 'Please upload all required face photos.' }));
        }
        let candidateFace = localFace;
        if (candidateFace.includes('/api/uploads/proxy-image')) {
          try {
            const match = candidateFace.match(/[?&]url=([^&]+)/);
            if (match && match[1]) {
              candidateFace = decodeURIComponent(match[1]);
            }
          } catch (_) {}
        }
        if (candidateFace.startsWith('http://') || candidateFace.startsWith('https://')) {
          finalFaceUrls.push(candidateFace);
        } else {
          const uploadedUrl = await uploadUserMedia(candidateFace, 'ai-faces');
          if (!uploadedUrl || !/^https?:\/\//i.test(uploadedUrl)) {
            throw new Error(t('ai_upload_failed_msg', { defaultValue: 'Could not upload your photo. Please try again.' }));
          }
          finalFaceUrls.push(uploadedUrl);
        }
      }

      setActiveJobsByTemplate((prev) => ({
        ...prev,
        [tmplId]: {
          jobId: null,
          stage: t('ai_starting_job', { defaultValue: 'Starting AI generation...' }),
          progress: 15,
        },
      }));

      const res = await API.post(
        '/ai-video/generate',
        {
          templateId: tmplId,
          targetVideoUrl: templateSnapshot.videoUrl,
          targetImageUrl: templateSnapshot.thumbnailUrl || templateSnapshot.videoUrl,
          userImageUrl: finalFaceUrls[0],
          userImageUrls: finalFaceUrls,
          mediaType: templateSnapshot.mediaType || 'video',
        },
        { timeout: 45000 }
      );

      const jobData = res.data?.data;
      if (!res.data?.success || !jobData?.jobId) {
        throw new Error(res.data?.message || 'Could not start AI generation.');
      }

      if (jobData.remainingCredits !== undefined) {
        useAuthStore.getState().setUserCredits(jobData.remainingCredits);
      }

      setActiveJobsByTemplate((prev) => ({
        ...prev,
        [tmplId]: {
          jobId: jobData.jobId,
          stage: jobData.stage || t('generating_ai_magic'),
          progress: jobData.progress || 15,
        },
      }));

      useCreationStore.getState().setActiveAiGeneration({
        id: `ai_job_${jobData.jobId}`,
        jobId: jobData.jobId,
        templateId: tmplId,
        title: templateSnapshot.title || 'AI Trend Creation',
        nameTranslations: templateSnapshot.titleTranslations,
        thumbnailUrl: templateSnapshot.thumbnailUrl || templateSnapshot.videoUrl,
        mediaType: templateSnapshot.mediaType || 'video',
        stage: jobData.stage,
        progress: jobData.progress,
        isAi: true,
        isGenerating: true,
        startedAt: new Date().toISOString(),
        activeTemplate: templateSnapshot,
        template: templateSnapshot,
      });

      setStartedModalVisible(true);
      pollJobStatus(jobData.jobId, templateSnapshot);
    } catch (err) {
      setActiveJobsByTemplate((prev) => {
        const next = { ...prev };
        delete next[tmplId];
        return next;
      });
      hapticError();
      if (err.response?.data?.code === 'INSUFFICIENT_CREDITS') {
        setInsufficientCreditsData({
          needed: err.response.data.creditsRequired ?? cost,
          available: err.response.data.availableCredits ?? (user?.credits || 0),
        });
        setInsufficientCreditsVisible(true);
        return;
      }
      setNoticeModal({
        visible: true,
        title: t('ai_generation_failed_title', { defaultValue: 'Generation Notice' }),
        message: err.response?.data?.message || err.message || 'AI generation failed. Please try again.',
      });
    }
  };

  const handleTriggerCreate = (tmpl) => {
    if (!tmpl) return;
    hapticTap();

    if (!token || !user) {
      router.push('/login');
      return;
    }

    if (tmpl.isFallbackOnly) {
      setNoticeModal({
        visible: true,
        title: t('ai_trends'),
        message: t('failed_load_templates', { defaultValue: 'Please refresh to load live AI templates.' }),
      });
      return;
    }

    const reqCount = tmpl.requiredPhotos || 1;
    const faces = facesByTemplate[tmpl._id] || [];
    const uploadedCount = Array.from({ length: reqCount }).filter((_, i) => Boolean(faces[i])).length;
    if (uploadedCount < reqCount) {
      showToast(
        t('ai_add_all_photos_msg', {
          count: reqCount,
          defaultValue: `Please add ${reqCount} face photo(s) first.`,
        })
      );
      return;
    }

    const needed = getTemplateCost(tmpl);
    const userCredits = user?.credits !== undefined ? Number(user.credits) : 0;
    if (needed > 0 && userCredits < needed) {
      setInsufficientCreditsData({ needed, available: userCredits });
      setInsufficientCreditsVisible(true);
      return;
    }

    if (needed === 0) {
      handleConfirmGeneration(tmpl);
      return;
    }

    setConfirmModalTemplate(tmpl);
  };

  const handleCancelGeneration = async (tmplId) => {
    const activeJob = activeJobsByTemplate[tmplId];
    if (!activeJob?.jobId) return;
    hapticTap();
    const jobIdToCancel = activeJob.jobId;
    stopJobPolling(jobIdToCancel);
    try {
      const res = await API.post(`/ai-video/jobs/${jobIdToCancel}/cancel`);
      const remaining = res.data?.data?.remainingCredits;
      if (remaining !== undefined) {
        useAuthStore.getState().setUserCredits(remaining);
      }
      showToast(t('ai_job_cancelled', { defaultValue: 'Cancelled & credits refunded.' }));
    } catch (_) {}
    useCreationStore.getState().clearActiveAiGeneration(jobIdToCancel);
    setActiveJobsByTemplate((prev) => {
      const next = { ...prev };
      delete next[tmplId];
      return next;
    });
  };

  const handleRecreate = (tmplId) => {
    hapticTap();
    setResultsByTemplate((prev) => {
      if (!prev[tmplId]) return prev;
      const next = { ...prev };
      delete next[tmplId];
      return next;
    });
  };

  const handleDownloadResult = async (tmplId) => {
    const result = resultsByTemplate[tmplId];
    if (!result?.resultUrl) return;
    try {
      setDownloadingId(tmplId);
      hapticTap();
      const ext = result.mediaType === 'video' ? 'mp4' : 'jpg';
      const localUri = await downloadMediaToDevice(result.resultUrl, ext, 'ai');
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status === 'granted') {
        await MediaLibrary.createAssetAsync(localUri);
        hapticSuccess();
        showToast(t('download_saved_msg') || 'Saved to gallery!');
      } else {
        showToast(t('gallery_permission_required') || 'Permission needed to save to gallery');
      }
    } catch (e) {
      setNoticeModal({
        visible: true,
        title: t('download'),
        message: t('download_failed_msg', { defaultValue: 'Failed to save media to gallery. Please retry.' }),
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleShareResult = async (tmplId) => {
    const result = resultsByTemplate[tmplId];
    if (!result?.resultUrl) return;
    try {
      setSharingId(tmplId);
      hapticTap();
      const isVideo = result.mediaType === 'video';
      const ext = isVideo ? 'mp4' : 'jpg';
      const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
      const localUri = await downloadMediaToDevice(result.resultUrl, ext, 'ai');
      await shareLocalFile(localUri, { mimeType, dialogTitle: `${BRAND.name} AI Creation` });
    } catch (e) {
      showToast(t('download_failed_msg', { defaultValue: 'Could not share right now.' }));
    } finally {
      setSharingId(null);
    }
  };

  const renderFilterHeader = () => (
    <View style={{ gap: hp(0.014) }}>
      <View style={styles.filterRow}>
        {[
          { id: 'all', label: t('all', { defaultValue: 'All' }), icon: 'apps-outline' },
          { id: 'video', label: t('media_video', { defaultValue: 'Video' }), icon: 'videocam-outline' },
          { id: 'image', label: t('media_image', { defaultValue: 'Photo' }), icon: 'image-outline' },
        ].map((chip) => {
          const active = mediaFilter === chip.id;
          return (
            <TouchableOpacity
              key={chip.id}
              onPress={() => {
                hapticTap();
                setMediaFilter(chip.id);
              }}
              style={[styles.filterChip, active && styles.filterChipActive]}
              activeOpacity={0.82}
            >
              <Ionicons
                name={chip.icon}
                size={fontScale(14)}
                color={active ? '#FFFFFF' : COLORS.maroon}
              />
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {fetchError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{fetchError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={fetchTemplates} activeOpacity={0.85}>
            <Text style={styles.retryBtnText}>{t('retry', { defaultValue: 'Retry' })}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  const renderTemplateCard = ({ item: tmpl }) => {
    const tmplId = tmpl._id;
    const isTmplVideo = (tmpl.mediaType || 'video') === 'video';
    const activeJob = activeJobsByTemplate[tmplId] || null;
    const isGenerating = Boolean(activeJob);

    return (
      <HeroTemplateCard
        loading={false}
        selectedTemplate={tmpl}
        language={i18n.language}
        isScreenFocused={isScreenFocused && visibleTemplateId === tmplId}
        requiredPhotosCount={tmpl.requiredPhotos || 1}
        userFaces={facesByTemplate[tmplId] || []}
        userProfilePhoto={user?.profilePhoto ? resolveMediaUrl(user.profilePhoto) : null}
        onPickFaceImage={(slotIdx) => handlePickFaceImage(tmplId, slotIdx)}
        onRemoveFace={(slotIdx) => handleRemoveFace(tmplId, slotIdx)}
        onUseProfilePhoto={() => handleUseProfilePhoto(tmplId)}
        onCancelGeneration={activeJob?.jobId ? () => handleCancelGeneration(tmplId) : null}
        isCurrentVideo={isTmplVideo}
        generatedResult={resultsByTemplate[tmplId] || null}
        generating={isGenerating}
        jobStage={activeJob?.stage || ''}
        jobProgress={activeJob?.progress || 0}
        downloading={downloadingId === tmplId}
        sharing={sharingId === tmplId}
        handleDownloadResult={() => handleDownloadResult(tmplId)}
        handleShareResult={() => handleShareResult(tmplId)}
        handleTriggerCreate={() => handleTriggerCreate(tmpl)}
        onRecreate={() => handleRecreate(tmplId)}
        t={t}
      />
    );
  };

  const confirmIsVideo = (confirmModalTemplate?.mediaType || 'video') === 'video';

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      {/* Clean Unified Header */}
      <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, hp(0.015)) }]}>
        <View style={styles.headerLeft}>
          <BackButton />
          <View style={styles.titleWrap}>
            <View style={styles.titleRow}>
              <Ionicons name="flash" size={fontScale(17)} color={COLORS.primary} />
              <Text style={styles.titleText} numberOfLines={1}>
                {t('ai_trends')}
              </Text>
            </View>
            <Text style={styles.subtitleText} numberOfLines={1}>
              {t('ai_trends_subtitle')}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/buy-credits');
            }}
            scaleTo={0.94}
            style={styles.creditsPill}
            contentStyle={styles.creditsPillContent}
          >
            <Ionicons name="diamond" size={fontScale(13)} color="#D97706" />
            <Text style={styles.creditsValue}>{user?.credits !== undefined ? user.credits : 0}</Text>
            <Ionicons name="add-circle" size={fontScale(14)} color={COLORS.primary} />
          </PressableScale>

          <TouchableOpacity
            onPress={() => {
              hapticTap();
              router.push({ pathname: '/(tabs)/downloads', params: { from: 'ai-video' } });
            }}
            style={styles.historyIconBtn}
            activeOpacity={0.8}
            accessibilityLabel={t('history')}
          >
            <Ionicons name="time-outline" size={fontScale(19)} color={COLORS.ink} />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={loadingTemplates ? [] : filteredTemplates}
        extraData={`${i18n.language}_${visibleTemplateId}_${isScreenFocused}_${downloadingId}_${sharingId}`}
        keyExtractor={(item, idx) => item._id || `ai_tmpl_${idx}`}
        renderItem={renderTemplateCard}
        ListHeaderComponent={renderFilterHeader}
        ListEmptyComponent={
          loadingTemplates ? (
            <View style={{ gap: hp(0.016) }}>
              <HeroTemplateCard loading t={t} />
              <HeroTemplateCard loading t={t} />
            </View>
          ) : (
            <View style={{ paddingVertical: hp(0.06), alignItems: 'center', gap: 8 }}>
              <Ionicons name="images-outline" size={fontScale(38)} color="#CBD5E1" />
              <Text style={{ fontSize: fontScale(13), color: COLORS.inkMuted }}>
                {t('no_templates_found')}
              </Text>
            </View>
          )
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, hp(0.035)) },
        ]}
        showsVerticalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
      />

      <ConfirmModal
        visible={Boolean(confirmModalTemplate)}
        title={confirmModalTemplate ? getLocalizedTitle(confirmModalTemplate) : t('ai_trends')}
        message={t('confirm_use_credits', {
          count: getTemplateCost(confirmModalTemplate),
          type: confirmIsVideo ? t('media_video') : t('media_image'),
        })}
        confirmText={confirmIsVideo ? t('create_video') : t('create_image')}
        cancelText={t('cancel')}
        icon={confirmIsVideo ? 'videocam-outline' : 'image-outline'}
        iconColor={COLORS.primary}
        onCancel={() => setConfirmModalTemplate(null)}
        onConfirm={() => handleConfirmGeneration(confirmModalTemplate)}
      />

      <ConfirmModal
        visible={startedModalVisible}
        title={t('ai_started_popup_title', { defaultValue: 'AI Creation Started' })}
        message={t('ai_started_popup_msg', {
          defaultValue:
            'AI creation takes about 1 minute. Keep exploring the app and check later in Downloads for your generated content.',
        })}
        confirmText={t('ai_go_to_downloads', { defaultValue: 'Downloads' })}
        cancelText={t('ai_keep_exploring', { defaultValue: 'Keep Exploring' })}
        icon="flash"
        iconColor={COLORS.primary}
        onCancel={() => setStartedModalVisible(false)}
        onConfirm={() => {
          setStartedModalVisible(false);
          router.push({ pathname: '/(tabs)/downloads', params: { from: 'ai-video' } });
        }}
      />

      <ConfirmModal
        visible={noticeModal.visible}
        title={noticeModal.title}
        message={noticeModal.message}
        confirmText={t('ok', { defaultValue: 'OK' })}
        icon="information-circle-outline"
        iconColor={COLORS.primary}
        onConfirm={() => setNoticeModal({ visible: false, title: '', message: '' })}
        onCancel={() => setNoticeModal({ visible: false, title: '', message: '' })}
      />

      <InsufficientCreditsModal
        visible={insufficientCreditsVisible}
        neededCredits={insufficientCreditsData.needed}
        availableCredits={insufficientCreditsData.available}
        onClose={() => setInsufficientCreditsVisible(false)}
        onBuyCredits={() => {
          setInsufficientCreditsVisible(false);
          router.push('/buy-credits');
        }}
      />

      <Toast message={toastMessage} toastKey={toastKey} onDone={() => setToastMessage(null)} />
    </View>
  );
}
