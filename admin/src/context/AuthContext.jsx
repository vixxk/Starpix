import React, { createContext, useContext, useState, useEffect } from 'react';
import API from '../services/api';
import { BRAND } from '../config/brand';

const AuthContext = createContext();

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_KEY = `${BRAND.storagePrefix}admin_token`;
const USER_KEY = `${BRAND.storagePrefix}admin_user`;
const EXPIRY_KEY = `${BRAND.storagePrefix}admin_expiry`;
const LEGACY_TOKEN_KEY = `${BRAND.legacyStoragePrefix}admin_token`;
const LEGACY_USER_KEY = `${BRAND.legacyStoragePrefix}admin_user`;
const LEGACY_EXPIRY_KEY = `${BRAND.legacyStoragePrefix}admin_expiry`;

const clearAllAdminStorage = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(EXPIRY_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(LEGACY_USER_KEY);
  localStorage.removeItem(LEGACY_EXPIRY_KEY);
};

const safeParseAdmin = (raw) => {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [admin, setAdmin] = useState(() => {
    const saved = localStorage.getItem(USER_KEY) || localStorage.getItem(LEGACY_USER_KEY);
    const expiry = localStorage.getItem(EXPIRY_KEY) || localStorage.getItem(LEGACY_EXPIRY_KEY);
    if (expiry && Date.now() > Number(expiry)) {
      clearAllAdminStorage();
      return null;
    }
    const parsed = safeParseAdmin(saved);
    if (saved && !parsed) {
      clearAllAdminStorage();
      return null;
    }
    return parsed;
  });
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY);
      const expiry = localStorage.getItem(EXPIRY_KEY) || localStorage.getItem(LEGACY_EXPIRY_KEY);

      if (token) {
        if (expiry && Date.now() > Number(expiry)) {
          clearAllAdminStorage();
          setAdmin(null);
          setLoading(false);
          return;
        }

        try {
          const res = await API.get('/admin/auth/me');
          setAdmin(res.data.data);
          setAuthError(null);
          localStorage.setItem(TOKEN_KEY, token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.data.data));
          if (!expiry) {
            localStorage.setItem(EXPIRY_KEY, (Date.now() + SEVEN_DAYS_MS).toString());
          }
        } catch (err) {
          // Only clear stored session on explicit 401/403 — keep admin logged in during transient outages
          const status = err?.response?.status;
          if (status === 401 || status === 403) {
            setAdmin(null);
            clearAllAdminStorage();
          } else {
            console.warn('[Admin Auth] Backend unreachable during session refresh:', err?.message);
            setAuthError(err?.response?.data?.message || err?.message || 'Unable to reach server');
          }
        }
      }
      setLoading(false);
    };
    checkAuth();
  }, []);

  const login = async (email, password) => {
    const res = await API.post('/admin/auth/login', { email, password });
    const { token, admin, expiresAt } = res.data.data;
    const expiryTime = expiresAt ? new Date(expiresAt).getTime() : Date.now() + SEVEN_DAYS_MS;

    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(admin));
    localStorage.setItem(EXPIRY_KEY, expiryTime.toString());
    setAdmin(admin);
    setAuthError(null);
    return admin;
  };

  const logout = async () => {
    try {
      await API.post('/admin/auth/logout');
    } catch (e) {
      // ignore
    }
    clearAllAdminStorage();
    setAdmin(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider value={{ admin, login, logout, loading, authError }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
