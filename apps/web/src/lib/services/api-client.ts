/**
 * API Client for making HTTP requests
 * Handles authentication, error handling, and automatic 401 redirect
 */

type RequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
    headers?: Record<string, string>;
    params?: Record<string, string>;
    skipAuth?: boolean;
}

interface ApiError {
    message: string;
    status: number;
    errors?: Record<string, string[]>;
}

class ApiClient {
    private baseUrl: string;

    constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {
        this.baseUrl = baseUrl;
    }

    private getAuthToken(): string | null {
        if (typeof window === 'undefined') return null;
        return localStorage.getItem('authToken');
    }

    private clearAuthAndRedirect(): void {
        if (typeof window === 'undefined') return;
        localStorage.removeItem('authToken');
        // Clear zustand persisted state
        localStorage.removeItem('auth-storage');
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

    private async request<T>(
        method: RequestMethod,
        path: string,
        data?: unknown,
        options: RequestOptions = {}
    ): Promise<T> {
        const token = this.getAuthToken();
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...options.headers,
        };

        if (token && !options.skipAuth) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const config: RequestInit = {
            method,
            headers,
        };

        if (data && method !== 'GET') {
            config.body = JSON.stringify(data);
        }

        const url = this.buildUrl(path, options.params);
        const response = await fetch(url, config);

        // Handle 401 Unauthorized - redirect to login
        if (response.status === 401 && !options.skipAuth) {
            this.clearAuthAndRedirect();
            throw { message: 'Session expired', status: 401 };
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
