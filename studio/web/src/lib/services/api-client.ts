/**
 * API Client for making HTTP requests.
 * Auth is cookie-based (httpOnly access + refresh) — every request sends
 * credentials; on a 401 it renews the session (shared with Studio's hooks, see
 * session.ts) and retries. Only when the server has no session does it redirect
 * to /login; an unreachable API is an error, not a sign-out.
 */

import { renewSession, signInHref } from './session';

type RequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
    headers?: Record<string, string>;
    params?: Record<string, string>;
    /** Skip the auto refresh-and-retry on 401 (e.g. the refresh call itself). */
    skipAuth?: boolean;
    /** On unrecoverable 401, throw instead of hard-redirecting to /login (e.g. the /auth/me probe). */
    noRedirect?: boolean;
    /** Give up after this long: the call fails as `{ status: 0, timedOut: true }` (a server that never answers must not hold the screen). */
    timeoutMs?: number;
}

interface ApiError {
    message: string;
    /** 0: the server never answered (the network is down, or `timeoutMs` ran out). */
    status: number;
    /** With status 0: it was the wait that ran out, not the network. */
    timedOut?: boolean;
    errors?: Record<string, string[]>;
}

class ApiClient {
    private baseUrl: string;

    constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {
        this.baseUrl = baseUrl;
    }

    private clearAuthAndRedirect(): void {
        if (typeof window === 'undefined') return;
        localStorage.removeItem('auth-storage'); // clear zustand-persisted user
        window.location.href = signInHref();   // with the page they were on, so signing in comes back to it
    }

    private buildUrl(path: string, params?: Record<string, string>): string {
        const url = new URL(`${this.baseUrl}/apis/v1${path}`);
        if (params) {
            Object.entries(params).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                    url.searchParams.append(key, value);
                }
            });
        }
        return url.toString();
    }

    private async request<T>(
        method: RequestMethod,
        path: string,
        data?: unknown,
        options: RequestOptions = {},
        isRetry = false
    ): Promise<T> {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...options.headers,
        };

        const config: RequestInit = { method, headers, credentials: 'include' };
        if (options.timeoutMs) config.signal = AbortSignal.timeout(options.timeoutMs);
        if (data && method !== 'GET') {
            config.body = JSON.stringify(data);
        }

        const url = this.buildUrl(path, options.params);
        const sentAt = Date.now();
        // no answer: one shape, like every other failure
        const unanswered = (e: unknown) =>
            ({ message: 'The server isn’t answering', status: 0, ...((e as { name?: string })?.name === 'TimeoutError' && { timedOut: true }) }) as ApiError;
        let response: Response;
        try {
            response = await fetch(url, config);
        } catch (e) {
            throw unanswered(e);
        }

        // 401 → renew the session and retry; only a server with no session for us means signed out.
        if (response.status === 401 && !options.skipAuth) {
            if (!isRetry) {
                const renewal = await renewSession(sentAt);
                if (renewal === 'renewed') return this.request<T>(method, path, data, options, true);
                if (renewal === 'unreachable') throw { message: 'The server isn’t answering', status: 0 } as ApiError;
            }
            if (!options.noRedirect) this.clearAuthAndRedirect();
            throw { message: 'Session expired', status: 401 } as ApiError;
        }

        if (!response.ok) {
            // the body is Nest's ({ message, error, statusCode }): the status is the one thing callers branch on
            const body: unknown = await response.json().catch(() => null);
            const fields = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
            const error: ApiError = {
                ...fields,
                message: typeof fields.message === 'string' ? fields.message : `HTTP error ${response.status}`,
                status: response.status,
            };
            throw error;
        }

        if (response.status === 204) {
            return {} as T;
        }

        // the time limit also covers a body that stalls after the headers
        return response.json().catch((e: unknown) => {
            const name = (e as { name?: string })?.name;
            throw name === 'TimeoutError' || name === 'AbortError' ? unanswered(e) : e;
        });
    }

    async get<T>(path: string, options?: RequestOptions): Promise<T> {
        return this.request<T>('GET', path, undefined, options);
    }

    async post<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
        return this.request<T>('POST', path, data, options);
    }

    async put<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
        return this.request<T>('PUT', path, data, options);
    }

    async patch<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
        return this.request<T>('PATCH', path, data, options);
    }

    async delete<T>(path: string, options?: RequestOptions): Promise<T> {
        return this.request<T>('DELETE', path, undefined, options);
    }
}

export const apiClient = new ApiClient();
export type { ApiError, RequestOptions };
