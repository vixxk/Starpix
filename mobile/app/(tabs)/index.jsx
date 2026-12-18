import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Image,
  Modal,
  TouchableOpacity,
  Platform,
  Share,
  Dimensions,
  Animated,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library/legacy';
import { resolveMediaUrl } from '../../src/utils/media';
import { uploadUserMedia } from '../../src/utils/upload';

import PressableScale from '../../src/components/PressableScale';
import Toast from '../../src/components/Toast';
import ReelPersonalizationOverlay from '../../src/components/ReelPersonalizationOverlay';
import LanguageModal from '../../src/components/LanguageModal';
import PaidTemplateConfirmModal from '../../src/components/PaidTemplateConfirmModal';
import AppVideo, { ResizeMode } from '../../src/components/AppVideo';
import Skeleton from '../../src/components/Skeleton';
import { COLORS, FONTS } from '../../src/constants/colors';
import { fontScale, wp, hp, SCREEN_PAD } from '../../src/utils/responsive';
import { hapticTap, hapticImpact } from '../../src/utils/haptics';
import API from '../../src/utils/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useCreationStore } from '../../src/store/useCreationStore';
import { checkHasActiveSubscription, checkCanAccessTemplate, checkIsTemplatePurchased } from '../../src/utils/subscription';
import { BRAND, STORAGE_KEYS, getStorageItemWithFallback } from '../../src/constants/brand';
import {
  POSTER_UNLOCK_SKU,
  fetchPlayProducts,
  purchaseGooglePlayProduct,
  formatPlayBillingError,
  isUserCancelledPlayError,
} from '../../src/services/playBilling';
import { SUPPORTED_LANGUAGES } from '../../src/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AllCategoriesModal from '../../src/components/AllCategoriesModal';
import DownloadShareModal from '../../src/components/DownloadShareModal';

import {
  S3_BASE,
  FRAME_OPTIONS,
  styles,
} from '../../src/modules/home';

const normalizeCat = (c) => (c || '').toString().toLowerCase().replace(/[-_\s]/g, '');

const formatCategoryName = (name) => {
  if (!name || typeof name !== 'string') return '';
  // If all uppercase English characters (e.g. "GOOD MORNING"), convert to Title Case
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

  // 1. Check i18n localized keys
  if (t) {
    const candidateKeys = [
      chip.slug === 'special' ? 'todays_special' : null,
      chip.labelKey,
      slugKey,
    ].filter(Boolean);

    for (const key of candidateKeys) {
      if (t(key) && t(key) !== key) {
        return t(key);
      }
    }
  }

  // 2. Check if nameTranslations has an entry for the current language
  if (chip.nameTranslations && chip.nameTranslations[currentLang]) {
    const val = chip.nameTranslations[currentLang];
    if (val && typeof val === 'string' && val.trim()) {
      return formatCategoryName(val);
    }
  }

  // 3. Fallback to category name or id
  return formatCategoryName(chip.name || chip.label || chip.id || '');
};

export const VIEW_ALL_CHIP = {
  id: '__view_all__',
  isViewAll: true,
  name: 'View All',
  labelKey: 'view_all',
  icon: 'grid-outline',
};

const getCharWidth = (ch, scale = 1) => {
  const code = ch.charCodeAt(0);
  if (code >= 0x0900 && code <= 0x0DFF) return 5.8 * scale;
  if ('MWmw'.includes(ch)) return 7.2 * scale;
  if ('ijl., \'!:-;/()'.includes(ch)) return 2.8 * scale;
  if (ch >= 'A' && ch <= 'Z') return 5.8 * scale;
  return 4.9 * scale;
};

export const estimateChipWidth = (cat, currentLang, t, screenW) => {
  const isViewAll = cat.isViewAll || cat.id === '__view_all__';
  const label = isViewAll ? (t('view_all') || 'View All') : getCategoryLabel(cat, currentLang, t);
  const hasIcon = Boolean(isViewAll || cat.icon);
  const scale = Math.max((screenW || 390) / 390, 0.85);

  let charSum = 0;
  for (let i = 0; i < label.length; i++) {
    charSum += getCharWidth(label[i], scale);
  }

  const iconExtra = hasIcon ? (15 * scale) : 0;
  const paddingBorder = 16.2 * scale;
  return Math.ceil(iconExtra + paddingBorder + charSum);
};

export const packCategories = (categoriesList, currentLang, availableWidth, activeCatId, t, screenW) => {
  if (!categoriesList || categoriesList.length === 0) return [];

  const GAP = 4.5;
  const viewAllWidth = estimateChipWidth(VIEW_ALL_CHIP, currentLang, t, screenW);
  const maxLineWidth = Math.max(availableWidth - 2, 200);

  // Helper to pack categories up to maxLines (2 or 3)
  const tryPack = (maxLines, reserveForViewAll) => {
    let unplaced = [...categoriesList];
    // Ensure active category is prioritized in visible rows
    if (activeCatId && activeCatId !== 'special' && activeCatId !== '__view_all__') {
      const activeIdx = unplaced.findIndex((c) => c.id === activeCatId || c.slug === activeCatId);
      if (activeIdx > 4) {
        const [activeItem] = unplaced.splice(activeIdx, 1);
        unplaced.splice(1, 0, activeItem);
      }
    }

    const lines = [];
    for (let l = 0; l < maxLines; l++) lines.push([]);

    for (let lineIdx = 0; lineIdx < maxLines; lineIdx++) {
      let curW = 0;
      const isLast = lineIdx === maxLines - 1;
      const limit = (isLast && reserveForViewAll)
        ? Math.max(maxLineWidth - GAP - viewAllWidth, 60)
        : maxLineWidth;

      let i = 0;
      while (i < unplaced.length) {
        const cat = unplaced[i];
        const catWidth = estimateChipWidth(cat, currentLang, t, screenW);
        const addedWidth = lines[lineIdx].length === 0 ? catWidth : curW + GAP + catWidth;

        if (addedWidth <= limit) {
          lines[lineIdx].push(cat);
          curW = addedWidth;
          unplaced.splice(i, 1);
        } else {
          // If next category cannot fit, check if any subsequent smaller category can fit into the remaining gap
          let foundSmaller = false;
          for (let j = i + 1; j < unplaced.length; j++) {
            const smallerCat = unplaced[j];
            const smallerWidth = estimateChipWidth(smallerCat, currentLang, t, screenW);
            const addedSmaller = curW + GAP + smallerWidth;
            if (addedSmaller <= limit) {
              lines[lineIdx].push(smallerCat);
              curW = addedSmaller;
              unplaced.splice(j, 1);
              foundSmaller = true;
              break;
            }
          }
          if (!foundSmaller) {
            // Cannot fit any more chips on this line
            break;
          }
        }
      }
    }

    return { lines: lines.filter((l) => l.length > 0), unplaced };
  };

  // 1. If ALL categories fit cleanly in 2 lines, only then use 2 lines
  const twoLinesAttempt = tryPack(2, false);
  if (twoLinesAttempt.unplaced.length === 0) {
    return twoLinesAttempt.lines;
  }

  // 2. Otherwise, use 3 lines. Check if all categories fit in 3 lines without View All
  const threeLinesNoViewAll = tryPack(3, false);
  if (threeLinesNoViewAll.unplaced.length === 0) {
    return threeLinesNoViewAll.lines;
  }

  // 3. Otherwise, use 3 lines with View All at the end of line 3
  const threeLinesWithViewAll = tryPack(3, true);
  const lastLineIdx = threeLinesWithViewAll.lines.length - 1;
  if (lastLineIdx >= 0) {
    if (!threeLinesWithViewAll.lines[lastLineIdx].some((c) => c.isViewAll || c.id === '__view_all__')) {
      threeLinesWithViewAll.lines[lastLineIdx].push(VIEW_ALL_CHIP);
    }
  }

  return threeLinesWithViewAll.lines;
};

export const packThreeLinesWithViewAll = (categoriesList, currentLang, availableWidth, activeCatId, t, screenW) =>
  packCategories(categoriesList, currentLang, availableWidth, activeCatId, t, screenW);

const ReelMediaCard = React.memo(function ReelMediaCard({
  item,
  cardWidth,
  cardHeight,
  shouldPlayMedia,
  isFeedMuted,
}) {
  const contentUri = item.contentUrl || item.mediaUrl;
  const isVideo = item.mediaType === 'video';
  const [mediaReady, setMediaReady] = useState(false);

  useEffect(() => {
    setMediaReady(false);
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
        borderRadius: 14,
      }}
    >
      {/* Show Skeleton loading until template content is ready, NOT the thumbnail */}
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
            borderRadius={14}
            style={{ backgroundColor: '#E2E8F0' }}
          />
        </View>
      ) : null}

      {isVideo ? (
        <AppVideo
          source={{ uri: contentUri }}
          style={{ width: cardWidth, height: cardHeight, position: 'absolute', top: 0, left: 0 }}
          resizeMode={ResizeMode.STRETCH}
          shouldPlay={shouldPlayMedia}
          isLooping
          isMuted={isFeedMuted}
          onReadyForDisplay={() => setMediaReady(true)}
          onLoad={() => setMediaReady(true)}
        />
      ) : (
        <Image
          source={{ uri: contentUri }}
          style={{ width: cardWidth, height: cardHeight, position: 'absolute', top: 0, left: 0 }}
          resizeMode="stretch"
          onLoad={() => setMediaReady(true)}
        />
      )}
    </View>
  );
});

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

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const user = useAuthStore((s) => s.user);
  const storeUserPhotoUri = useCreationStore((s) => s.userPhotoUri || s.defaultUserPhotoUri);
  const storeUserNameText = useCreationStore((s) => s.userNameText || s.defaultUserNameText);

  const displayName = user?.name || user?.fullName || storeUserNameText || 'Uika';
  const hasValidUserPhoto = Boolean(user?.profilePhoto && user.profilePhoto.trim() !== '');
  const displayPhoto = user ? (hasValidUserPhoto ? user.profilePhoto.trim() : null) : (storeUserPhotoUri || null);

  // Header Greeting: Show first name only; ellipsis (...) is applied dynamically by Text ellipsizeMode only if it overflows
  const greetingName = useMemo(() => {
    if (!displayName) return 'User';
    const trimmed = displayName.trim();
    const parts = trimmed.split(/\s+/);
    return parts[0] || trimmed || 'User';
  }, [displayName]);

  const [actionLoading, setActionLoading] = useState(null); // { type: 'download' | 'share', id: string }
  const userPhotoUploadCache = useRef(new Map());

  const [activeCategory, setActiveCategory] = useState('');
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [rawCategories, setRawCategories] = useState([]);
  const [categoryRows, setCategoryRows] = useState([]);

  const [showAllCategoriesModal, setShowAllCategoriesModal] = useState(false);
  const [showDownloadShareModal, setShowDownloadShareModal] = useState(false);
  const [modalActionType, setModalActionType] = useState('download'); // 'download' | 'share'
  const [modalLoadingOption, setModalLoadingOption] = useState(null); // 'personalized' | 'clean' | null
  const [modalTargetItem, setModalTargetItem] = useState(null);
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentReelIndex, setCurrentReelIndex] = useState(0);
  const [selectedFrames, setSelectedFrames] = useState({});
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFeedMuted, setIsFeedMuted] = useState(false);
  const [activeReelPlaybackReady, setActiveReelPlaybackReady] = useState(false);

  // Fetch admin-configured categories dynamically from backend (no hardcoding)
  useEffect(() => {
    setLoadingCategories(true);
    API.get('/categories', { params: { active: true } })
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          const cats = res.data.data;
          cats.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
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
          if (!activeCategory && formatted.length > 0) {
            setActiveCategory(formatted[0].id);
          }
        }
      })
      .catch((err) => {
        console.log('Error fetching categories for HomeScreen:', err?.message);
      })
      .finally(() => {
        setLoadingCategories(false);
      });
  }, []);

  // Dynamically pack categories: 3 lines (or 2 lines if all categories fit), with tight packing and zero empty space
  useEffect(() => {
    if (rawCategories && rawCategories.length > 0) {
      const screenW = windowWidth || Dimensions.get('window').width;
      // paddingHorizontal: 10 on each side (20px total)
      const availWidth = Math.floor(screenW - 20);
      const packed = packCategories(rawCategories, i18n.language, availWidth, activeCategory, t, screenW);
      setCategoryRows(packed);
    } else {
      setCategoryRows([]);
    }
  }, [rawCategories, i18n.language, windowWidth, activeCategory, t]);

  // Synchronize playback: hold playback at frame 0 for a brief 350ms so background, footer, name & avatar all mount together before motion starts
  useEffect(() => {
    setActiveReelPlaybackReady(false);
    const timer = setTimeout(() => {
      setActiveReelPlaybackReady(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [currentReelIndex, activeCategory]);
  const [toastMessage, setToastMessage] = useState(null);
  const [toastKey, setToastKey] = useState(0);
  const [framesList, setFramesList] = useState(FRAME_OPTIONS);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [paidConfirmState, setPaidConfirmState] = useState(null); // { item, action: 'download' | 'share' }
  const [payingForTemplate, setPayingForTemplate] = useState(false);
  const [posterPlayPrice, setPosterPlayPrice] = useState(null);
  const [unlockedIds, setUnlockedIds] = useState(new Set());

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let isMounted = true;
    fetchPlayProducts([POSTER_UNLOCK_SKU], 'in-app').then((products) => {
      if (isMounted && products?.[POSTER_UNLOCK_SKU]?.displayPrice) {
        setPosterPlayPrice(products[POSTER_UNLOCK_SKU].displayPrice);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Load and sync purchased templates for lifetime access
  useEffect(() => {
    let isMounted = true;
    const syncPurchased = async () => {
      const ids = new Set();
      // 1. From current user object
      if (user?.purchasedTemplates && Array.isArray(user.purchasedTemplates)) {
        user.purchasedTemplates.forEach((p) => {
          const id = typeof p === 'object' ? String(p._id || p.id || '') : String(p || '');
          if (id) ids.add(id);
        });
      }
      // 2. From AsyncStorage backup
      try {
        const stored = await getStorageItemWithFallback(AsyncStorage, 'unlocked_templates');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            parsed.forEach((id) => id && ids.add(String(id)));
          }
        }
      } catch (e) {}

      if (isMounted && ids.size > 0) {
        setUnlockedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        });
      }
    };
    syncPurchased();
    return () => {
      isMounted = false;
    };
  }, [user?.purchasedTemplates]);

  const isTemplateUnlocked = useCallback(
    (target) => {
      if (!target) return false;
      const id = String(target.id || target._id || '');
      if (!id) return false;
      if (target.accessType === 'free') return true;
      if (checkHasActiveSubscription(user)) return true;
      if (unlockedIds.has(id)) return true;
      if (target.isPurchased || target.rawTemplate?.isPurchased) return true;
      if (user?.purchasedTemplates && Array.isArray(user.purchasedTemplates)) {
        const hasIt = user.purchasedTemplates.some((p) => {
          const pId = typeof p === 'object' ? String(p._id || p.id || '') : String(p || '');
          return pId === id;
        });
        if (hasIt) return true;
      }
      return false;
    },
    [user, unlockedIds]
  );
  const viewedReelIds = useRef(new Set());

  const flatListRef = useRef(null);
  const [contentAreaHeight, setContentAreaHeight] = useState(0);

  // Responsive calculations so card + action row + frame selector fit within the visible viewport on all screens
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const fallbackHeight = Math.max(360, windowHeight - insets.top - insets.bottom - 198);
  const availHeight = contentAreaHeight > 0 ? contentAreaHeight : fallbackHeight;

  // Space reserved for controls below the card:
  // actionRow (38) + frameSelector (44) + bottom clearance (~36)
  const reservedControlsHeight = 118;

  // Template covers almost full screen width with subtle side padding (10-12px on each side)
  const cardWidth = Math.min(Math.floor(windowWidth * 0.94), windowWidth - 20);
  const cardHeight = Math.max(260, Math.floor(availHeight - reservedControlsHeight));

  // Controls (Action buttons + frame selector) span cleanly matching the card width
  const controlsWidth = cardWidth;

  const getSubscriptionLabel = () => {
    const isVip = checkHasActiveSubscription(user);
    if (!isVip) {
      return t('pro_badge') || 'PRO';
    }
    const plan = user.subscriptionPlan;
    if (plan === '7days') return '7D VIP';
    if (plan === '30days') return '30D VIP';
    if (plan === '1year' || plan === 'annual') return '1Y VIP';
    return t('vip') || 'VIP';
  };

  // Animated bouncing down movement for scroll indicator arrows
  const arrowBounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const bounceAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowBounce, {
          toValue: 6,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(arrowBounce, {
          toValue: 0,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    bounceAnim.start();
    return () => bounceAnim.stop();
  }, [arrowBounce]);

  // Fetch backend templates
  // Fetch backend templates
  useEffect(() => {
    API.get('/templates', { params: { limit: 100, sort: 'trending' } })
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          const apiReels = res.data.data.map((item, idx) => {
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
        }
      })
      .catch((err) => {
        console.log('Error fetching templates:', err?.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  // Filter reels based on active category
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

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastKey((k) => k + 1);
  };

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems && viewableItems.length > 0 && typeof viewableItems[0].index === 'number') {
      setCurrentReelIndex(viewableItems[0].index);
    }
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  // View tracking for templates displayed in the feed
  const recordReelView = useCallback((templateId) => {
    if (!templateId || viewedReelIds.current.has(templateId)) return;
    if (String(templateId).startsWith('durga_')) return;
    viewedReelIds.current.add(templateId);
    API.post(`/templates/${templateId}/view`).catch(() => {});
  }, []);

  useEffect(() => {
    if (displayReels && displayReels[currentReelIndex]) {
      recordReelView(displayReels[currentReelIndex].id);
    }
  }, [currentReelIndex, displayReels, recordReelView]);

  const handleNextReel = (currentIndex) => {
    const targetIdx = typeof currentIndex === 'number' ? currentIndex + 1 : currentReelIndex + 1;
    if (targetIdx < displayReels.length) {
      hapticImpact(Haptics.ImpactFeedbackStyle.Light);
      flatListRef.current?.scrollToIndex({
        index: targetIdx,
        animated: true,
      });
      setCurrentReelIndex(targetIdx);
    }
  };

  const handleCategoryPress = (chip) => {
    hapticTap();
    if (!chip) return;
    if (chip.isViewAll || chip.id === '__view_all__') {
      setShowAllCategoriesModal(true);
      return;
    }
    const catId = typeof chip === 'string' ? chip : chip.id;
    setActiveCategory(catId);
    setCurrentReelIndex(0);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const handleTogglePlay = () => {
    hapticTap();
    setIsPlaying((prev) => !prev);
  };

  const executeDownload = async (target, withPersonalization = true) => {
    const mediaSource = target?.mediaUrl;
    if (!mediaSource) {
      showToast(t('download_saved_msg') || 'Status saved successfully!');
      return;
    }

    setActionLoading({ type: 'download', id: target.id });

    try {
      const templateFooters = (target.footers && target.footers.length > 0)
        ? target.footers
        : (target.rawTemplate?.footers || []);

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
      let remoteUserPhoto = withPersonalization ? displayPhoto : null;
      const hasPersonalization = withPersonalization && (Boolean(targetDisplayName) || Boolean(displayPhoto) || (targetFrame && targetFrame !== 'none'));

      let resolved = resolveMediaUrl(mediaSource);
      let isVideo = target.mediaType === 'video' || (typeof resolved === 'string' && Boolean(resolved.match(/\.(mp4|webm|mov)(\?.*)?$/i)));

      // Fast-Path: Check if matching creation is already downloaded locally on device
      const existingDownloaded = (useCreationStore.getState().downloadedCreations || []).find((c) =>
        (c.templateId === target.id || c.id === target.id) &&
        Boolean(c.localUri) &&
        (!withPersonalization || (
          (c.userNameText || '') === (targetDisplayName || '') &&
          (c.selectedFrame || 'none') === (targetFrame || 'none')
        ))
      );

      if (existingDownloaded?.localUri) {
        try {
          const fileInfo = await FileSystem.getInfoAsync(existingDownloaded.localUri);
          if (fileInfo.exists && fileInfo.size > 0) {
            let savedToGallery = false;
            try {
              const { status } = await MediaLibrary.requestPermissionsAsync(true);
              if (status === 'granted') {
                await MediaLibrary.createAssetAsync(existingDownloaded.localUri);
                savedToGallery = true;
              }
            } catch (mediaErr) {}

            if (target.id && !String(target.id).startsWith('durga_')) {
              API.post(`/templates/${target.id}/use`, { action: 'download' }).catch(() => {});
            }

            showToast(savedToGallery ? (t('download_saved_msg') || 'Status saved to gallery!') : 'Status downloaded!');
            return;
          }
        } catch (checkErr) {}
      }

      if (hasPersonalization && displayPhoto && !displayPhoto.startsWith('http://') && !displayPhoto.startsWith('https://')) {
        const cached = userPhotoUploadCache.current?.get(displayPhoto);
        if (cached) {
          remoteUserPhoto = cached;
        } else {
          try {
            const uploaded = await uploadUserMedia(displayPhoto, 'user-creations');
            if (uploaded && (uploaded.startsWith('http://') || uploaded.startsWith('https://'))) {
              remoteUserPhoto = uploaded;
              userPhotoUploadCache.current?.set(displayPhoto, uploaded);
            } else {
              const b64 = await FileSystem.readAsStringAsync(displayPhoto, { encoding: FileSystem.EncodingType?.Base64 || 'base64' });
              if (b64) remoteUserPhoto = `data:image/jpeg;base64,${b64}`;
            }
          } catch (uploadErr) {
            console.warn('Could not upload user photo:', uploadErr);
            try {
              const b64 = await FileSystem.readAsStringAsync(displayPhoto, { encoding: FileSystem.EncodingType?.Base64 || 'base64' });
              if (b64) remoteUserPhoto = `data:image/jpeg;base64,${b64}`;
            } catch (b64Err) {}
          }
        }
      }

      // Request server-side personalized render only when personalization is applied
      if (hasPersonalization && target.id && !String(target.id).startsWith('durga_')) {
        try {
          const res = await API.post(`/creations/${target.id}/download`, {
            userNameText: targetDisplayName,
            userPhotoUri: remoteUserPhoto,
            selectedFooter: footerPayload,
            withPersonalization: true,
            customizationState: {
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
            if (typeof res.data.data.isVideo === 'boolean') {
              isVideo = res.data.data.isVideo;
            }
          }
        } catch (errApi) {
          console.warn('Personalized download endpoint notice:', errApi?.message);
        }
      }

      const ext = isVideo ? 'mp4' : 'jpg';
      let targetUri = resolved;

      if (resolved && (resolved.startsWith('http://') || resolved.startsWith('https://'))) {
        const fileUri = `${FileSystem.documentDirectory}${BRAND.filePrefix}${Date.now()}.${ext}`;
        const downloadSourceUrl = resolveMediaUrl(resolved);
        const downloaded = await FileSystem.downloadAsync(downloadSourceUrl, fileUri);
        targetUri = downloaded.uri;
      }

      // Save directly to user's device photo gallery
      let savedToGallery = false;
      try {
        const { status } = await MediaLibrary.requestPermissionsAsync(true);
        if (status === 'granted') {
          await MediaLibrary.createAssetAsync(targetUri);
          savedToGallery = true;
        }
      } catch (mediaErr) {
        console.warn('MediaLibrary notice:', mediaErr?.message);
      }

      // Add to Downloads store so it appears in the Downloads tab
      const creationItem = {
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
        mediaType: target.mediaType || (isVideo ? 'video' : 'image'),
        editedText: targetDisplayName,
        userNameText: targetDisplayName,
        userPhotoUri: remoteUserPhoto || null,
        selectedFrame: withPersonalization && targetFrame !== 'none' ? targetFrame : null,
        activeTemplate: target.rawTemplate || target,
        template: target.rawTemplate || target,
        footers: target.footers || [],
        selectedFooter: withPersonalization ? activeCustomFooter : null,
        canvasConfig: target.canvasConfig || null,
        createdAt: new Date().toISOString(),
        downloadedAt: new Date().toISOString(),
        isPaid: target.isPaid,
        price: target.price,
      };
      useCreationStore.getState().addDownloadedCreation(creationItem);

      // Record usage on backend in background (non-blocking for instant responsiveness)
      if (target.id && !String(target.id).startsWith('durga_')) {
        API.post(`/templates/${target.id}/use`, { action: 'download' }).catch(() => {});
        if (user) {
          API.post('/creations/save-download', {
            templateId: target.id,
            imageUrl: resolved,
            editedText: targetDisplayName,
            editedPhoto: remoteUserPhoto || '',
            customizationState: {
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto || null,
              selectedFrame: targetFrame,
              footers: target.footers || [],
              canvasConfig: target.canvasConfig || null,
              selectedFooter: activeCustomFooter,
            },
          }).catch(() => {});
        }
      }

      showToast(savedToGallery ? (t('download_saved_msg') || 'Status saved to gallery!') : 'Status downloaded!');
    } catch (err) {
      console.warn('Home download error:', err);
      showToast(t('download_saved_msg') || 'Status saved successfully!');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDownload = async (reelItem) => {
    if (actionLoading || modalLoadingOption) return;
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    const target = reelItem || activeReel;
    if (!target) return;

    // Check if paid template and not yet unlocked for lifetime
    if (target.isPaid && !isTemplateUnlocked(target)) {
      // Show confirmation popup for the money required
      setPaidConfirmState({ item: target, action: 'download' });
      return;
    }

    setModalTargetItem(target);
    setModalActionType('download');
    setShowDownloadShareModal(true);
  };

  const executeShare = async (target, withPersonalization = true) => {
    const mediaSource = target?.mediaUrl;
    if (!mediaSource) {
      try {
        await Share.share({
          message: `${target?.title || 'Happy Durga Puja'} - Created on ${BRAND.name}! Check out trending AI statuses.`,
        });
      } catch (e) {}
      return;
    }

    setActionLoading({ type: 'share', id: target.id });

    try {
      const templateFooters = (target.footers && target.footers.length > 0)
        ? target.footers
        : (target.rawTemplate?.footers || []);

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
      let remoteUserPhoto = withPersonalization ? displayPhoto : null;
      const hasPersonalization = withPersonalization && (Boolean(targetDisplayName) || Boolean(displayPhoto) || (targetFrame && targetFrame !== 'none'));

      let resolved = resolveMediaUrl(mediaSource);
      let isVideo = target.mediaType === 'video' || (typeof resolved === 'string' && Boolean(resolved.match(/\.(mp4|webm|mov)(\?.*)?$/i)));

      // Fast-Path: Check if matching creation is already downloaded locally on device
      const existingDownloaded = (useCreationStore.getState().downloadedCreations || []).find((c) =>
        (c.templateId === target.id || c.id === target.id) &&
        Boolean(c.localUri) &&
        (!withPersonalization || (
          (c.userNameText || '') === (targetDisplayName || '') &&
          (c.selectedFrame || 'none') === (targetFrame || 'none')
        ))
      );

      if (existingDownloaded?.localUri) {
        try {
          const fileInfo = await FileSystem.getInfoAsync(existingDownloaded.localUri);
          if (fileInfo.exists && fileInfo.size > 0) {
            const ext = isVideo ? 'mp4' : 'jpg';
            const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
            if (await Sharing.isAvailableAsync()) {
              await Sharing.shareAsync(existingDownloaded.localUri, {
                mimeType,
                dialogTitle: `${target?.title || `${BRAND.name} Status`}`,
              });
            } else {
              await Share.share({
                message: `${target?.title || 'Happy Durga Puja'} - Created on ${BRAND.name}! Check out trending AI statuses.`,
              });
            }

            if (target.id && !String(target.id).startsWith('durga_')) {
              API.post(`/templates/${target.id}/use`, { action: 'share' }).catch(() => {});
            }

            return;
          }
        } catch (checkErr) {}
      }

      if (hasPersonalization && displayPhoto && !displayPhoto.startsWith('http://') && !displayPhoto.startsWith('https://')) {
        const cached = userPhotoUploadCache.current?.get(displayPhoto);
        if (cached) {
          remoteUserPhoto = cached;
        } else {
          try {
            const uploaded = await uploadUserMedia(displayPhoto, 'user-creations');
            if (uploaded && (uploaded.startsWith('http://') || uploaded.startsWith('https://'))) {
              remoteUserPhoto = uploaded;
              userPhotoUploadCache.current?.set(displayPhoto, uploaded);
            } else {
              const b64 = await FileSystem.readAsStringAsync(displayPhoto, { encoding: FileSystem.EncodingType?.Base64 || 'base64' });
              if (b64) remoteUserPhoto = `data:image/jpeg;base64,${b64}`;
            }
          } catch (uploadErr) {
            console.warn('Could not upload user photo:', uploadErr);
            try {
              const b64 = await FileSystem.readAsStringAsync(displayPhoto, { encoding: FileSystem.EncodingType?.Base64 || 'base64' });
              if (b64) remoteUserPhoto = `data:image/jpeg;base64,${b64}`;
            } catch (b64Err) {}
          }
        }
      }

      // Request server-side personalized render only when personalization is applied
      if (hasPersonalization && target.id && !String(target.id).startsWith('durga_')) {
        try {
          const res = await API.post(`/creations/${target.id}/download`, {
            userNameText: targetDisplayName,
            userPhotoUri: remoteUserPhoto,
            selectedFooter: footerPayload,
            withPersonalization: true,
            customizationState: {
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto,
              selectedFrame: targetFrame,
              footers: templateFooters,
              canvasConfig: target.canvasConfig || null,
              selectedFooter: footerPayload,
            },
          }, { timeout: 120000 });
          const link = res.data?.data?.downloadUrl || res.data?.data?.shareUrl;
          if (link) {
            resolved = link;
            if (typeof res.data?.data?.isVideo === 'boolean') {
              isVideo = res.data.data.isVideo;
            }
          }
        } catch (errApi) {
          console.warn('Personalized share /download endpoint notice:', errApi?.message);
          try {
            const fallbackRes = await API.post(`/creations/${target.id}/share`, {
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto,
              selectedFooter: footerPayload,
              withPersonalization: true,
              customizationState: {
                userNameText: targetDisplayName,
                userPhotoUri: remoteUserPhoto,
                selectedFrame: targetFrame,
                footers: templateFooters,
                canvasConfig: target.canvasConfig || null,
                selectedFooter: footerPayload,
              },
            }, { timeout: 30000 });
            const link = fallbackRes.data?.data?.shareUrl || fallbackRes.data?.data?.downloadUrl;
            if (link) {
              resolved = link;
              if (typeof fallbackRes.data?.data?.isVideo === 'boolean') {
                isVideo = fallbackRes.data.data.isVideo;
              }
            }
          } catch (fallbackErr) {}
        }
      }

      const ext = isVideo ? 'mp4' : 'jpg';
      const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
      let shareUri = resolved;

      if (resolved && (resolved.startsWith('http://') || resolved.startsWith('https://'))) {
        try {
          const proxyResolved = resolveMediaUrl(resolved);
          const fileUri = `${FileSystem.documentDirectory}${BRAND.filePrefix}${Date.now()}.${ext}`;
          const downloaded = await FileSystem.downloadAsync(proxyResolved, fileUri);
          shareUri = downloaded.uri;
        } catch (shareDlErr) {
          console.warn('[Share] File download notice:', shareDlErr.message);
        }
      }

      // Save creation to Downloads store and backend as user shares
      const creationItem = {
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
        mediaType: target.mediaType || (isVideo ? 'video' : 'image'),
        editedText: targetDisplayName,
        userNameText: targetDisplayName,
        userPhotoUri: remoteUserPhoto || null,
        selectedFrame: withPersonalization && targetFrame !== 'none' ? targetFrame : null,
        activeTemplate: target.rawTemplate || target,
        template: target.rawTemplate || target,
        footers: target.footers || [],
        selectedFooter: withPersonalization ? activeCustomFooter : null,
        canvasConfig: target.canvasConfig || null,
        createdAt: new Date().toISOString(),
        downloadedAt: new Date().toISOString(),
        isPaid: target.isPaid,
        price: target.price,
      };
      useCreationStore.getState().addDownloadedCreation(creationItem);

      // Record use on backend in background (non-blocking for immediate OS share dialog)
      if (target.id && !String(target.id).startsWith('durga_')) {
        API.post(`/templates/${target.id}/use`, { action: 'share' }).catch(() => {});
        if (user) {
          API.post('/creations/save-download', {
            templateId: target.id,
            imageUrl: resolved,
            editedText: targetDisplayName,
            editedPhoto: remoteUserPhoto || '',
            customizationState: {
              userNameText: targetDisplayName,
              userPhotoUri: remoteUserPhoto || null,
              selectedFrame: targetFrame,
              footers: target.footers || [],
              canvasConfig: target.canvasConfig || null,
              selectedFooter: activeCustomFooter,
            },
          }).catch(() => {});
        }
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(shareUri, {
          mimeType,
          dialogTitle: `${target?.title || `${BRAND.name} Status`}`,
        });
      } else {
        await Share.share({
          message: `${target?.title || 'Happy Durga Puja'} - Created on ${BRAND.name}! Check out trending AI statuses.`,
        });
      }
    } catch (e) {
      console.warn('Share error:', e);
      try {
        await Share.share({
          message: `${target?.title || 'Happy Durga Puja'} - Created on ${BRAND.name}! Check out trending AI statuses.`,
        });
      } catch (err) {}
    } finally {
      setActionLoading(null);
    }
  };

  const handleShare = async (reelItem) => {
    if (actionLoading || modalLoadingOption) return;
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    const target = reelItem || activeReel;
    if (!target) return;

    // Check if paid template and not yet unlocked for lifetime
    if (target.isPaid && !isTemplateUnlocked(target)) {
      // Show confirmation popup for the money required
      setPaidConfirmState({ item: target, action: 'share' });
      return;
    }

    setModalTargetItem(target);
    setModalActionType('share');
    setShowDownloadShareModal(true);
  };

  const handleConfirmPaidAction = async () => {
    if (!paidConfirmState?.item) return;
    const { item, action } = paidConfirmState;

    if (!user) {
      setPaidConfirmState(null);
      showToast(t('login_required_to_purchase'));
      router.push('/login');
      return;
    }

    setPayingForTemplate(true);
    try {
      const { backendResult } = await purchaseGooglePlayProduct({
        sku: POSTER_UNLOCK_SKU,
        isConsumable: true,
        preferredType: 'in-app',
        userId: user?._id,
        context: { templateId: item.id },
        verifyWithBackend: async (googlePlay) => {
          const res = await API.post('/payments/create', {
            templateId: item.id,
            googlePlay,
          });
          if (!res.data?.success) {
            throw new Error(res.data?.message || 'Payment verification failed');
          }
          return res.data;
        },
      });

      if (backendResult?.success) {
        hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
        const targetId = String(item.id);
        setUnlockedIds((prev) => {
          const next = new Set(prev).add(targetId);
          AsyncStorage.setItem(STORAGE_KEYS.UNLOCKED_TEMPLATES, JSON.stringify([...next])).catch(() => {});
          return next;
        });
        useAuthStore.getState().addPurchasedTemplate(targetId);
        setPaidConfirmState(null);
        showToast(t('payment_successful'));

        if (action === 'share') {
          setModalTargetItem(item);
          setModalActionType('share');
          setShowDownloadShareModal(true);
        } else {
          setModalTargetItem(item);
          setModalActionType('download');
          setShowDownloadShareModal(true);
        }
      }
    } catch (err) {
      if (isUserCancelledPlayError(err)) {
        showToast(t('play_purchase_cancelled', { defaultValue: 'Purchase cancelled.' }));
        return;
      }
      console.warn('Payment error:', err);
      showToast(formatPlayBillingError(err, t));
    } finally {
      setPayingForTemplate(false);
    }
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

  const handleEdit = () => {
    hapticTap();
    router.push('/edit-profile');
  };

  const handleChangeLanguage = async (code) => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    await i18n.changeLanguage(code);
    await AsyncStorage.setItem(STORAGE_KEYS.USER_LANGUAGE, code);
    setShowLanguageModal(false);
    showToast(t('language_updated'));
  };

  // Render individual template card page
  const renderReelItem = ({ item, index }) => {
    const hasNext = index < displayReels.length - 1;
    const isCurrentActive = index === currentReelIndex;
    const templateFooters = Array.isArray(item.footers) ? item.footers : [];
    const defaultFrameId = templateFooters.length > 0 ? getFooterKey(templateFooters[0], 0) : 'none';
    const itemFrameId = selectedFrames[item.id] !== undefined
      ? selectedFrames[item.id]
      : (item.defaultFrame ? getFooterKey({ id: item.defaultFrame }, 0) : defaultFrameId);
    const selectedCustomFooter = resolveSelectedFooter(templateFooters, itemFrameId);
    const shouldPlayMedia = isPlaying && isCurrentActive && activeReelPlaybackReady;

    return (
      <View style={[styles.pageContainer, { height: availHeight }]}>
        {/* Template Media Card Container */}
        <View style={styles.cardRowWrapper}>
          <View style={[styles.reelCard, { width: cardWidth, height: cardHeight, borderRadius: 14 }]}>
            {/* Background Media: shows real template content or skeleton loading, never thumbnail */}
            <ReelMediaCard
              item={item}
              cardWidth={cardWidth}
              cardHeight={cardHeight}
              shouldPlayMedia={shouldPlayMedia}
              isFeedMuted={isFeedMuted}
            />

            {/* Custom Footer Overlay Layer: Directly visible on the main template content */}
            {(() => {
              if (!selectedCustomFooter || itemFrameId === 'none') return null;

              const footerAsset = selectedCustomFooter.videoAsset || selectedCustomFooter.asset || selectedCustomFooter.imageUrl || '';
              if (!footerAsset) return null;

              const isVideoAsset = Boolean(
                footerAsset && (
                  selectedCustomFooter.type === 'video' ||
                  footerAsset.endsWith('.mp4') ||
                  footerAsset.endsWith('.webm') ||
                  footerAsset.includes('.mp4?') ||
                  footerAsset.includes('/video/')
                )
              );

              const footerUri = resolveMediaUrl(footerAsset);
              if (!footerUri) return null;

              const parseNorm = (val) => {
                if (typeof val !== 'number' || isNaN(val)) return null;
                return val > 3 ? val / 100 : val;
              };

              const heightVal = selectedCustomFooter.height !== undefined
                ? parseNorm(selectedCustomFooter.height)
                : (typeof selectedCustomFooter.heightPercent === 'number' ? selectedCustomFooter.heightPercent / 100 : null);
              const heightNorm = heightVal !== null ? heightVal : 0.4;

              const widthVal = selectedCustomFooter.width !== undefined
                ? parseNorm(selectedCustomFooter.width)
                : 1.0;
              const widthNorm = widthVal !== null ? widthVal : 1.0;

              const xNorm = selectedCustomFooter.x !== undefined
                ? (parseNorm(selectedCustomFooter.x) ?? 0.5)
                : 0.5;

              const yNorm = selectedCustomFooter.y !== undefined
                ? (parseNorm(selectedCustomFooter.y) ?? (1 - heightNorm / 2))
                : (1 - heightNorm / 2);

              const isFullOverlay = heightNorm >= 0.75 || (typeof selectedCustomFooter.heightPercent === 'number' && selectedCustomFooter.heightPercent >= 75);

              // In the app UI, stretch the footer so it covers the width of the template
              const fWidth = cardWidth;
              const fLeft = 0;
              const fHeight = isFullOverlay ? cardHeight : Math.round(heightNorm * cardHeight);
              let fTop = isFullOverlay ? 0 : Math.round(yNorm * cardHeight - fHeight / 2);

              if (!isFullOverlay) {
                if (fTop + fHeight > cardHeight) fTop = cardHeight - fHeight;
                if (fTop < 0) fTop = 0;
              }

              const fitMode = 'stretch';
              const videoResizeMode = ResizeMode.STRETCH;

              return (
                <View
                  style={{
                    position: 'absolute',
                    left: fLeft,
                    top: fTop,
                    width: fWidth,
                    height: fHeight,
                    overflow: 'hidden',
                    justifyContent: 'center',
                    alignItems: 'center',
                    zIndex: selectedCustomFooter.zIndex || 10,
                    elevation: 12,
                  }}
                  pointerEvents="none"
                >
                  {isVideoAsset ? (
                    <AppVideo
                      key={`footer_${selectedCustomFooter.id || 'curr'}_${item.id}`}
                      source={{ uri: footerUri }}
                      style={{ width: fWidth, height: fHeight }}
                      resizeMode={videoResizeMode}
                      shouldPlay={shouldPlayMedia}
                      isLooping
                      isMuted
                    />
                  ) : (
                    <Image
                      source={{ uri: footerUri }}
                      style={{ width: fWidth, height: fHeight }}
                      resizeMode={fitMode}
                    />
                  )}
                </View>
              );
            })()}

            {/* Personalized Canvas Layers and/or Frame Overlay */}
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

            {/* Play/Pause Button - ONLY for Video */}
            {item.mediaType === 'video' ? (
              <PressableScale
                onPress={handleTogglePlay}
                scaleTo={0.92}
                style={styles.playPauseBtn}
                contentStyle={styles.iconCenter}
              >
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={fontScale(18)}
                  color="#FFFFFF"
                />
              </PressableScale>
            ) : null}

            {/* Sound Mute/Unmute Button - ONLY for Video */}
            {item.mediaType === 'video' ? (
              <PressableScale
                onPress={() => {
                  hapticTap();
                  setIsFeedMuted((prev) => !prev);
                }}
                scaleTo={0.92}
                style={styles.soundToggleBtn}
                contentStyle={styles.iconCenter}
                accessibilityLabel={isFeedMuted ? t('sound_unmute', { defaultValue: 'Turn Sound On' }) : t('sound_mute', { defaultValue: 'Mute Sound' })}
              >
                <Ionicons
                  name={isFeedMuted ? 'volume-mute' : 'volume-high'}
                  size={fontScale(17)}
                  color="#FFFFFF"
                />
              </PressableScale>
            ) : null}
          </View>
        </View>

        {/* 3 Action Buttons Row: Download, Share, Edit */}
        <View style={[styles.actionRow, { width: controlsWidth }]}>
          {/* Download Button */}
          <PressableScale
            onPress={() => !actionLoading && handleDownload(item)}
            scaleTo={0.95}
            disabled={Boolean(actionLoading)}
            style={[
              styles.downloadActionBtn,
              actionLoading?.id === item.id && actionLoading?.type === 'download' && { opacity: 0.85 },
            ]}
            contentStyle={styles.actionBtnContent}
          >
            {actionLoading?.id === item.id && actionLoading?.type === 'download' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="download-outline" size={fontScale(16)} color="#FFFFFF" />
                <Text
                  style={styles.downloadActionText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t('download')}
                </Text>
              </>
            )}
          </PressableScale>

          {/* Share Button */}
          <PressableScale
            onPress={() => !actionLoading && handleShare(item)}
            scaleTo={0.95}
            disabled={Boolean(actionLoading)}
            style={[
              styles.shareActionBtn,
              actionLoading?.id === item.id && actionLoading?.type === 'share' && { opacity: 0.85 },
            ]}
            contentStyle={styles.actionBtnContent}
          >
            {actionLoading?.id === item.id && actionLoading?.type === 'share' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="share-outline" size={fontScale(16)} color="#FFFFFF" />
                <Text
                  style={styles.shareActionText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t('share')}
                </Text>
              </>
            )}
          </PressableScale>

          {/* Edit Button: circular red button with white pencil+ icon */}
          <PressableScale
            onPress={handleEdit}
            scaleTo={0.92}
            disabled={Boolean(actionLoading)}
            style={styles.editActionBtn}
            contentStyle={styles.editActionBtnContent}
          >
            <MaterialCommunityIcons name="pencil-plus-outline" size={fontScale(18)} color="#FFFFFF" />
          </PressableScale>
        </View>

        {/* Frame Selector Thumbnails Row: only when template has footers */}
        {templateFooters.length > 0 ? (
          <View style={[styles.frameSelectorWrap, { width: controlsWidth }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              nestedScrollEnabled={true}
              directionalLockEnabled={true}
              contentContainerStyle={[styles.frameScrollContent, hasNext ? { paddingRight: 76 } : null]}
            >
              {[FRAME_OPTIONS[0], ...templateFooters].map((frame, fIdx) => {
                if (!frame) return null;
                const frameId = frame.isNone ? 'none' : getFooterKey(frame, fIdx - 1);
                const isSelected = itemFrameId === frameId;
                const frameKey = `footer_btn_${frameId}_${fIdx}`;
                const resolvedThumb = frame.thumb
                  ? resolveMediaUrl(frame.thumb)
                  : (frame.thumbnail ? resolveMediaUrl(frame.thumbnail) : (frame.asset ? resolveMediaUrl(frame.asset) : null));

                return (
                  <TouchableOpacity
                    key={frameKey}
                    activeOpacity={0.75}
                    onPress={() => {
                      hapticTap();
                      setSelectedFrames((prev) => ({
                        ...prev,
                        [item.id]: frameId,
                      }));
                    }}
                    style={[
                      styles.frameBox,
                      frame.isNone && styles.frameBoxNone,
                      isSelected && styles.frameBoxActive,
                    ]}
                  >
                    {frame.isNone || !resolvedThumb ? (
                      <Ionicons name="ban-outline" size={fontScale(20)} color="#78350F" />
                    ) : (
                      <Image
                        source={{ uri: resolvedThumb }}
                        style={styles.frameThumbImage}
                        resizeMode="cover"
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Next Button: positioned at bottom right, directly above the bottom navigation bar */}
        {hasNext ? (
          <PressableScale
            onPress={() => handleNextReel(index)}
            scaleTo={0.92}
            style={styles.bottomNextBtn}
            contentStyle={styles.nextPillContent}
            accessibilityLabel={t('next') || 'Next'}
          >
            <Text
              style={styles.nextPillText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {t('next')}
            </Text>
            <Ionicons name="chevron-forward" size={fontScale(13)} color="#E11D48" />
          </PressableScale>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      {/* Top Header Bar */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 10) }]}>
        {/* Left: Welcome & User Name */}
        <TouchableOpacity
          style={styles.userGreetingWrap}
          onPress={() => {
            hapticTap();
            router.push('/profile');
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.welcomeText}>{t('welcome')}</Text>
          <Text style={styles.userNameText} numberOfLines={1} ellipsizeMode="tail">
            {greetingName}
          </Text>
        </TouchableOpacity>

        {/* Right Action Icons & Buttons */}
        <View style={styles.headerActionsWrap}>
          {/* AI Trends Pill Button */}
          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/ai-video');
            }}
            scaleTo={0.93}
            style={styles.aiTrendsBtn}
            contentStyle={styles.aiTrendsContent}
          >
            <Ionicons name="sparkles" size={fontScale(13)} color="#E11D48" />
            <Text style={styles.aiTrendsText} numberOfLines={1}>{t('ai_trends')}</Text>
          </PressableScale>

          {/* Language Switcher Icon */}
          <PressableScale
            onPress={() => {
              hapticTap();
              setShowLanguageModal(true);
            }}
            scaleTo={0.9}
            style={styles.langBtn}
            contentStyle={styles.iconCenter}
          >
            <Text style={styles.langIconText}>文A</Text>
          </PressableScale>

          {/* PRO Pill Button */}
          <PressableScale
            onPress={() => {
              hapticTap();
              router.push('/vip');
            }}
            scaleTo={0.93}
            style={styles.proBtn}
            contentStyle={styles.proContent}
          >
            <MaterialCommunityIcons name="crown" size={fontScale(14)} color="#1E1B2E" />
            <Text style={styles.proText}>{getSubscriptionLabel()}</Text>
          </PressableScale>
        </View>
      </View>

      {/* Category / Filter Chips at Top (Exactly 3 Lines, no overflow, whatever doesn't fit is in View All) */}
      <View style={styles.categoryContainer}>
        <View style={styles.categoryInnerWrapper}>
          {loadingCategories ? (
            <View style={styles.categorySkeletonWrapper}>
              <View style={styles.categoryRow}>
                <Skeleton width={wp(0.32)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.26)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.28)} height={25} borderRadius={13} />
              </View>
              <View style={styles.categoryRow}>
                <Skeleton width={wp(0.24)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.26)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.22)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.20)} height={25} borderRadius={13} />
              </View>
              <View style={styles.categoryRow}>
                <Skeleton width={wp(0.26)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.24)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.22)} height={25} borderRadius={13} />
                <Skeleton width={wp(0.20)} height={25} borderRadius={13} />
              </View>
            </View>
          ) : (
            categoryRows.map((row, rowIdx) => (
              <View key={`cat_row_${rowIdx}`} style={styles.categoryRow}>
                {row.map((chip) => {
                  const isViewAll = chip.isViewAll || chip.id === '__view_all__';
                  const isSelected = !isViewAll && activeCategory === chip.id;
                  const label = isViewAll ? (t('view_all') || 'View All') : getCategoryLabel(chip, i18n.language, t);

                  return (
                    <TouchableOpacity
                      key={chip.id}
                      activeOpacity={0.75}
                      onPress={() => handleCategoryPress(chip)}
                      style={[
                        styles.chip,
                        isSelected && styles.chipActive,
                        chip.isSpecial && !isSelected && styles.chipSpecialInactive,
                        isViewAll && styles.chipViewAll,
                      ]}
                    >
                      {isViewAll ? (
                        <Ionicons name="grid" size={fontScale(10)} color="#9F1239" />
                      ) : chip.icon ? (
                        <Text style={styles.chipIcon}>{chip.icon}</Text>
                      ) : null}
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[
                          styles.chipText,
                          isSelected && styles.chipTextActive,
                          isViewAll && styles.chipTextViewAll,
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))
          )}
        </View>
      </View>

      {/* Main Single-Viewport Snapping List */}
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
          <View
            style={[
              styles.pageContainer,
              { height: availHeight, justifyContent: 'center', alignItems: 'center' },
            ]}
          >
            {/* Card Skeleton (matching reelCard) */}
            <View style={styles.cardRowWrapper}>
              <Skeleton
                width={cardWidth}
                height={cardHeight}
                borderRadius={14}
                style={{ backgroundColor: '#E2E8F0' }}
              />
            </View>

            {/* Action Buttons Skeleton (Download, Share, Edit) */}
            <View style={[styles.actionRow, { width: controlsWidth, marginTop: 8 }]}>
              <Skeleton width="42%" height={38} borderRadius={20} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width="42%" height={38} borderRadius={20} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width={38} height={38} borderRadius={19} style={{ backgroundColor: '#F1F5F9' }} />
            </View>

            {/* Frame Selector Skeleton (4 boxes) */}
            <View
              style={[
                styles.frameSelectorWrap,
                { width: controlsWidth, marginTop: 8, flexDirection: 'row', gap: wp(0.02) },
              ]}
            >
              <Skeleton width={44} height={44} borderRadius={10} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width={44} height={44} borderRadius={10} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width={44} height={44} borderRadius={10} style={{ backgroundColor: '#F1F5F9' }} />
              <Skeleton width={44} height={44} borderRadius={10} style={{ backgroundColor: '#F1F5F9' }} />
            </View>

            {/* Scroll Indicator Placeholder */}
            <View style={{ marginTop: 12, alignItems: 'center' }}>
              <Skeleton width={110} height={12} borderRadius={6} style={{ backgroundColor: '#F1F5F9' }} />
            </View>
          </View>
        ) : displayReels.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <Ionicons name="images-outline" size={fontScale(44)} color="#CBD5E1" />
            <Text
              style={{
                marginTop: 12,
                color: '#94A3B8',
                fontFamily: FONTS.medium,
                fontSize: fontScale(13.5),
                textAlign: 'center',
              }}
            >
              {t('no_templates_found') || 'No templates found'}
            </Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={displayReels}
            extraData={i18n.language}
            keyExtractor={(item, index) => item.id || `reel_${index}`}
            renderItem={renderReelItem}
            pagingEnabled={Platform.OS === 'ios'}
            snapToInterval={availHeight}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum={true}
            directionalLockEnabled={true}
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
            getItemLayout={(data, index) => ({
              length: availHeight,
              offset: availHeight * index,
              index,
            })}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            initialNumToRender={3}
            maxToRenderPerBatch={4}
            windowSize={7}
            removeClippedSubviews={false}
          />
        )}
      </View>

      {/* Paid Template Confirmation Modal for Download/Share */}
      <PaidTemplateConfirmModal
        key={`paid_modal_${i18n.language}`}
        visible={paidConfirmState !== null}
        template={paidConfirmState?.item}
        action={paidConfirmState?.action || 'download'}
        displayPrice={posterPlayPrice}
        loading={payingForTemplate}
        onConfirm={handleConfirmPaidAction}
        onCancel={() => setPaidConfirmState(null)}
      />

      {/* Language Switcher Modal */}
      <LanguageModal
        visible={showLanguageModal}
        onClose={() => setShowLanguageModal(false)}
        onSelectLanguage={handleChangeLanguage}
      />

      {/* All Categories Bottom Sheet Popup */}
      <AllCategoriesModal
        visible={showAllCategoriesModal}
        categories={rawCategories}
        activeCategoryId={activeCategory}
        onSelectCategory={(catId) => {
          setActiveCategory(catId);
          setCurrentReelIndex(0);
          flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        onClose={() => setShowAllCategoriesModal(false)}
      />
      {/* Download & Share Options Modal (With/Without Name & Photo) */}
      {(() => {
        const modalTemplate = modalTargetItem || activeReel;
        const modalTemplateFooters = modalTemplate
          ? (Array.isArray(modalTemplate.footers) && modalTemplate.footers.length > 0
              ? modalTemplate.footers
              : (Array.isArray(modalTemplate.rawTemplate?.footers) ? modalTemplate.rawTemplate.footers : []))
          : [];
        const modalTargetFrame = modalTemplate
          ? (selectedFrames[modalTemplate.id] !== undefined
              ? selectedFrames[modalTemplate.id]
              : (modalTemplateFooters.length > 0 ? getFooterKey(modalTemplateFooters[0], 0) : 'none'))
          : 'none';
        const modalSelectedFooter = resolveSelectedFooter(modalTemplateFooters, modalTargetFrame);

        const modalActiveTemplate = modalTemplate ? {
          ...(modalTemplate.rawTemplate || {}),
          ...modalTemplate,
          footers: modalTemplateFooters,
        } : null;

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
