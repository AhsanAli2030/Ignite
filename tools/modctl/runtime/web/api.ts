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
  /** A card dropped on a board: its place between two others, the transition it asks for, a field it sets. */
  move: (e: string, id: string, body: { after?: string; before?: string; transition?: { action: string; note?: string | null; input?: unknown }; set?: Record<string, unknown> }) =>
    apiClient.post<any>(`${apiPrefix}/${entity(e).path}/${encodeURIComponent(id)}/move`, body),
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
  markAllRead: (kind?: string) => apiClient.post('/notifications/read-all', {}, { noRedirect: true, params: qs({ kind }) }),
  /** A page of notifications by cursor (`next` names the one after), filtered by read state and kind. */
  notificationsPage: (params: { limit?: number; unread?: number; kind?: string; before?: string } = {}) =>
    apiClient.get<{ data: any[]; total: number; limit: number; next: string | null }>('/notifications', { params: qs(params), noRedirect: true }),
  notificationKinds: () => apiClient.get<{ kind: string | null; total: number; unread: number }[]>('/notifications/kinds', { noRedirect: true }),
  /** A record's files, a form's staged ones, or a message's. */
  attachments: (params: { entity?: string; recordId?: string; stage?: string; messageId?: string }) => apiClient.get<any[]>('/attachments', { params: qs(params), noRedirect: true }),
  removeAttachment: (id: string) => apiClient.delete<void>(`/attachments/${encodeURIComponent(id)}`, { noRedirect: true }),
  // ── chat ──
  chatUnread: () => apiClient.get<{ total: number; byConversation: Record<string, number> }>('/chat/unread', { noRedirect: true }),
  chatList: (params: { q?: string; before?: string; limit?: number } = {}) => apiClient.get<{ data: any[]; next: string | null }>('/chat/conversations', { params: qs(params), noRedirect: true }),
  chatStart: (body: { kind: 'direct'; userId: string } | { kind: 'group'; userIds: string[]; title?: string }) => apiClient.post<{ id: string }>('/chat/conversations', body),
  chatForRecord: (entity: string, id: string) => apiClient.post<{ id: string }>(`/chat/records/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`, {}),
  chatDetail: (id: string) => apiClient.get<any>(`/chat/conversations/${encodeURIComponent(id)}`, { noRedirect: true }),
  chatMessages: (id: string, params: { before?: string; after?: string; limit?: number } = {}) =>
    apiClient.get<{ data: any[]; more: boolean; cursor: string | null }>(`/chat/conversations/${encodeURIComponent(id)}/messages`, { params: qs(params), noRedirect: true }),
  chatSend: (id: string, body: { body?: string; replyTo?: string; clientId: string; attachmentIds?: string[] }) => apiClient.post<{ id: string; createdAt: string }>(`/chat/conversations/${encodeURIComponent(id)}/messages`, body),
  chatRead: (id: string, messageId?: string) => apiClient.post(`/chat/conversations/${encodeURIComponent(id)}/read`, { messageId }, { noRedirect: true }),
  chatTyping: (id: string) => apiClient.post(`/chat/conversations/${encodeURIComponent(id)}/typing`, {}, { noRedirect: true }),
  chatMembers: (id: string, body: { add?: string[]; remove?: string[]; leave?: boolean; title?: string }) => apiClient.post(`/chat/conversations/${encodeURIComponent(id)}/members`, body),
  chatFiles: (id: string) => apiClient.get<any[]>(`/chat/conversations/${encodeURIComponent(id)}/files`, { noRedirect: true }),
  chatEdit: (messageId: string, body: string) => apiClient.patch(`/chat/messages/${encodeURIComponent(messageId)}`, { body }),
  chatDelete: (messageId: string) => apiClient.delete<void>(`/chat/messages/${encodeURIComponent(messageId)}`),
  chatReact: (messageId: string, emoji: string, on: boolean) =>
    on ? apiClient.put(`/chat/messages/${encodeURIComponent(messageId)}/reactions/${encodeURIComponent(emoji)}`, {}) : apiClient.delete(`/chat/messages/${encodeURIComponent(messageId)}/reactions/${encodeURIComponent(emoji)}`),
  callStart: (conversationId: string, body: { video: boolean; connId: string | null }) => apiClient.post<any>(`/chat/conversations/${encodeURIComponent(conversationId)}/call`, body),
  callJoin: (callId: string, body: { connId: string | null }) => apiClient.post<any>(`/chat/calls/${encodeURIComponent(callId)}/join`, body),
  callLeave: (callId: string, body: { connId: string | null }) => apiClient.post(`/chat/calls/${encodeURIComponent(callId)}/leave`, body, { noRedirect: true }),
  callDecline: (callId: string) => apiClient.post(`/chat/calls/${encodeURIComponent(callId)}/decline`, {}, { noRedirect: true }),
  callSignal: (callId: string, body: { from: string | null; to: string; description?: unknown; candidates?: unknown[] }) => apiClient.post(`/chat/calls/${encodeURIComponent(callId)}/signal`, body, { noRedirect: true }),
  callMedia: (callId: string, body: { connId: string | null; mic?: boolean; cam?: boolean; screen?: boolean }) => apiClient.post(`/chat/calls/${encodeURIComponent(callId)}/media`, body, { noRedirect: true }),
  callsMine: () => apiClient.get<any[]>('/chat/calls', { noRedirect: true }),
  chatPeople: (q?: string) => apiClient.get<{ id: string; name: string; role: string }[]>('/chat/people', { params: qs({ q }), noRedirect: true }),
  markUnread: (id: string) => apiClient.post(`/notifications/${id}/unread`, {}, { noRedirect: true }),
  removeNotification: (id: string) => apiClient.delete<void>(`/notifications/${id}`, { noRedirect: true }),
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
