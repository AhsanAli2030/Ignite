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
  /** Rows the server works out for this moment (a named read). */
  read: (name: string, params: Record<string, unknown>, isPublic: boolean) =>
    apiClient.get<Page>(`${apiPrefix}/reads/${encodeURIComponent(name)}`, { params: qs(params), skipAuth: isPublic, noRedirect: isPublic }),
  /** The server's clock (the dispatch capability): a deadline is the server's, whatever the device's clock says. */
  serverTime: () => apiClient.get<{ now: string }>(`${apiPrefix}/time`, { skipAuth: true, noRedirect: true }),
  /** Keep a file on the server; what comes back names it. */
  upload: async (file: File, kind?: 'image'): Promise<{ key: string; filename: string; size: number; mime: string }> => {
    const body = new FormData();
    body.append('file', file);
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/apis/v1/uploads${kind ? `?kind=${kind}` : ''}`, { method: 'POST', body, credentials: 'include' });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  },
  /** Where this provider is now (the dispatch capability). */
  dispatchPosition: (body: { lat: number; lng: number; heading?: number }) => apiClient.post<{ ok: true }>(`${apiPrefix}/dispatch/position`, body, { noRedirect: true }),
  /** A stay's price and whether it can be booked (the stay capability); `ok: false` carries the reason. */
  stayQuote: (body: { listing: string; checkIn?: string; checkOut?: string; guests?: number }) =>
    apiClient.post<StayQuote>(`${apiPrefix}/stay/quote`, body, { skipAuth: true, noRedirect: true }),
  /** Each day's price and whether its night is free, from `from` to `to` (ISO days). */
  stayAvailability: (params: { listing: string; from?: string; to?: string }) =>
    apiClient.get<StayDays>(`${apiPrefix}/stay/availability`, { params: qs(params), skipAuth: true, noRedirect: true }),
  /** The owner's calendar: like availability, with what holds each night. */
  stayCalendar: (params: { listing: string; from?: string; to?: string }) => apiClient.get<StayDays>(`${apiPrefix}/stay/calendar`, { params: qs(params) }),
  /** The default sign-up, or one of several by its route segment. */
  register: (body: unknown, route?: string) =>
    apiClient.post<any>(`${apiPrefix}/account/register${route ? `/${route}` : ''}`, body, { skipAuth: true, noRedirect: true }),
  notifications: (params: Record<string, unknown> = {}) => apiClient.get<Page>('/notifications', { params: qs(params), noRedirect: true }),
  unreadCount: () => apiClient.get<{ count: number }>('/notifications/unread-count', { noRedirect: true }),
  markRead: (id: string) => apiClient.post(`/notifications/${id}/read`, {}, { noRedirect: true }),
  markAllRead: () => apiClient.post('/notifications/read-all', {}, { noRedirect: true }),
};

/** A stay quote (see the API's StayEngine.quote). */
export interface StayQuote {
  ok: boolean;
  problem?: string;
  nights: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  nightly: { date: string; priceCents: number }[];
  nightlyCents: number;
  subtotalCents: number;
  discountCents: number;
  discountKind: 'weekly' | 'monthly' | null;
  discountPct: number;
  cleaningCents: number;
  extraGuestCents: number;
  baseCents: number;
  guestFeeCents: number;
  taxCents: number;
  totalCents: number;
  hostFeeCents: number;
  payoutCents: number;
  instant: boolean;
}

/** One day of a stay calendar; `hold` and `booking` only in the owner's calendar. */
export interface StayDay {
  date: string;
  priceCents: number;
  custom: boolean;
  available: boolean;
  past: boolean;
  hold?: 'NIGHT' | 'BLOCKED' | null;
  booking?: string | null;
}

export interface StayDays {
  listing: string;
  from: string;
  to: string;
  today: string;
  minNights: number;
  maxNights: number | null;
  maxGuests: number | null;
  instant: boolean;
  days: StayDay[];
  /** the owner's calendar: each booking's run of nights (to = the check-out day) and what to show on it */
  bookings?: StayBooking[];
}

export interface StayBooking {
  id: string;
  from: string;
  to: string;
  label: string | null;
  image: string | null;
}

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
