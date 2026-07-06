import axios from 'axios';
import { CapacitorHttp } from '@capacitor/core';
import { Capacitor } from '@capacitor/core';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

// Native HTTP helper that bypasses WebView CORS on Android/iOS
const nativeRequest = async (method: string, url: string, data?: unknown, token?: string | null, isRetry = false): Promise<{ data: any }> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await CapacitorHttp.request({
    method: method.toUpperCase(),
    url,
    headers,
    data: data ?? undefined,
  });

  if (response.status === 401 && !isRetry) {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      try {
        const refreshRes = await CapacitorHttp.request({
          method: 'POST',
          url: `${BASE_URL}/auth/refresh`,
          headers: { 'Content-Type': 'application/json' },
          data: { refreshToken },
        });
        if (refreshRes.status === 200 && refreshRes.data?.data) {
          localStorage.setItem('accessToken', refreshRes.data.data.accessToken);
          localStorage.setItem('refreshToken', refreshRes.data.data.refreshToken);
          return nativeRequest(method, url, data, refreshRes.data.data.accessToken, true);
        }
      } catch {
        // Fall through to logout
      }
    }
    localStorage.clear();
    window.location.href = '/login';
    throw { response: { data: { message: 'Session expired' }, status: 401 } };
  }

  if (response.status >= 400) {
    const err: { response: { data: unknown; status: number } } = {
      response: { data: response.data, status: response.status },
    };
    throw err;
  }
  return { data: response.data };
};

const makeRequest = async (method: string, path: string, data?: unknown) => {
  const token = localStorage.getItem('accessToken');
  const url = `${BASE_URL}${path}`;

  if (Capacitor.isNativePlatform()) {
    return nativeRequest(method, url, data, token);
  }

  // Web fallback: use Axios
  const api = axios.create({ baseURL: BASE_URL, headers: { 'Content-Type': 'application/json', 'Bypass-Tunnel-Reminder': 'true' } });
  if (token) api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  return api.request({ method, url: path, data });
};

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'Bypass-Tunnel-Reminder': 'true'
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        try {
          const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken });
          localStorage.setItem('accessToken', data.data.accessToken);
          localStorage.setItem('refreshToken', data.data.refreshToken);
          original.headers.Authorization = `Bearer ${data.data.accessToken}`;
          return api(original);
        } catch {
          localStorage.clear();
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;

export const authApi = {
  login: (email: string, password: string) => makeRequest('POST', '/auth/login', { email, password }),
  register: (data: { email: string; password: string; firstName: string; lastName: string }) =>
    makeRequest('POST', '/auth/register', data),
  logout: (refreshToken: string) => makeRequest('POST', '/auth/logout', { refreshToken }),
  refreshSession: (refreshToken: string) => makeRequest('POST', '/auth/refresh', { refreshToken }),
  forgotPassword: (email: string) => makeRequest('POST', '/auth/forgot-password', { email }),
  forceResetPassword: (email: string, password: string) => makeRequest('POST', '/auth/force-reset-password', { email, password }),
  resetPassword: (token: string, password: string) => makeRequest('POST', '/auth/reset-password', { token, password }),
  verifyEmail: (token: string) => makeRequest('POST', '/auth/verify-email', { token }),
  me: () => makeRequest('GET', '/auth/me'),
};

export const dashboardApi = {
  get: () => makeRequest('GET', '/dashboard'),
  safetyScore: () => makeRequest('GET', '/safety-score'),
  mapNearby: (lat?: number, lng?: number) => makeRequest('GET', `/map/nearby?lat=${lat}&lng=${lng}`),
  safeRoute: (destinationLat: number, destinationLng: number) =>
    makeRequest('POST', '/map/safe-route', { destinationLat, destinationLng }),
  places: (params?: Record<string, string>) => makeRequest('GET', `/places?${new URLSearchParams(params)}`),
  alerts: (params?: Record<string, string>) => makeRequest('GET', `/alerts?${new URLSearchParams(params)}`),
  markAlertRead: (id: string) => makeRequest('PATCH', `/alerts/${id}/read`),
  markAllRead: () => makeRequest('PATCH', '/alerts/read-all'),
  triggerSos: (data?: Record<string, unknown>) => makeRequest('POST', '/emergency/sos', data),
  contacts: () => makeRequest('GET', '/emergency/contacts'),
  addContact: (data: Record<string, string>) => makeRequest('POST', '/emergency/contacts', data),
  deleteContact: (id: string) => makeRequest('DELETE', `/emergency/contacts/${id}`),
  travelHistory: (period?: string) => makeRequest('GET', `/travel-history?period=${period || ''}`),
  digitalId: () => makeRequest('GET', '/profile/digital-id'),
  chatMessages: () => makeRequest('GET', '/chat/messages'),
  sendMessage: (content: string, lat?: number, lng?: number) => makeRequest('POST', '/chat/messages', { content, latitude: lat, longitude: lng }),
  preferences: () => makeRequest('GET', '/preferences'),
  updatePreferences: (data: Record<string, unknown>) => makeRequest('PATCH', '/preferences', data),
  adminAnalytics: () => makeRequest('GET', '/admin/analytics'),
  adminUsers: (params?: Record<string, string>) => makeRequest('GET', `/admin/users?${new URLSearchParams(params)}`),
  updateUser: (id: string, data: Record<string, unknown>) => makeRequest('PATCH', `/admin/users/${id}`, data),
};
