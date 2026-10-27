import { apiClient } from '@/lib/services/api-client';
import { apiPrefix, entity } from './spec';
import { t } from './text';

/** A staff account, as GET /<app>/staff returns it. */
export interface StaffUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export interface Page<T = any> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

const qs = (params: Record<string, unknown> = {}) => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  return out;
};

/** Every call the generated UI makes — one place, typed loosely (records are dynamic). */
export const api = {
  list: (e: string, params: Record<string, unknown> = {}) => apiClient.get<Page>(`${apiPrefix}/${entity(e).path}`, { params: qs(params) }),
  summary: (e: string, params: Record<string, unknown> = {}) =>
    apiClient.get<{
      total: number;
      by: Record<string, Record<string, number>>;
      sum: Record<string, number>;
      avg: Record<string, number>;
      /** with ?compare=1 and a period: the window just before it */
      previous?: { total: number; sum: Record<string, number> };
    }>(
      `${apiPrefix}/${entity(e).path}/summary`,
      { params: qs(params) },
    ),
  detail: (e: string, id: string) => apiClient.get<any>(`${apiPrefix}/${entity(e).path}/${encodeURIComponent(id)}`),
  create: (e: string, body: unknown) => apiClient.post<any>(`${apiPrefix}/${entity(e).path}`, body),
  update: (e: string, id: string, body: unknown) => apiClient.patch<any>(`${apiPrefix}/${entity(e).path}/${id}`, body),
  remove: (e: string, id: string) => apiClient.delete<void>(`${apiPrefix}/${entity(e).path}/${id}`),
  options: (e: string, params: Record<string, unknown>) =>
    apiClient.get<{ value: string; label: string }[]>(`${apiPrefix}/${entity(e).path}/options`, { params: qs(params) }),
  publicList: (e: string, params: Record<string, unknown> = {}) =>
    apiClient.get<Page>(`${apiPrefix}/shop/${entity(e).path}`, { params: qs(params), skipAuth: true, noRedirect: true }),
  publicDetail: (e: string, key: string) =>
    apiClient.get<any>(`${apiPrefix}/shop/${entity(e).path}/${encodeURIComponent(key)}`, { skipAuth: true, noRedirect: true }),
  available: (e: string, id: string) =>
    apiClient.get<{ kind: 'transition' | 'procedure'; name: string; enabled: boolean; reason?: string }[]>(`${apiPrefix}/${entity(e).path}/${id}/actions`),
  history: (e: string, id: string) => apiClient.get<any[]>(`${apiPrefix}/${entity(e).path}/${id}/history`),
  transition: (e: string, id: string, action: string, body: { note?: string | null; input?: unknown }) =>
    apiClient.post<any>(`${apiPrefix}/${entity(e).path}/${id}/transition/${action}`, body),
  runRow: (e: string, id: string, kebab: string, body: unknown) => apiClient.post<any>(`${apiPrefix}/${entity(e).path}/${id}/actions/${kebab}`, body),
  runCollection: (kebab: string, body: unknown) => apiClient.post<any>(`${apiPrefix}/actions/${kebab}`, body),
  /** Staff accounts (roles marked staff); admins only. */
  staff: () => apiClient.get<StaffUser[]>(`${apiPrefix}/staff`),
  me: (principal: string) => apiClient.get<any>(`${apiPrefix}/me/${principal}`, { noRedirect: true }),
  settings: () => apiClient.get<Record<string, unknown>>(`${apiPrefix}/settings`, { skipAuth: true, noRedirect: true }),
  quote: (body: unknown) => apiClient.post<any>(`${apiPrefix}/checkout/quote`, body),
  place: (body: unknown) => apiClient.post<any>(`${apiPrefix}/checkout/place`, body),
  /** The default sign-up, or one of several by its route segment. */
  register: (body: unknown, route?: string) =>
    apiClient.post<any>(`${apiPrefix}/account/register${route ? `/${route}` : ''}`, body, { skipAuth: true, noRedirect: true }),
  notifications: (params: Record<string, unknown> = {}) => apiClient.get<Page>('/notifications', { params: qs(params), noRedirect: true }),
  unreadCount: () => apiClient.get<{ count: number }>('/notifications/unread-count', { noRedirect: true }),
  markRead: (id: string) => apiClient.post(`/notifications/${id}/read`, {}, { noRedirect: true }),
  markAllRead: () => apiClient.post('/notifications/read-all', {}, { noRedirect: true }),
};

/** A readable message out of whatever the API client threw. */
export function errorMessage(err: unknown, fallback = t('error.generic')): string {
  const e = err as { message?: unknown; status?: number } | undefined;
  const m = e?.message;
  if (Array.isArray(m)) return m.map((x) => (typeof x === 'string' ? x : (x as { message?: string })?.message ?? '')).filter(Boolean).join('; ') || fallback;
  if (typeof m === 'string' && m) return m;
  if (m && typeof m === 'object' && 'message' in (m as object)) return String((m as { message: unknown }).message);
  return fallback;
}

export function errorStatus(err: unknown): number | undefined {
  const e = err as { status?: number; statusCode?: number } | undefined;
  return e?.status ?? e?.statusCode;
}
