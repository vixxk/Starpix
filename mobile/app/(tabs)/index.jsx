import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Image,
  TouchableOpacity,
  Platform,
  Share,
  Animated,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { resolveMediaUrl } from '../../src/utils/media';
import { resolveRemoteUserPhoto, getCachedUploadedPhoto } from '../../src/utils/upload';
import {
  findCachedLocalCreation,
  downloadMediaToDevice,
  saveLocalMediaToGallery,
  requestPersonalizedRender,
  shareLocalFile,
  isVideoMediaUrl,
} from '../../src/utils/templateDownload';
import PressableScale from '../../src/components/PressableScale';
import Toast from '../../src/components/Toast';
import ReelPersonalizationOverlay from '../../src/components/ReelPersonalizationOverlay';
import FooterOverlay from '../../src/components/FooterOverlay';
import LanguageModal from '../../src/components/LanguageModal';
import AppVideo, { ResizeMode } from '../../src/components/AppVideo';
import Skeleton from '../../src/components/Skeleton';
import AllCategoriesModal from '../../src/components/AllCategoriesModal';
import DownloadShareModal from '../../src/components/DownloadShareModal';
import { COLORS, FONTS } from '../../src/constants/colors';
import { fontScale, wp, hp } from '../../src/utils/responsive';
import { hapticTap, hapticImpact } from '../../src/utils/haptics';
import API from '../../src/utils/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useCreationStore } from '../../src/store/useCreationStore';
import { checkHasActiveSubscription } from '../../src/utils/subscription';
import { BRAND, STORAGE_KEYS } from '../../src/constants/brand';
import { FRAME_OPTIONS, styles } from '../../src/modules/home';

const normalizeCat = (c) => (c || '').toString().toLowerCase().replace(/[-_\s]/g, '');

const formatCategoryName = (name) => {
  if (!name || typeof name !== 'string') return '';
  if (/^[A-Z0-9\s&'-]+$/.test(name) && name.length > 3) {
    return name
      .toLowerCase()
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
  return name;
};

export const getCategoryLabel = (chip, currentLang, t) => {
  if (!chip) return '';
  if (chip.isViewAll || chip.id === '__view_all__') {
    return t ? t('view_all') || 'View All' : 'View All';
  }
  const slugKey = (chip.slug || chip.id || '').replace(/[-]/g, '_').toLowerCase();
  if (t) {
    const candidateKeys = [
      chip.slug === 'special' ? 'todays_special' : null,
      chip.labelKey,
      slugKey,
    ].filter(Boolean);
    for (const key of candidateKeys) {
      if (t(key) && t(key) !== key) return t(key);
    }
  }
  if (chip.nameTranslations && chip.nameTranslations[currentLang]) {
    const val = chip.nameTranslations[currentLang];
    if (val && typeof val === 'string' && val.trim()) {
      return formatCategoryName(val);
    }
  }
  return formatCategoryName(chip.name || chip.label || chip.id || '');
};

const getFooterKey = (f, idx) => {
  if (!f) return 'none';
  if (f.isNone || f.id === 'none') return 'none';
  return String(f.id || f._id || f.name || `footer_${idx + 1}`);
};

const resolveSelectedFooter = (footers, selectedFrameId) => {
  if (!Array.isArray(footers) || footers.length === 0 || selectedFrameId === 'none') {
    return null;
  }
  if (!selectedFrameId) {
    return footers[0] || null;
  }
  const normTarget = String(selectedFrameId).toLowerCase().replace(/[-_\s]/g, '');
  const match = footers.find((f, idx) => {
    const fid = String(f.id || f._id || '').toLowerCase().replace(/[-_\s]/g, '');
    const fname = String(f.name || '').toLowerCase().replace(/[-_\s]/g, '');
    const fIdxStr = `footer${idx + 1}`;
    return fid === normTarget || fname === normTarget || fIdxStr === normTarget || String(idx) === normTarget;
  });
  return match || footers[0] || null;
};

const ReelMediaCard = React.memo(function ReelMediaCard({
  item,
  cardWidth,
  cardHeight,
  cardRadius,
  shouldPlayMedia,
  shouldMountVideo,
  isFeedMuted,
}) {
  const contentUri = item.contentUrl || item.mediaUrl;
  const posterUri = item.posterUrl || item.thumbnailUrl;
  const isVideo = item.mediaType === 'video';
  const [mediaReady, setMediaReady] = useState(false);

  useEffect(() => {
    setMediaReady(false);
    const safetyTimer = setTimeout(() => setMediaReady(true), 4000);
    return () => clearTimeout(safetyTimer);
  }, [contentUri]);

  return (
    <View
      style={{
        width: cardWidth,
        height: cardHeight,
        position: 'absolute',
        top: 0,
        left: 0,
        overflow: 'hidden',
        borderRadius: cardRadius,
      }}
    >
      {!mediaReady ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: cardWidth,
            height: cardHeight,
            zIndex: 2,
          }}
          pointerEvents="none"
        >
          <Skeleton
            width={cardWidth}
            height={cardHeight}
            borderRadius={cardRadius}
            style={{ backgroundColor: '#E2E8F0' }}
          />
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              justifyContent: 'center',
              alignItems: 'center',
              zIndex: 3,
              elevation: 3,
            }}
            pointerEvents="none"
          >
            <View
              style={{
                width: Math.round(hp(0.064)),
                height: Math.round(hp(0.064)),
                borderRadius: Math.round(hp(0.032)),
                backgroundColor: 'rgba(17, 24, 39, 0.5)',
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden',
              }}
            >
              <ActivityIndicator size="large" color="#FFFFFF" />
            </View>
          </View>
        </View>
      ) : null}

      {isVideo && shouldMountVideo ? (
        <AppVideo
          source={{ uri: contentUri }}
          style={{ width: cardWidth, height: cardHeight, position: 'absolute', top: 0, left: 0 }}
          resizeMode={ResizeMode.STRETCH}
          shouldPlay={shouldPlayMedia}
          isLooping
          isMuted={isFeedMuted}
          onReadyForDisplay={() => setMediaReady(true)}
          onLoad={() => setMediaReady(true)}
          onError={() => setMediaReady(true)}
        />
      ) : isVideo ? (
        posterUri && !isVideoMediaUrl(posterUri) ? (
          <Image
            source={{ uri: posterUri }}
            style={{ width: cardWidth, height: cardHeight, position: 'absolute', top: 0, left: 0 }}
            resizeMode="stretch"
            resizeMethod="resize"
            onLoad={() => setMediaReady(true)}
            onError={() => setMediaReady(true)}
          />
        ) : null
      ) : (
        <Image
          source={{ uri: contentUri }}
          style={{ width: cardWidth, height: cardHeight, position: 'absolute', top: 0, left: 0 }}
          resizeMode="stretch"
          resizeMethod="resize"
          onLoad={() => setMediaReady(true)}
          onError={() => setMediaReady(true)}
        />
      )}
    </View>
  );
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  const user = useAuthStore((s) => s.user);
  const storeUserPhotoUri = useCreationStore((s) => s.userPhotoUri || s.defaultUserPhotoUri);
  const storeUserNameText = useCreationStore((s) => s.userNameText || s.defaultUserNameText);

  const displayName = user?.name || user?.fullName || storeUserNameText || 'User';
  const hasValidUserPhoto = Boolean(user?.profilePhoto && user.profilePhoto.trim() !== '');
  const displayPhoto = (storeUserPhotoUri && storeUserPhotoUri.trim() !== '')
    ? storeUserPhotoUri.trim()
    : (hasValidUserPhoto ? user.profilePhoto.trim() : null);

  const greetingName = useMemo(() => {
    const trimmed = (displayName || 'User').trim();
    return trimmed.split(/\s+/)[0] || trimmed || 'User';
  }, [displayName]);

  const avatarInitial = useMemo(() => (greetingName || 'U').charAt(0).toUpperCase(), [greetingName]);

  const [actionLoading, setActionLoading] = useState(null);
  const userPhotoUploadCache = useRef(new Map());
  const viewedReelIds = useRef(new Set());
  const flatListRef = useRef(null);

  const [activeCategory, setActiveCategory] = useState('all');
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [rawCategories, setRawCategories] = useState([]);

  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [currentReelIndex, setCurrentReelIndex] = useState(0);
  const [selectedFrames, setSelectedFrames] = useState({});
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFeedMuted, setIsFeedMuted] = useState(false);
  const [activeReelPlaybackReady, setActiveReelPlaybackReady] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  const [showAllCategoriesModal, setShowAllCategoriesModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [showDownloadShareModal, setShowDownloadShareModal] = useState(false);
  const [modalActionType, setModalActionType] = useState('download');
  const [modalLoadingOption, setModalLoadingOption] = useState(null);
  const [modalTargetItem, setModalTargetItem] = useState(null);

  const [toastMessage, setToastMessage] = useState(null);
  const [toastKey, setToastKey] = useState(0);
  const [contentAreaHeight, setContentAreaHeight] = useState(0);

  const arrowBounce = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const bounceAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowBounce, { toValue: 4, duration: 700, useNativeDriver: true }),
        Animated.timing(arrowBounce, { toValue: 0, duration: 700, useNativeDriver: true }),
      ])
    );
    bounceAnim.start();
    return () => bounceAnim.stop();
  }, [arrowBounce]);

  const fetchHomeData = useCallback(async () => {
    setLoading(true);
    setLoadingCategories(true);
    setLoadError(null);
    try {
      const [catRes, tmplRes] = await Promise.all([
        API.get('/categories', { params: { active: true } }).catch((err) => ({ __error: err })),
        API.get('/templates', { params: { limit: 100, sort: 'trending' } }).catch((err) => ({ __error: err })),
      ]);

      if (catRes?.data?.success && Array.isArray(catRes.data.data)) {
        const cats = [...catRes.data.data].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        const formatted = cats.map((c) => ({
          id: c.slug || c._id,
          _id: c._id,
          slug: c.slug,
          name: c.name,
          icon: c.icon || '✨',
          nameTranslations: c.nameTranslations || {},
          labelKey: c.slug,
          isSpecial: c.slug === 'special' || (c.name && c.name.toLowerCase().includes('special')),
          sortOrder: c.sortOrder ?? 0,
        }));
        setRawCategories(formatted);
      }

      if (tmplRes?.__error) {
        throw tmplRes.__error;
      }

      if (tmplRes?.data?.success && Array.isArray(tmplRes.data.data)) {
        const apiReels = tmplRes.data.data.map((item, idx) => {
          const catRaw =
            item.categoryId?.slug ||
            (typeof item.categoryId === 'string' ? item.categoryId : '') ||
            item.categoryId?.name ||
            item.category ||
            'trending';

          const contentSource = item.mainMedia || item.previewAsset || item.mediaUrl;
          const thumbSource = item.thumbnail || contentSource;
          const isVideo =
            item.type === 'video' ||
            (typeof contentSource === 'string' && Boolean(contentSource.match(/\.(mp4|webm|mov)(\?.*)?$/i))) ||
            (typeof item.mediaUrl === 'string' && Boolean(item.mediaUrl.match(/\.(mp4|webm|mov)(\?.*)?$/i)));

          const templateFooters = (Array.isArray(item.footers) ? item.footers : [])
            .filter((f) => f && (f.asset || f.videoAsset || f.imageUrl || f.thumbnail || f.previewImage || f.name))
            .map((f, fIdx) => {
              const fId = f._id ? String(f._id) : (f.id ? String(f.id) : `footer_${item._id || idx}_${fIdx}`);
              const fAsset = f.videoAsset || f.asset || f.imageUrl || '';
              const fThumb = f.thumbnail || f.previewImage || f.previewUrl || fAsset;
              return {
                id: fId,
                name: f.name || `Footer ${fIdx + 1}`,
                asset: fAsset,
                videoAsset: f.videoAsset || '',
                imageUrl: f.imageUrl || '',
                thumb: fThumb,
                thumbnail: fThumb,
                heightPercent: typeof f.heightPercent === 'number' ? f.heightPercent : 40,
                objectFit: f.objectFit || 'contain',
                x: f.x,
                y: f.y,
                width: f.width,
                height: f.height,
                zIndex: f.zIndex || 10,
                userNamePosition: f.userNamePosition || null,
                userPhotoPosition: f.userPhotoPosition || null,
                userPhotoShape: f.userPhotoShape || f.shape || null,
                shape: f.userPhotoShape || f.shape || null,
                isNone: false,
                isCustom: true,
              };
            });

          const isPaid = ['premium', 'paid', 'vip'].includes(item.accessType) || Number(item.price) > 0;
          return {
            id: item._id || `tmpl_${idx}`,
            title: item.name,
            nameTranslations: item.nameTranslations,
            category: catRaw,
            mediaType: isVideo ? 'video' : 'image',
            contentUrl: resolveMediaUrl(contentSource),
            mediaUrl: resolveMediaUrl(contentSource),
            posterUrl: resolveMediaUrl(thumbSource),
            thumbnailUrl: resolveMediaUrl(thumbSource),
            defaultFrame: templateFooters.length > 0 ? templateFooters[0].id : 'none',
            footers: templateFooters,
            canvasConfig: item.canvasConfig || null,
            accessType: item.accessType || 'free',
            price: Number(item.price) || 0,
            isPaid,
            rawTemplate: item,
          };
        });
        setReels(apiReels);
        // Prefetch the first reel's default footer PNG & thumbnails immediately so it never misses on initial open
        const firstFooters = apiReels[0]?.footers || [];
        firstFooters.slice(0, 4).forEach((f, idx) => {
          const rawUrl = idx === 0 ? (f.asset || f.thumbnail) : (f.thumbnail || f.asset);
          const resolved = rawUrl ? resolveMediaUrl(rawUrl) : '';
          if (resolved && !/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(resolved)) {
            Image.prefetch(resolved).catch(() => {});
          }
        });
      } else {
        setReels([]);
      }
    } catch (err) {
      console.log('Error loading HomeScreen data:', err?.message);
      setLoadError(
        err?.response?.data?.message ||
          t('failed_load_templates', { defaultValue: 'Unable to connect right now. Please check your internet and tap Retry.' })
      );
    } finally {
      setLoading(false);
      setLoadingCategories(false);
    }
  }, [t]);

  useEffect(() => {
    fetchHomeData();
  }, [fetchHomeData]);

  // Synchronize playback briefly so background, footer, name & avatar mount together
  useEffect(() => {
    setActiveReelPlaybackReady(false);
    const timer = setTimeout(() => setActiveReelPlaybackReady(true), 280);
    return () => clearTimeout(timer);
  }, [currentReelIndex, activeCategory]);

  // Responsive card/control sizing derived strictly from screen width & height
  const fallbackHeight = Math.max(380, windowHeight - insets.top - insets.bottom - windowHeight * 0.21);
  const availHeight = contentAreaHeight > 0 ? contentAreaHeight : fallbackHeight;
  const reservedControlsHeight = Math.round(windowHeight * 0.145);
  const cardRadius = Math.round(windowWidth * 0.044);
  const cardWidth = Math.min(Math.floor(windowWidth * 0.93), windowWidth - Math.round(windowWidth * 0.07));
  const cardHeight = Math.max(260, Math.floor(availHeight - reservedControlsHeight));
  const controlsWidth = cardWidth;

  const isTemplateUnlocked = useCallback(
    (target) => {
      if (!target) return false;
      if (target.accessType === 'free') return true;
      return checkHasActiveSubscription(user);
    },
    [user]
  );

  const displayReels = useMemo(() => {
    if (activeCategory === 'all' || activeCategory === 'all_categories') {
      return reels;
    }
    const normActive = normalizeCat(activeCategory);
    return reels.filter((r) => {
      const normR = normalizeCat(r.category);
      if (normR === normActive || normR.includes(normActive) || normActive.includes(normR)) return true;
      if (normActive === 'special' && (normR === 'durgapuja' || normR === 'festivals' || normR === 'trending')) {
        return true;
      }
      return false;
    });
  }, [activeCategory, reels]);

  const activeReel = displayReels[currentReelIndex] || displayReels[0];

  const isVipActive = checkHasActiveSubscription(user);

  const getSubscriptionLabel = () => {
    if (!isVipActive) {
      return t('pro_badge') || 'PRO';
    }
    const sp = String(user?.subscriptionPlan || '').trim().toLowerCase();
    if (
      sp.includes('year') ||
      sp.includes('annual') ||
      sp.includes('365') ||
      /(?:^|[^a-z0-9])1yr?(?:[^a-z0-9]|$)/.test(sp)
    ) {
      return t('vip_badge_1y', { defaultValue: '1 Year' });
    }
    if (
      sp.includes('30') ||
      sp.includes('month') ||
      /(?:^|[^a-z0-9])30d(?:[^a-z0-9]|$)/.test(sp)
    ) {
      return t('vip_badge_30d', { defaultValue: '30 Days' });
    }
    if (
      sp.includes('7') ||
      sp.includes('week') ||
      /(?:^|[^a-z0-9])7d(?:[^a-z0-9]|$)/.test(sp)
    ) {
      return t('vip_badge_7d', { defaultValue: '7 Days' });
    }
    return t('vip') || 'VIP';
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastKey((k) => k + 1);
  };

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems && viewableItems.length > 0 && typeof viewableItems[0].index === 'number') {
      setCurrentReelIndex(viewableItems[0].index);
    }
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  const recordReelView = useCallback((templateId) => {
    if (!templateId || viewedReelIds.current.has(templateId)) return;
    if (String(templateId).startsWith('durga_')) return;
    viewedReelIds.current.add(templateId);
    API.post(`/templates/${templateId}/view`).catch(() => {});
  }, []);

  useEffect(() => {
    if (displayReels[currentReelIndex]) {
      recordReelView(displayReels[currentReelIndex].id);
    }
  }, [currentReelIndex, displayReels, recordReelView]);

  const handleNextReel = (currentIndex) => {
    const targetIdx = typeof currentIndex === 'number' ? currentIndex + 1 : currentReelIndex + 1;
    if (targetIdx < displayReels.length) {
      hapticImpact(Haptics.ImpactFeedbackStyle.Light);
      flatListRef.current?.scrollToIndex({ index: targetIdx, animated: true });
      setCurrentReelIndex(targetIdx);
    }
  };

  const handleSelectCategory = (catId) => {
    hapticTap();
    setActiveCategory(catId);
    setCurrentReelIndex(0);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const executeDownload = async (target, withPersonalization = true) => {
    const mediaSource = target?.rawTemplate?.mainMedia || target?.mediaUrl;
    if (!mediaSource) {
      showToast(t('download_saved_msg') || 'Status saved successfully!');
      return;
    }

    setActionLoading({ type: 'download', id: target.id });
    try {
      const templateFooters = target.footers?.length > 0 ? target.footers : (target.rawTemplate?.footers || []);
      const defaultFrameId = templateFooters.length > 0 ? getFooterKey(templateFooters[0], 0) : 'none';
      const targetFrame = withPersonalization
        ? (selectedFrames[target.id] !== undefined
            ? selectedFrames[target.id]
            : (target.defaultFrame ? getFooterKey({ id: target.defaultFrame }, 0) : defaultFrameId))
        : 'none';

      const activeCustomFooter = (!withPersonalization || targetFrame === 'none')
        ? null
        : resolveSelectedFooter(templateFooters, targetFrame);
      const footerPayload = activeCustomFooter || 'none';
      const targetDisplayName = withPersonalization ? (displayName || 'User') : '';
      const hasPersonalization = withPersonalization && (Boolean(targetDisplayName) || Boolean(displayPhoto) || (targetFrame && targetFrame !== 'none'));
      const remoteUserPhoto = hasPersonalization
        ? await resolveRemoteUserPhoto(displayPhoto, userPhotoUploadCache, 'user-creations')
        : null;

      let resolved = mediaSource;
      let isVideo = target.mediaType === 'video' || isVideoMediaUrl(resolved);
      let photoMissing = false;

      // Strict local cache check separates clean vs personalized, frame, name, and photo!
      const cachedLocalUri = await findCachedLocalCreation({
        templateId: target.id,
        withPersonalization: hasPersonalization,
        userNameText: targetDisplayName,
        selectedFrame: targetFrame,
        userPhotoUri: remoteUserPhoto || displayPhoto || '',
      });

      if (cachedLocalUri) {
        const savedToGallery = await saveLocalMediaToGallery(cachedLocalUri);
        if (target.id && !String(target.id).startsWith('durga_')) {
          API.post(`/templates/${target.id}/use`, { action: 'download' }).catch(() => {});
        }
        showToast(savedToGallery ? (t('download_saved_msg') || 'Status saved to gallery!') : 'Status downloaded!');
        return;
      }

      // Clean downloads skip server rendering completely (0ms render latency!)
      if (hasPersonalization && target.id && !String(target.id).startsWith('durga_')) {
        try {
          const res = await API.post(`/creations/${target.id}/download`, {
            userNameText: targetDisplayName,
            userPhotoUri: remoteUserPhoto,
            removeUserPhoto: !remoteUserPhoto,
            selectedFooter: footerPayload,
            withPersonalization: true,
            customizationState: {
              withPersonalization: true,
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto,
              selectedFrame: targetFrame,
              footers: templateFooters,
              canvasConfig: target.canvasConfig || null,
              selectedFooter: footerPayload,
            },
          }, { timeout: 120000 });
          if (res.data?.data?.downloadUrl) {
            resolved = res.data.data.downloadUrl;
            if (typeof res.data.data.isVideo === 'boolean') isVideo = res.data.data.isVideo;
            if (res.data.data.photoMissing) photoMissing = true;
          }
        } catch (errApi) {
          console.warn('Personalized download endpoint notice:', errApi?.message);
        }
      }

      const ext = isVideo ? 'mp4' : 'jpg';
      const targetUri = await downloadMediaToDevice(resolved, ext, hasPersonalization ? 'p' : 'clean');
      const savedToGallery = await saveLocalMediaToGallery(targetUri);

      useCreationStore.getState().addDownloadedCreation({
        _id: `reel_${Date.now()}`,
        id: `reel_${Date.now()}`,
        userId: user?._id || user?.id || null,
        templateId: target.id,
        name: target.title || 'Personalized Status',
        templateTitle: target.title || 'Personalized Status',
        nameTranslations: target.nameTranslations,
        thumbnail: target.thumbnailUrl || target.posterUrl || targetUri,
        localUri: targetUri,
        image: resolved,
        mediaUrl: resolved,
        mediaType: isVideo ? 'video' : 'image',
        withPersonalization: hasPersonalization,
        editedText: targetDisplayName,
        userNameText: targetDisplayName,
        userPhotoUri: remoteUserPhoto || null,
        selectedFrame: hasPersonalization ? targetFrame : 'none',
        activeTemplate: target.rawTemplate || target,
        template: target.rawTemplate || target,
        footers: target.footers || [],
        selectedFooter: hasPersonalization ? activeCustomFooter : null,
        canvasConfig: target.canvasConfig || null,
        createdAt: new Date().toISOString(),
        downloadedAt: new Date().toISOString(),
        isPaid: target.isPaid,
        price: target.price,
      });

      if (target.id && !String(target.id).startsWith('durga_')) {
        API.post(`/templates/${target.id}/use`, { action: 'download' }).catch(() => {});
        if (user) {
          API.post('/creations/save-download', {
            templateId: target.id,
            imageUrl: resolved,
            editedText: targetDisplayName,
            editedPhoto: remoteUserPhoto || '',
            customizationState: {
              withPersonalization: hasPersonalization,
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto || null,
              selectedFrame: hasPersonalization ? targetFrame : 'none',
              footers: target.footers || [],
              canvasConfig: target.canvasConfig || null,
              selectedFooter: hasPersonalization ? activeCustomFooter : null,
            },
          }).catch(() => {});
        }
      }

      showToast(
        photoMissing
          ? t('photo_missing_warning', { defaultValue: 'Saved — photo could not be loaded, please re-upload in Profile.' })
          : savedToGallery
          ? (t('download_saved_msg') || 'Status saved to gallery!')
          : 'Status downloaded!'
      );
    } catch (err) {
      console.warn('Home download error:', err);
      showToast(t('download_failed_msg', { defaultValue: 'Could not download right now. Please retry.' }));
    } finally {
      setActionLoading(null);
    }
  };

  const executeShare = async (target, withPersonalization = true) => {
    const mediaSource = target?.rawTemplate?.mainMedia || target?.mediaUrl;
    if (!mediaSource) {
      try {
        await Share.share({ message: `${target?.title || BRAND.name} - Created on ${BRAND.name}!` });
      } catch (_) {}
      return;
    }

    setActionLoading({ type: 'share', id: target.id });
    try {
      const templateFooters = target.footers?.length > 0 ? target.footers : (target.rawTemplate?.footers || []);
      const defaultFrameId = templateFooters.length > 0 ? getFooterKey(templateFooters[0], 0) : 'none';
      const targetFrame = withPersonalization
        ? (selectedFrames[target.id] !== undefined
            ? selectedFrames[target.id]
            : (target.defaultFrame ? getFooterKey({ id: target.defaultFrame }, 0) : defaultFrameId))
        : 'none';

      const activeCustomFooter = (!withPersonalization || targetFrame === 'none')
        ? null
        : resolveSelectedFooter(templateFooters, targetFrame);
      const footerPayload = activeCustomFooter || 'none';
      const targetDisplayName = withPersonalization ? (displayName || 'User') : '';
      const hasPersonalization = withPersonalization && (Boolean(targetDisplayName) || Boolean(displayPhoto) || (targetFrame && targetFrame !== 'none'));

      let resolved = mediaSource;
      let isVideo = target.mediaType === 'video' || isVideoMediaUrl(resolved);

      // 1. Check local cache FIRST (before any photo upload network call!)
      const knownRemotePhoto = hasPersonalization ? getCachedUploadedPhoto(displayPhoto, 'user-creations') : null;
      const cachedLocalUri = await findCachedLocalCreation({
        templateId: target.id,
        withPersonalization: hasPersonalization,
        userNameText: targetDisplayName,
        selectedFrame: targetFrame,
        userPhotoUri: knownRemotePhoto || displayPhoto || '',
        alternatePhotoUri: displayPhoto || '',
      });

      if (cachedLocalUri) {
        const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
        if (target.id && !String(target.id).startsWith('durga_')) {
          API.post(`/templates/${target.id}/use`, { action: 'share' }).catch(() => {});
        }
        await shareLocalFile(cachedLocalUri, { mimeType, dialogTitle: target?.title || `${BRAND.name} Status` });
        return;
      }

      // 2. Coalesce with any in-flight modal prefetch render
      const remoteUserPhoto = hasPersonalization
        ? (knownRemotePhoto || await resolveRemoteUserPhoto(displayPhoto, userPhotoUploadCache, 'user-creations'))
        : null;

      if (hasPersonalization && target.id && !String(target.id).startsWith('durga_')) {
        try {
          const rendered = await requestPersonalizedRender({
            templateId: target.id,
            userNameText: targetDisplayName,
            userPhotoUri: remoteUserPhoto,
            selectedFooter: footerPayload,
            selectedFrame: targetFrame,
            footers: templateFooters,
            canvasConfig: target.canvasConfig || null,
            fallbackUrl: resolved,
            fallbackIsVideo: isVideo,
          });
          if (rendered?.downloadUrl) {
            resolved = rendered.downloadUrl;
            isVideo = Boolean(rendered.isVideo);
          }
        } catch (errApi) {
          console.warn('Personalized share notice:', errApi?.message);
        }
      }

      const ext = isVideo ? 'mp4' : 'jpg';
      const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
      const shareUri = await downloadMediaToDevice(resolved, ext, hasPersonalization ? 'p' : 'clean');

      // 3. Fire analytics & store update without delaying the native share sheet
      if (target.id && !String(target.id).startsWith('durga_')) {
        API.post(`/templates/${target.id}/use`, { action: 'share' }).catch(() => {});
        if (user) {
          API.post('/creations/save-download', {
            templateId: target.id,
            imageUrl: resolved,
            editedText: targetDisplayName,
            editedPhoto: remoteUserPhoto || '',
            customizationState: {
              withPersonalization: hasPersonalization,
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto || null,
              selectedFrame: hasPersonalization ? targetFrame : 'none',
              footers: target.footers || [],
              canvasConfig: target.canvasConfig || null,
              selectedFooter: hasPersonalization ? activeCustomFooter : null,
            },
          }).catch(() => {});
        }
      }
      useCreationStore.getState().addDownloadedCreation({
        _id: `reel_${Date.now()}`,
        id: `reel_${Date.now()}`,
        userId: user?._id || user?.id || null,
        templateId: target.id,
        name: target.title || 'Personalized Status',
        templateTitle: target.title || 'Personalized Status',
        nameTranslations: target.nameTranslations,
        thumbnail: target.thumbnailUrl || target.posterUrl || shareUri,
        localUri: shareUri,
        image: resolved,
        mediaUrl: resolved,
        mediaType: isVideo ? 'video' : 'image',
        withPersonalization: hasPersonalization,
        editedText: targetDisplayName,
        userNameText: targetDisplayName,
        userPhotoUri: remoteUserPhoto || null,
        selectedFrame: hasPersonalization ? targetFrame : 'none',
        activeTemplate: target.rawTemplate || target,
        template: target.rawTemplate || target,
        footers: target.footers || [],
        selectedFooter: hasPersonalization ? activeCustomFooter : null,
        canvasConfig: target.canvasConfig || null,
        createdAt: new Date().toISOString(),
        downloadedAt: new Date().toISOString(),
        isPaid: target.isPaid,
        price: target.price,
      });

      const shared = await shareLocalFile(shareUri, { mimeType, dialogTitle: target?.title || `${BRAND.name} Status` });
      if (!shared) {
        await Share.share({ message: `${target?.title || BRAND.name} - Created on ${BRAND.name}!` });
      }
    } catch (e) {
      console.warn('Share error:', e);
      showToast(t('download_failed_msg', { defaultValue: 'Could not share right now.' }));
    } finally {
      setActionLoading(null);
    }
  };

  const handleDownload = (reelItem) => {
    if (actionLoading || modalLoadingOption) return;
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    const target = reelItem || activeReel;
    if (!target) return;
    if (target.isPaid && !isTemplateUnlocked(target)) {
      router.push('/vip');
      return;
    }
    setModalTargetItem(target);
    setModalActionType('download');
    setShowDownloadShareModal(true);
  };

  const handleShare = (reelItem) => {
    if (actionLoading || modalLoadingOption) return;
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    const target = reelItem || activeReel;
    if (!target) return;
    if (target.isPaid && !isTemplateUnlocked(target)) {
      router.push('/vip');
      return;
    }
    setModalTargetItem(target);
    setModalActionType('share');
    setShowDownloadShareModal(true);
  };

  const handleConfirmDownloadShare = async (withPersonalization) => {
    const target = modalTargetItem || activeReel;
    if (!target) return;
    setModalLoadingOption(withPersonalization ? 'personalized' : 'clean');
    try {
      if (modalActionType === 'share') {
        await executeShare(target, withPersonalization);
      } else {
        await executeDownload(target, withPersonalization);
      }
    } finally {
      setModalLoadingOption(null);
      setShowDownloadShareModal(false);
    }
  };

  const handleChangeLanguage = async (code) => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    await i18n.changeLanguage(code);
    await AsyncStorage.setItem(STORAGE_KEYS.USER_LANGUAGE, code);
    setShowLanguageModal(false);
    showToast(t('language_updated'));
  };

  const allCategoryChips = useMemo(
    () => [
      { id: 'all', name: t('all', { defaultValue: 'All' }), icon: null, isAll: true },
      ...rawCategories,
    ],
    [rawCategories, t]
  );

  const renderReelItem = ({ item, index }) => {
    const hasNext = index < displayReels.length - 1;
    const isCurrentActive = index === currentReelIndex;
    const templateFooters = Array.isArray(item.footers) ? item.footers : [];
    const defaultFrameId = templateFooters.length > 0 ? getFooterKey(templateFooters[0], 0) : 'none';
    const itemFrameId = selectedFrames[item.id] !== undefined
      ? selectedFrames[item.id]
      : (item.defaultFrame ? getFooterKey({ id: item.defaultFrame }, 0) : defaultFrameId);
    const selectedCustomFooter = resolveSelectedFooter(templateFooters, itemFrameId);
    const shouldMountVideo = isCurrentActive && isScreenFocused;
    const shouldPlayMedia = isPlaying && shouldMountVideo && activeReelPlaybackReady && !showDownloadShareModal;
    const isLockedPaid = item.isPaid && !isTemplateUnlocked(item);

    return (
      <View style={[styles.pageContainer, { height: availHeight }]}>
        <View style={styles.cardRowWrapper}>
          <View style={[styles.reelCard, { width: cardWidth, height: cardHeight, borderRadius: cardRadius }]}>
            <ReelMediaCard
              item={item}
              cardWidth={cardWidth}
              cardHeight={cardHeight}
              cardRadius={cardRadius}
              shouldPlayMedia={shouldPlayMedia}
              shouldMountVideo={shouldMountVideo}
              isFeedMuted={isFeedMuted}
            />

            {/* Top Card Metadata Badge */}
            {isLockedPaid ? (
              <View style={styles.cardTopOverlayRow} pointerEvents="none">
                <View style={styles.paidReelBadge}>
                  <MaterialCommunityIcons name="crown" size={fontScale(11)} color="#FFFFFF" />
                  <Text style={styles.paidReelBadgeText}>{t('vip') || 'VIP'}</Text>
                </View>
              </View>
            ) : null}

            {/* Custom Footer Overlay */}
            {(() => {
              if (!selectedCustomFooter || itemFrameId === 'none') return null;
              const footerAsset = selectedCustomFooter.videoAsset || selectedCustomFooter.asset || selectedCustomFooter.imageUrl || '';
              if (!footerAsset) return null;
              const isVideoAsset = Boolean(
                selectedCustomFooter.type === 'video' ||
                footerAsset.endsWith('.mp4') ||
                footerAsset.endsWith('.webm') ||
                footerAsset.includes('.mp4?') ||
                footerAsset.includes('/video/')
              );
              const footerUri = resolveMediaUrl(footerAsset);
              if (!footerUri) return null;

              const parseNorm = (val) => (typeof val === 'number' && !isNaN(val) ? (val > 3 ? val / 100 : val) : null);
              const heightNorm = parseNorm(selectedCustomFooter.height) ?? (typeof selectedCustomFooter.heightPercent === 'number' ? selectedCustomFooter.heightPercent / 100 : 0.4);
              const yNorm = parseNorm(selectedCustomFooter.y) ?? (1 - heightNorm / 2);
              const isFullOverlay = heightNorm >= 0.75 || (typeof selectedCustomFooter.heightPercent === 'number' && selectedCustomFooter.heightPercent >= 75);
              const fHeight = isFullOverlay ? cardHeight : Math.round(heightNorm * cardHeight);
              let fTop = isFullOverlay ? 0 : Math.round(yNorm * cardHeight - fHeight / 2);
              if (!isFullOverlay) {
                if (fTop + fHeight > cardHeight) fTop = cardHeight - fHeight;
                if (fTop < 0) fTop = 0;
              }

              return (
                <FooterOverlay
                  key={`footer_${selectedCustomFooter.id || 'curr'}_${item.id}`}
                  uri={footerUri}
                  isVideo={isVideoAsset && shouldMountVideo}
                  left={0}
                  top={fTop}
                  width={cardWidth}
                  height={fHeight}
                  zIndex={selectedCustomFooter.zIndex || 10}
                  elevation={12}
                  resizeMode="stretch"
                  videoResizeMode={ResizeMode.STRETCH}
                  shouldPlay={shouldPlayMedia}
                  isLooping
                  isMuted
                  showSkeleton={!isVideoAsset || shouldMountVideo}
                />
              );
            })()}

            <ReelPersonalizationOverlay
              frameId={itemFrameId}
              customFooter={selectedCustomFooter}
              canvasConfig={item.canvasConfig}
              userName={displayName}
              userPhotoUri={displayPhoto}
              cardWidth={cardWidth}
              cardHeight={cardHeight}
              isPlaying={shouldPlayMedia}
              stretchProfilePhoto={true}
            />

            {/* Grouped Video Controls */}
            {item.mediaType === 'video' ? (
              <View style={styles.mediaControlsColumn}>
                <PressableScale
                  onPress={() => {
                    hapticTap();
                    setIsFeedMuted((prev) => !prev);
                  }}
                  scaleTo={0.92}
                  style={styles.controlCircleBtn}
                  contentStyle={styles.iconCenter}
                  accessibilityLabel={isFeedMuted ? t('sound_unmute') : t('sound_mute')}
                >
                  <Ionicons name={isFeedMuted ? 'volume-mute' : 'volume-high'} size={fontScale(17)} color="#FFFFFF" />
                </PressableScale>
                <PressableScale
                  onPress={() => {
                    hapticTap();
                    setIsPlaying((prev) => !prev);
                  }}
                  scaleTo={0.92}
                  style={styles.controlCircleBtn}
                  contentStyle={styles.iconCenter}
                >
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={fontScale(18)} color="#FFFFFF" />
                </PressableScale>
              </View>
            ) : null}
          </View>
        </View>

        {/* Action Row: Download, Share, Edit Profile */}
        <View style={[styles.actionRow, { width: controlsWidth }]}>
          <PressableScale
            onPress={() => !actionLoading && handleDownload(item)}
            scaleTo={0.95}
            disabled={Boolean(actionLoading)}
            style={[styles.downloadActionBtn, actionLoading?.id === item.id && actionLoading?.type === 'download' && { opacity: 0.8 }]}
            contentStyle={styles.actionBtnContent}
          >
            {actionLoading?.id === item.id && actionLoading?.type === 'download' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="download-outline" size={fontScale(17)} color="#FFFFFF" />
                <Text style={styles.downloadActionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {t('download')}
                </Text>
              </>
            )}
          </PressableScale>

          <PressableScale
            onPress={() => !actionLoading && handleShare(item)}
            scaleTo={0.95}
            disabled={Boolean(actionLoading)}
            style={[styles.shareActionBtn, actionLoading?.id === item.id && actionLoading?.type === 'share' && { opacity: 0.8 }]}
            contentStyle={styles.actionBtnContent}
          >
            {actionLoading?.id === item.id && actionLoading?.type === 'share' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="share-social-outline" size={fontScale(17)} color="#FFFFFF" />
                <Text style={styles.shareActionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {t('share')}
                </Text>
              </>
            )}
          </PressableScale>

          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/edit-profile');
            }}
            scaleTo={0.92}
            disabled={Boolean(actionLoading)}
            style={styles.editActionBtn}
            contentStyle={styles.editActionBtnContent}
            accessibilityLabel={t('edit_details')}
          >
            <MaterialCommunityIcons name="account-edit-outline" size={fontScale(20)} color={COLORS.maroon} />
          </PressableScale>
        </View>

        {/* Frame Selector Strip + Inline Next Button */}
        <View style={[styles.frameSelectorWrap, { width: controlsWidth }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            nestedScrollEnabled
            directionalLockEnabled
            style={{ flex: 1 }}
            contentContainerStyle={styles.frameScrollContent}
          >
            {templateFooters.length > 0
              ? [FRAME_OPTIONS[0], ...templateFooters].map((frame, fIdx) => {
                  if (!frame) return null;
                  const frameId = frame.isNone ? 'none' : getFooterKey(frame, fIdx - 1);
                  const isSelected = itemFrameId === frameId;
                  const resolvedThumb = frame.thumb
                    ? resolveMediaUrl(frame.thumb)
                    : frame.thumbnail
                    ? resolveMediaUrl(frame.thumbnail)
                    : frame.asset
                    ? resolveMediaUrl(frame.asset)
                    : null;

                  return (
                    <TouchableOpacity
                      key={`footer_btn_${frameId}_${fIdx}`}
                      activeOpacity={0.78}
                      onPress={() => {
                        hapticTap();
                        setSelectedFrames((prev) => ({ ...prev, [item.id]: frameId }));
                      }}
                      style={[
                        styles.frameBox,
                        frame.isNone && styles.frameBoxNone,
                        isSelected && styles.frameBoxActive,
                      ]}
                    >
                      {frame.isNone || !resolvedThumb ? (
                        <Ionicons name="ban-outline" size={fontScale(18)} color={COLORS.maroon} />
                      ) : (
                        <Image source={{ uri: resolvedThumb }} style={styles.frameThumbImage} resizeMode="cover" />
                      )}
                      {isSelected ? (
                        <View style={styles.frameCheckDot}>
                          <Ionicons name="checkmark" size={9} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })
              : null}
          </ScrollView>

          {hasNext ? (
            <PressableScale
              onPress={() => handleNextReel(index)}
              scaleTo={0.93}
              style={styles.nextPillInline}
              contentStyle={styles.nextPillContent}
            >
              <Text style={styles.nextPillText} numberOfLines={1}>
                {t('next')}
              </Text>
              <Ionicons name="chevron-forward" size={fontScale(13)} color={COLORS.maroon} />
            </PressableScale>
          ) : null}
        </View>

        {/* Subtle Swipe Hint on First Card */}
        {index === 0 && displayReels.length > 1 ? (
          <Animated.View style={[styles.swipeHintRow, { transform: [{ translateY: arrowBounce }] }]}>
            <Ionicons name="chevron-down" size={fontScale(12)} color={COLORS.inkMuted} />
            <Text style={styles.swipeHintText}>
              {t('scroll_for_more', { defaultValue: 'Swipe up for more' })}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      {/* Refined Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, hp(0.012)) }]}>
        <TouchableOpacity
          style={styles.userGreetingWrap}
          onPress={() => {
            hapticTap();
            router.push('/profile');
          }}
          activeOpacity={0.82}
        >
          <View style={styles.avatarRing}>
            {displayPhoto ? (
              <Image source={{ uri: resolveMediaUrl(displayPhoto) }} style={styles.avatarImage} resizeMode="cover" />
            ) : (
              <Text style={styles.avatarInitialText}>{avatarInitial}</Text>
            )}
          </View>
          <View style={styles.greetingTextCol}>
            <Text style={styles.welcomeText} numberOfLines={1}>
              {t('welcome')}
            </Text>
            <Text style={styles.userNameText} numberOfLines={1} ellipsizeMode="tail">
              {greetingName}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.headerActionsWrap}>
          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/ai-video');
            }}
            scaleTo={0.94}
            style={styles.aiTrendsBtn}
            contentStyle={styles.aiTrendsContent}
          >
            <Ionicons name="flash" size={fontScale(11.5)} color="#FFFFFF" />
            <Text
              style={styles.aiTrendsText}
              numberOfLines={1}
              allowFontScaling={false}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('ai_trends')}
            </Text>
          </PressableScale>

          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/vip');
            }}
            scaleTo={0.94}
            style={[styles.proBtn, isVipActive ? styles.proBtnVip : styles.proBtnFree]}
            contentStyle={styles.proContent}
          >
            <MaterialCommunityIcons
              name="crown"
              size={fontScale(12)}
              color={isVipActive ? '#FBBF24' : '#D97706'}
            />
            <Text
              style={[styles.proText, isVipActive ? styles.proTextVip : styles.proTextFree]}
              numberOfLines={1}
              allowFontScaling={false}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {getSubscriptionLabel()}
            </Text>
          </PressableScale>

          <PressableScale
            onPress={() => {
              hapticTap();
              setShowLanguageModal(true);
            }}
            scaleTo={0.92}
            style={styles.langBtn}
            contentStyle={styles.iconCenter}
            accessibilityLabel={t('language_title')}
          >
            <Ionicons name="language-outline" size={fontScale(16.5)} color="#334155" />
          </PressableScale>
        </View>
      </View>

      {/* Clean Single-Row Horizontal Category Bar + Pinned View All Button */}
      <View style={styles.categoryBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={styles.categoryScrollContent}
        >
          {loadingCategories ? (
            [0.16, 0.24, 0.22, 0.20].map((w, i) => (
              <Skeleton key={`cat_skel_${i}`} width={wp(w)} height={hp(0.036)} borderRadius={hp(0.018)} />
            ))
          ) : (
            allCategoryChips.map((chip) => {
              const isSelected = activeCategory === chip.id;
              const label = chip.isAll ? chip.name : getCategoryLabel(chip, i18n.language, t);
              return (
                <TouchableOpacity
                  key={chip.id}
                  activeOpacity={0.78}
                  onPress={() => handleSelectCategory(chip.id)}
                  style={[
                    styles.chip,
                    isSelected && styles.chipActive,
                    chip.isSpecial && !isSelected && styles.chipSpecialInactive,
                  ]}
                >
                  {chip.isAll ? (
                    <Ionicons name="flame" size={fontScale(12)} color={isSelected ? '#FFFFFF' : COLORS.primary} />
                  ) : chip.icon ? (
                    <Text style={styles.chipIcon}>{chip.icon}</Text>
                  ) : null}
                  <Text numberOfLines={1} style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>

        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() => {
            hapticTap();
            setShowAllCategoriesModal(true);
          }}
          style={styles.viewAllPinnedBtn}
          accessibilityLabel={t('view_all')}
        >
          <Ionicons name="grid" size={fontScale(15)} color={COLORS.maroon} />
        </TouchableOpacity>
      </View>

      {/* Main Viewport List / Loading / Error / Empty */}
      <View
        style={{ flex: 1, width: '100%' }}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && Math.abs(h - contentAreaHeight) > 2) {
            setContentAreaHeight(h);
          }
        }}
      >
        {loading ? (
          <View style={[styles.pageContainer, { height: availHeight }]}>
            <View style={{ width: cardWidth, height: cardHeight, position: 'relative' }}>
              <Skeleton width={cardWidth} height={cardHeight} borderRadius={cardRadius} style={{ backgroundColor: '#E2E8F0' }} />
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  justifyContent: 'center',
                  alignItems: 'center',
                  zIndex: 3,
                  elevation: 3,
                }}
                pointerEvents="none"
              >
                <View
                  style={{
                    width: Math.round(hp(0.064)),
                    height: Math.round(hp(0.064)),
                    borderRadius: Math.round(hp(0.032)),
                    backgroundColor: 'rgba(17, 24, 39, 0.5)',
                    justifyContent: 'center',
                    alignItems: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
              </View>
            </View>
            <View style={[styles.actionRow, { width: controlsWidth }]}>
              <Skeleton width="41%" height={hp(0.05)} borderRadius={hp(0.025)} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width="41%" height={hp(0.05)} borderRadius={hp(0.025)} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width={hp(0.05)} height={hp(0.05)} borderRadius={hp(0.025)} style={{ backgroundColor: '#F1F5F9' }} />
            </View>
          </View>
        ) : loadError ? (
          <View style={styles.stateContainer}>
            <View style={styles.stateIconCircle}>
              <Ionicons name="cloud-offline-outline" size={fontScale(34)} color={COLORS.primary} />
            </View>
            <Text style={styles.stateTitle}>{t('connection_error_title', { defaultValue: 'Unable to load content' })}</Text>
            <Text style={styles.stateSubtitle}>{loadError}</Text>
            <TouchableOpacity style={styles.stateActionBtn} activeOpacity={0.85} onPress={fetchHomeData}>
              <Ionicons name="refresh" size={fontScale(16)} color="#FFFFFF" />
              <Text style={styles.stateActionBtnText}>{t('retry', { defaultValue: 'Retry' })}</Text>
            </TouchableOpacity>
          </View>
        ) : displayReels.length === 0 ? (
          <View style={styles.stateContainer}>
            <View style={styles.stateIconCircle}>
              <Ionicons name="images-outline" size={fontScale(34)} color={COLORS.primary} />
            </View>
            <Text style={styles.stateTitle}>{t('no_templates_found')}</Text>
            {activeCategory !== 'all' ? (
              <TouchableOpacity
                style={styles.stateActionBtn}
                activeOpacity={0.85}
                onPress={() => handleSelectCategory('all')}
              >
                <Text style={styles.stateActionBtnText}>{t('view_all')}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.stateActionBtn} activeOpacity={0.85} onPress={fetchHomeData}>
                <Ionicons name="refresh" size={fontScale(16)} color="#FFFFFF" />
                <Text style={styles.stateActionBtnText}>{t('retry', { defaultValue: 'Retry' })}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={displayReels}
            extraData={`${i18n.language}_${currentReelIndex}_${JSON.stringify(selectedFrames)}_${isFeedMuted}_${isPlaying}_${isScreenFocused}`}
            keyExtractor={(item, index) => item.id || `reel_${index}`}
            renderItem={renderReelItem}
            pagingEnabled={Platform.OS === 'ios'}
            snapToInterval={availHeight}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            directionalLockEnabled
            scrollEventThrottle={16}
            onMomentumScrollEnd={(e) => {
              const offsetY = e.nativeEvent.contentOffset.y;
              const newIndex = Math.round(offsetY / availHeight);
              if (newIndex >= 0 && newIndex < displayReels.length && newIndex !== currentReelIndex) {
                setCurrentReelIndex(newIndex);
              }
            }}
            showsVerticalScrollIndicator={false}
            bounces={false}
            getItemLayout={(data, index) => ({ length: availHeight, offset: availHeight * index, index })}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            removeClippedSubviews={false}
          />
        )}
      </View>

      <LanguageModal
        visible={showLanguageModal}
        onClose={() => setShowLanguageModal(false)}
        onSelectLanguage={handleChangeLanguage}
      />

      <AllCategoriesModal
        visible={showAllCategoriesModal}
        categories={rawCategories}
        activeCategoryId={activeCategory}
        onSelectCategory={(catId) => handleSelectCategory(catId)}
        onClose={() => setShowAllCategoriesModal(false)}
      />

      {(() => {
        const modalTemplate = modalTargetItem || activeReel;
        const modalTemplateFooters = modalTemplate
          ? (modalTemplate.footers?.length > 0
              ? modalTemplate.footers
              : (modalTemplate.rawTemplate?.footers || []))
          : [];
        const modalTargetFrame = modalTemplate
          ? (selectedFrames[modalTemplate.id] !== undefined
              ? selectedFrames[modalTemplate.id]
              : (modalTemplateFooters.length > 0 ? getFooterKey(modalTemplateFooters[0], 0) : 'none'))
          : 'none';
        const modalSelectedFooter = resolveSelectedFooter(modalTemplateFooters, modalTargetFrame);
        const modalActiveTemplate = modalTemplate
          ? { ...(modalTemplate.rawTemplate || {}), ...modalTemplate, footers: modalTemplateFooters }
          : null;

        return (
          <DownloadShareModal
            visible={showDownloadShareModal}
            actionType={modalActionType}
            activeTemplate={modalActiveTemplate}
            userPhotoUri={displayPhoto}
            userNameText={displayName}
            selectedFooter={modalSelectedFooter}
            onClose={() => {
              if (!modalLoadingOption) setShowDownloadShareModal(false);
            }}
            onSelect={handleConfirmDownloadShare}
            loadingOption={modalLoadingOption}
          />
        );
      })()}

      <Toast message={toastMessage} toastKey={toastKey} onDone={() => setToastMessage(null)} />
    </View>
  );
}
