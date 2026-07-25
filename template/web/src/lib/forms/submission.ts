export type FormProvider = 'log' | 'webhook';

export interface SubmitFormPayload {
  formId: string;
  payload: Record<string, unknown>;
  sourcePath?: string;
  userAgent?: string;
}

export interface SubmitFormResult {
  accepted: true;
  provider: FormProvider;
}

export class FormSubmissionError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: 'invalid_form' | 'invalid_payload' | 'provider_error' | 'provider_config'
  ) {
    super(message);
    this.name = 'FormSubmissionError';
  }
}

function normalizeFormId(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!normalized) {
    throw new FormSubmissionError('Form id is required.', 400, 'invalid_form');
  }

  return normalized;
}

function parseAllowedForms(): Set<string> | null {
  const raw = process.env.FORM_ALLOWED_FORMS?.trim();
  if (!raw) return null;

  const values = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => normalizeFormId(entry))
    .filter(Boolean);

  return values.length > 0 ? new Set(values) : null;
}

function resolveProvider(): FormProvider {
  const raw = process.env.FORM_PROVIDER?.trim().toLowerCase();
  if (!raw || raw === 'log') return 'log';
  if (raw === 'webhook') return 'webhook';
  throw new FormSubmissionError(`Unsupported FORM_PROVIDER \"${raw}\".`, 500, 'provider_config');
}

function truncateString(value: string, maxLength = 4000): string {
  if (value.length <= maxLength) return value;
  return value.slice(0, maxLength);
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null) return null;
  if (typeof value === 'string') return truncateString(value.trim());
  if (typeof value === 'number' || typeof value === 'boolean') return value;

  if (Array.isArray(value)) {
    if (depth >= 2) return value.slice(0, 20).map((item) => String(item));
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (depth >= 2) return '[object]';
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = sanitizeValue(nested, depth + 1);
    }
    return out;
  }

  return String(value);
}

function sanitizePayload(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new FormSubmissionError('Request body must be an object.', 400, 'invalid_payload');
  }

  const entries = Object.entries(payload as Record<string, unknown>);
  if (entries.length === 0) {
    throw new FormSubmissionError('Request body cannot be empty.', 400, 'invalid_payload');
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    const normalizedKey = key.trim();
    if (!normalizedKey) continue;
    out[normalizedKey] = sanitizeValue(value);
  }

  if (Object.keys(out).length === 0) {
    throw new FormSubmissionError('Request body cannot be empty.', 400, 'invalid_payload');
  }

  return out;
}

async function submitToWebhook(submission: {
  formId: string;
  payload: Record<string, unknown>;
  sourcePath?: string;
  userAgent?: string;
  submittedAt: string;
}): Promise<void> {
  const webhookUrl = process.env.FORM_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    throw new FormSubmissionError(
      'FORM_WEBHOOK_URL is required when FORM_PROVIDER=webhook.',
      500,
      'provider_config'
    );
  }

  const authHeaderName = process.env.FORM_WEBHOOK_AUTH_HEADER?.trim() || 'Authorization';
  const authHeaderValue = process.env.FORM_WEBHOOK_AUTH_TOKEN?.trim();

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authHeaderValue ? { [authHeaderName]: authHeaderValue } : {}),
    },
    body: JSON.stringify(submission),
  });

  if (!response.ok) {
    throw new FormSubmissionError(
      `Webhook provider responded with status ${response.status}.`,
      502,
      'provider_error'
    );
  }
}

async function submitToLog(submission: {
  formId: string;
  payload: Record<string, unknown>;
  sourcePath?: string;
  userAgent?: string;
  submittedAt: string;
}): Promise<void> {
  console.info('[forms] submission received', JSON.stringify(submission));
}

export async function submitForm(payload: SubmitFormPayload): Promise<SubmitFormResult> {
  const formId = normalizeFormId(payload.formId);
  const allowedForms = parseAllowedForms();

  if (allowedForms && !allowedForms.has(formId)) {
    throw new FormSubmissionError(`Form \"${formId}\" is not allowed.`, 403, 'invalid_form');
  }

  const provider = resolveProvider();
  const sanitizedPayload = sanitizePayload(payload.payload);
  const normalizedSubmission = {
    formId,
    payload: sanitizedPayload,
    sourcePath: payload.sourcePath,
    userAgent: payload.userAgent,
    submittedAt: new Date().toISOString(),
  };

  if (provider === 'webhook') {
    await submitToWebhook(normalizedSubmission);
  } else {
    await submitToLog(normalizedSubmission);
  }

  return {
    accepted: true,
    provider,
  };
}

export function toFormSubmissionError(error: unknown): FormSubmissionError {
  if (error instanceof FormSubmissionError) return error;
  return new FormSubmissionError('Form submission failed.', 500, 'provider_error');
}
