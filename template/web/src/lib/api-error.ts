/**
 * API Error Handler
 * Centralized error handling with toast notifications
 */

import { toast } from 'sonner';

/** Standard API error structure */
export interface ApiError {
  message: string;
  statusCode?: number;
  error?: string;
  details?: Record<string, string[]>;
}

/** Parse error response from API */
export function parseApiError(error: unknown): ApiError {
  // Handle Fetch/Network errors
  if (error instanceof TypeError && error.message === 'Failed to fetch') {
    return {
      message: 'Unable to connect to server. Please check your connection.',
      statusCode: 0,
    };
  }

  // Handle structured API errors
  if (error && typeof error === 'object' && 'message' in error) {
    return error as ApiError;
  }

  // Handle Error instances
  if (error instanceof Error) {
    return { message: error.message };
  }

  // Fallback
  return { message: 'An unexpected error occurred' };
}

/** Show error toast with appropriate styling */
export function showErrorToast(error: unknown, fallbackMessage = 'An error occurred') {
  const apiError = parseApiError(error);

  // Handle validation errors with details
  if (apiError.details) {
    const firstField = Object.keys(apiError.details)[0];
    const firstError = apiError.details[firstField]?.[0];
    toast.error(firstError ?? apiError.message);
    return;
  }

  // Handle specific status codes
  switch (apiError.statusCode) {
    case 401:
      toast.error('Session expired. Please log in again.');
      break;
    case 403:
      toast.error('You do not have permission to perform this action.');
      break;
    case 404:
      toast.error('The requested resource was not found.');
      break;
    case 422:
      toast.error(apiError.message || 'Validation failed.');
      break;
    case 500:
      toast.error('Server error. Please try again later.');
      break;
    default:
      toast.error(apiError.message || fallbackMessage);
  }
}

/** Show success toast */
export function showSuccessToast(message: string) {
  toast.success(message);
}

/** Show info toast */
export function showInfoToast(message: string) {
  toast.info(message);
}

/** Show warning toast */
export function showWarningToast(message: string) {
  toast.warning(message);
}

/** Show loading toast with promise */
export function showLoadingToast<T>(
  promise: Promise<T>,
  messages: { loading: string; success: string; error?: string }
): Promise<T> {
  toast.promise(promise, {
    loading: messages.loading,
    success: messages.success,
    error: (err) => parseApiError(err).message || messages.error || 'Operation failed',
  });
  return promise;
}
