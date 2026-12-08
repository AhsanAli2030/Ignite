/**
 * API Client for making HTTP requests.
 * Auth is cookie-based (httpOnly access + refresh) — every request sends
 * credentials; on a 401 it silently refreshes once and retries, then gives up
 * and redirects to /login.
 */

type RequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
    headers?: Record<string, string>;
    params?: Record<string, string>;
    /** Skip the auto refresh-and-retry on 401 (e.g. the refresh call itself). */
    skipAuth?: boolean;
    /** On unrecoverable 401, throw instead of hard-redirecting to /login (e.g. the /auth/me probe). */
    noRedirect?: boolean;
}

interface ApiError {
    message: string;
    status: number;
    errors?: Record<string, string[]>;
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The API's address as this page should ask for it. "localhost" in the configured address means the machine
 * that serves the app; a browser that opened the page by another name (a LAN or tailnet host) reaches that
 * machine by that name, and only then is the session cookie the API sets same-site with the page (asked by
 * "localhost" from such a page, the browser drops it). An address that names a real host is left as it is.
 */
export function apiBase(configured: string, pageHost: string | undefined = typeof window === 'undefined' ? undefined : window.location.hostname): string {
    if (!pageHost || LOOPBACK.has(pageHost)) return configured;
    try {
        const url = new URL(configured);
        if (!LOOPBACK.has(url.hostname)) return configured;
        url.hostname = pageHost;
        return url.toString().replace(/\/+$/, '');
    } catch {
        return configured;
    }
}

class ApiClient {
    private baseUrl: string;
    private refreshInFlight: Promise<boolean> | null = null;

    // NEXT_PUBLIC_API_URL set but empty: the API is on the page's own address (`/apis`, proxied by next.config's APP_API_PROXY)
    constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL === '' && typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {
        this.baseUrl = apiBase(baseUrl);
    }

    private clearAuthAndRedirect(): void {
        if (typeof window === 'undefined') return;
        localStorage.removeItem('auth-storage'); // clear zustand-persisted user
        window.location.href = '/login';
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

    /** Attempt a single cookie refresh; de-duped so concurrent 401s share one call. */
    private tryRefresh(): Promise<boolean> {
        if (!this.refreshInFlight) {
            this.refreshInFlight = fetch(this.buildUrl('/auth/refresh'), {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
            })
                .then((r) => r.ok)
                .catch(() => false)
                .finally(() => {
                    this.refreshInFlight = null;
                });
        }
        return this.refreshInFlight;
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
        if (data && method !== 'GET') {
            config.body = JSON.stringify(data);
        }

        const url = this.buildUrl(path, options.params);
        const response = await fetch(url, config);

        // 401 → silently refresh once and retry; otherwise the session is gone.
        if (response.status === 401 && !options.skipAuth) {
            if (!isRetry && (await this.tryRefresh())) {
                return this.request<T>(method, path, data, options, true);
            }
            if (!options.noRedirect) this.clearAuthAndRedirect();
            throw { message: 'Session expired', status: 401 } as ApiError;
        }

        if (!response.ok) {
            const error: ApiError = await response.json().catch(() => ({
                message: `HTTP error ${response.status}`,
                status: response.status,
            }));
            throw error;
        }

        if (response.status === 204) {
            return {} as T;
        }

        return response.json();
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
