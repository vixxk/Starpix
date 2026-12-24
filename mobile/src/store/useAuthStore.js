import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import API from '../utils/api';
import {
  STORAGE_KEYS,
  getStorageItemWithFallback,
  removeStorageItemBoth,
} from '../constants/brand';

const normalizeUser = (u) => {
  if (!u || typeof u !== 'object') return u;
  const resolvedId = u._id || u.id || undefined;
  return {
    ...u,
    ...(resolvedId ? { _id: resolvedId, id: resolvedId } : {}),
  };
};

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  isLoading: true,
  isAuthenticating: false,
  error: null,

  initializeAuth: async () => {
    try {
      const savedToken = await getStorageItemWithFallback(AsyncStorage, 'user_token');
      const savedUser = await getStorageItemWithFallback(AsyncStorage, 'user_data');

      if (savedToken && savedUser) {
        let parsed = null;
        try {
          parsed = normalizeUser(JSON.parse(savedUser));
        } catch (_) {
          await removeStorageItemBoth(AsyncStorage, 'user_token');
          await removeStorageItemBoth(AsyncStorage, 'user_data');
          set({ user: null, token: null, isLoading: false });
          return;
        }

        // Unblock UI immediately from cached session so offline/slow backend never shows a 15s white screen
        set({ token: savedToken, user: parsed, isLoading: false });

        try {
          const { useCreationStore } = require('./useCreationStore');
          useCreationStore.getState().setDefaultUserNameText(parsed?.name || '');
          useCreationStore.getState().setDefaultUserPhotoUri(parsed?.profilePhoto || null);
        } catch (e) {}

        // Refresh profile in the background
        API.get('/auth/me')
          .then(async (res) => {
            if (res.data && res.data.success && res.data.data) {
              const freshUser = normalizeUser(res.data.data);
              set({ user: freshUser });
              await AsyncStorage.setItem(STORAGE_KEYS.USER_TOKEN, savedToken);
              await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(freshUser));
              try {
                const { useCreationStore } = require('./useCreationStore');
                useCreationStore.getState().setDefaultUserNameText(freshUser.name || '');
                useCreationStore.getState().setDefaultUserPhotoUri(freshUser.profilePhoto || null);
              } catch (_) {}
            }
          })
          .catch(async (e) => {
            if (e?.response?.status === 401) {
              await removeStorageItemBoth(AsyncStorage, 'user_token');
              await removeStorageItemBoth(AsyncStorage, 'user_data');
              try {
                const { useCreationStore } = require('./useCreationStore');
                useCreationStore.getState().resetUserSession();
              } catch (err) {}
              set({ user: null, token: null });
            } else {
              console.warn('[Auth] Background session refresh skipped:', e?.message);
            }
          });
        return;
      }

      set({ user: null, token: null, isLoading: false });
    } catch (err) {
      console.error('Error restoring auth state:', err);
      set({ user: null, token: null, isLoading: false });
    }
  },

  clearError: () => set({ error: null }),

  fetchUser: async () => {
    try {
      const res = await API.get('/auth/me');
      if (res.data && res.data.success) {
        const u = normalizeUser(res.data.data);
        const photo = (u?.profilePhoto && u.profilePhoto.trim() !== '') ? u.profilePhoto.trim() : '';
        const cleanUser = { ...u, profilePhoto: photo };
        set({ user: cleanUser });
        await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(cleanUser));
        try {
          const { useCreationStore } = require('./useCreationStore');
          useCreationStore.getState().setDefaultUserNameText(cleanUser.name || '');
          useCreationStore.getState().setDefaultUserPhotoUri(photo || null);
          useCreationStore.getState().setUserPhotoUri(photo || null);
        } catch (_) {}
        return cleanUser;
      }
    } catch (e) {
      console.error('Error fetching user profile:', e);
    }
  },

  signInWithGoogle: async (messages = {}) => {
    set({ isAuthenticating: true, error: null });
    try {
      const webClientId = String(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();
      const isPlaceholder =
        !webClientId || /^your_/i.test(webClientId) || /^replace_/i.test(webClientId) || webClientId.includes('placeholder');

      if (isPlaceholder) {
        const msg =
          messages.notConfigured ||
          'Google Sign-In is not configured yet. Please set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.';
        set({ isAuthenticating: false, error: msg });
        const err = new Error(msg);
        err.code = 'GOOGLE_AUTH_NOT_CONFIGURED';
        throw err;
      }

      let googleModule;
      try {
        googleModule = require('@react-native-google-signin/google-signin');
      } catch (nativeLoadErr) {
        const msg =
          messages.buildRequired ||
          'Google Sign-In requires an app build (EAS development build or APK). It is not supported in Expo Go.';
        set({ isAuthenticating: false, error: msg });
        const err = new Error(msg);
        err.code = 'GOOGLE_NATIVE_MODULE_MISSING';
        throw err;
      }

      const { GoogleSignin, statusCodes, isCancelledResponse } = googleModule;
      GoogleSignin.configure({
        webClientId,
        offlineAccess: false,
      });

      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();

      if (
        (typeof isCancelledResponse === 'function' && isCancelledResponse(response)) ||
        response?.type === 'cancelled'
      ) {
        set({ isAuthenticating: false, error: null });
        return null;
      }

      const idToken = response?.data?.idToken || response?.idToken || '';
      if (!idToken) {
        const msg = messages.failed || 'Google sign-in did not return an ID token. Please try again.';
        set({ isAuthenticating: false, error: msg });
        const err = new Error(msg);
        err.code = 'MISSING_ID_TOKEN';
        throw err;
      }

      const res = await API.post('/auth/google', { idToken });
      const { user: rawUser, token } = res.data.data;
      const user = normalizeUser(rawUser);

      await AsyncStorage.setItem(STORAGE_KEYS.USER_TOKEN, token);
      await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(user));

      try {
        const { useCreationStore } = require('./useCreationStore');
        useCreationStore.getState().setDefaultUserNameText(user?.name || '');
        useCreationStore.getState().setDefaultUserPhotoUri(user?.profilePhoto || null);
      } catch (_) {}

      set({ user, token, isAuthenticating: false, error: null });
      return user;
    } catch (err) {
      if (err?.code === 'GOOGLE_AUTH_NOT_CONFIGURED' || err?.code === 'GOOGLE_NATIVE_MODULE_MISSING' || err?.code === 'MISSING_ID_TOKEN') {
        throw err;
      }

      try {
        const { statusCodes } = require('@react-native-google-signin/google-signin');
        if (err?.code === statusCodes?.SIGN_IN_CANCELLED) {
          set({ isAuthenticating: false, error: null });
          return null;
        }
        if (err?.code === statusCodes?.PLAY_SERVICES_NOT_AVAILABLE) {
          const msg = messages.playServices || 'Google Play Services is not available or needs an update on this device.';
          set({ isAuthenticating: false, error: msg });
          throw new Error(msg);
        }
      } catch (innerErr) {
        if (innerErr !== err && innerErr?.message && !String(innerErr.message).includes('Cannot find module')) {
          throw innerErr;
        }
      }

      const msg =
        err?.response?.data?.message ||
        messages.failed ||
        'Google sign-in failed. Please try again.';
      const code = err?.response?.data?.code || err?.code;
      set({ isAuthenticating: false, error: msg });
      const errorObj = new Error(msg);
      errorObj.code = code;
      errorObj.response = err?.response;
      throw errorObj;
    }
  },

  logout: async () => {
    try {
      const { GoogleSignin } = require('@react-native-google-signin/google-signin');
      await GoogleSignin.signOut().catch(() => {});
    } catch (e) {}
    try {
      const { balanceSSEClient } = require('../services/balanceSSEClient');
      balanceSSEClient.disconnect();
    } catch (e) {}
    await removeStorageItemBoth(AsyncStorage, 'user_token');
    await removeStorageItemBoth(AsyncStorage, 'user_data');
    try {
      const { useCreationStore } = require('./useCreationStore');
      useCreationStore.getState().resetUserSession();
    } catch (e) {}
    set({ user: null, token: null });
  },

  setUser: (userData) => {
    const normalized = normalizeUser(userData);
    set({ user: normalized });
    if (normalized) {
      AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(normalized)).catch(() => {});
      try {
        const { useCreationStore } = require('./useCreationStore');
        useCreationStore.getState().setDefaultUserNameText(normalized.name || '');
        useCreationStore.getState().setDefaultUserPhotoUri(normalized.profilePhoto || null);
      } catch (e) {}
    } else {
      try {
        const { useCreationStore } = require('./useCreationStore');
        useCreationStore.getState().resetUserSession();
      } catch (e) {}
    }
  },

  setUserCredits: (credits) => {
    const currentUser = get().user;
    if (currentUser) {
      const updatedUser = { ...currentUser, credits: Number(credits) };
      set({ user: updatedUser });
      AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(updatedUser)).catch(() => {});
    }
  },

  updateUserProfile: async (updatedData) => {
    try {
      const isPhotoClearing =
        updatedData.removeProfilePhoto === true ||
        updatedData.profilePhoto === '' ||
        updatedData.profilePhoto === null;

      const currentUser = get().user;
      if (currentUser) {
        const nextPhoto = isPhotoClearing
          ? ''
          : (updatedData.profilePhoto !== undefined ? updatedData.profilePhoto : (currentUser.profilePhoto || ''));
        const nextUser = normalizeUser({
          ...currentUser,
          name: updatedData.name !== undefined ? updatedData.name : currentUser.name,
          profilePhoto: nextPhoto,
        });
        set({ user: nextUser });
        AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(nextUser)).catch(() => {});
        try {
          const { useCreationStore } = require('./useCreationStore');
          useCreationStore.getState().setDefaultUserPhotoUri(nextPhoto || null);
          useCreationStore.getState().setUserPhotoUri(nextPhoto || null);
          if (updatedData.name !== undefined) {
            useCreationStore.getState().setDefaultUserNameText(updatedData.name);
          }
        } catch (_) {}
      }

      const payload = { ...updatedData };
      delete payload.email;
      const res = await API.put('/auth/profile', payload);
      if (res.data && res.data.success) {
        const serverUser = normalizeUser(res.data.data);
        const finalPhoto = isPhotoClearing
          ? ''
          : (serverUser?.profilePhoto !== undefined ? serverUser.profilePhoto : (updatedData.profilePhoto || ''));
        const mergedUser = normalizeUser({ ...serverUser, profilePhoto: finalPhoto });
        set({ user: mergedUser });
        await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(mergedUser));
        try {
          const { useCreationStore } = require('./useCreationStore');
          useCreationStore.getState().setDefaultUserPhotoUri(finalPhoto || null);
          useCreationStore.getState().setUserPhotoUri(finalPhoto || null);
          const name = mergedUser.name !== undefined ? mergedUser.name : (updatedData.name || '');
          useCreationStore.getState().setDefaultUserNameText(name || '');
        } catch (_) {}
        return mergedUser;
      }
    } catch (e) {
      console.error('Error updating user profile:', e);
      throw e;
    }
  },

  isTemplateUnlocked: (templateId) => {
    const user = get().user;
    if (!user || !templateId) return false;
    const { checkHasActiveSubscription } = require('../utils/subscription');
    return checkHasActiveSubscription(user);
  },
}));
