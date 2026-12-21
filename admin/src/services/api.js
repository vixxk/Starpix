import axios from 'axios';
import { BRAND } from '../config/brand';

const getBaseUrl = () => {
  const configured = import.meta.env.VITE_API_URL;
  if (configured && String(configured).trim()) {
    return String(configured).trim().replace(/\/+$/, '');
  }
  return '/api';
};

const API = axios.create({
  baseURL: getBaseUrl(),
  timeout: 30000,
});

API.interceptors.request.use((config) => {
  const token =
    localStorage.getItem(`${BRAND.storagePrefix}admin_token`) ||
    localStorage.getItem(`${BRAND.legacyStoragePrefix}admin_token`);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem(`${BRAND.storagePrefix}admin_token`);
      localStorage.removeItem(`${BRAND.storagePrefix}admin_user`);
      localStorage.removeItem(`${BRAND.storagePrefix}admin_expiry`);
      localStorage.removeItem(`${BRAND.legacyStoragePrefix}admin_token`);
      localStorage.removeItem(`${BRAND.legacyStoragePrefix}admin_user`);
      localStorage.removeItem(`${BRAND.legacyStoragePrefix}admin_expiry`);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default API;
