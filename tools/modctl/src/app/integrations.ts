/**
 * Third-party integrations are not built yet (sign-in with Google, real payments, SMS, calendar sync …). A spec that
 * asks for one is refused with what to use instead (the seam the integration will plug into later), never with a
 * bare "Unrecognized key". Studio's catalogue reads the same list, so its agents know these from the start.
 */
import { pointer } from './diagnostics';

export interface Integration {
  id: string;
  /** what was asked for, as a person would say it */
  what: string;
  /** what the app does instead today */
  instead: string;
  /** keys that ask for it: under an object at `parent` (a JSON pointer, `#/backend`) */
  keys?: { parent: RegExp; key: RegExp }[];
  /** values that ask for it: a list item at `at` (a notification channel) */
  values?: { at: RegExp; value: RegExp }[];
}

const STEP = /\/steps\/\d+$/;

export const INTEGRATIONS: readonly Integration[] = [
  {
    id: 'oauth',
    what: 'Signing in with Google, Apple, Microsoft, GitHub or company SSO',
    instead: 'Apps sign in with an email and password; magic links and two-factor codes come with the account features (backend.auth).',
    keys: [
      { parent: /^#\/(frontend|backend)\/auth$/, key: /^(providers|oauth|social|sso|saml|oidc|google|apple|microsoft|github)$/ },
      { parent: /^#\/backend$/, key: /^(oauth|sso|saml|oidc|socialLogin)$/ },
    ],
  },
  {
    id: 'payments',
    what: 'A real payment provider (Stripe, PayPal, Square, Adyen …)',
    instead: 'Payments are simulated: a checkout workflow takes a test card and keeps the payment records; a provider adapter plugs in there later.',
    keys: [{ parent: /^#\/backend$/, key: /^(payments|stripe|paypal|square|adyen|braintree|razorpay)$/ }],
  },
  {
    id: 'webhooks',
    what: 'Receiving webhooks from other services',
    instead: 'Other systems and devices call the app with API keys (backend.apiKeys) through its procedures.',
    keys: [{ parent: /^#\/backend$/, key: /^(webhooks|incomingWebhooks)$/ }],
  },
  {
    id: 'email-provider',
    what: 'A real email provider (SMTP, Resend, SendGrid, SES …)',
    instead: 'Email goes through the Outbox (backend.emails, notify channels ["email"], the email step) and shows in the dev Mailbox; a provider adapter plugs in there later.',
    keys: [{ parent: /^#\/backend$/, key: /^(smtp|mailer|mail|sendgrid|resend|ses|mailgun|postmark)$/ }],
  },
  {
    id: 'sms',
    what: 'Sending text messages, WhatsApp messages or phone push notifications',
    instead: 'Notifications reach people in the app and by email (notify channels ["app", "email"]); SMS and push will plug into the same Outbox.',
    keys: [
      { parent: /^#\/backend$/, key: /^(sms|twilio|whatsapp|push|fcm|apns)$/ },
      { parent: STEP, key: /^(sms|whatsapp|push)$/ },
    ],
    values: [{ at: /\/channels\/\d+$/, value: /^(sms|whatsapp|push)$/ }],
  },
  {
    id: 'outbound-calls',
    what: 'Calling other services over the network (outgoing webhooks, HTTP requests)',
    instead: 'It will plug into the Outbox as a webhook channel; inside the app, use steps, procedures and background jobs.',
    keys: [{ parent: STEP, key: /^(webhook|http|fetch|request|callApi)$/ }],
    values: [{ at: /\/channels\/\d+$/, value: /^webhook$/ }],
  },
  {
    id: 'calendar-sync',
    what: 'Syncing with Google or Outlook calendars',
    instead: 'Records download as calendar files and can be subscribed to as a feed (ui.ics).',
    keys: [{ parent: /^#\/backend$/, key: /^(googleCalendar|outlookCalendar|calendarSync|caldav)$/ }],
  },
  {
    id: 'maps-services',
    what: 'Looking up addresses, routes or places (geocoding)',
    instead: 'Addresses are typed in (an address field) and places picked on the map (a geo field); distances are straight-line.',
    keys: [{ parent: /^#\/backend$/, key: /^(geocoding|geocoder|routing|places|googleMaps|mapbox)$/ }],
  },
  {
    id: 'storage',
    what: 'Storing files with a cloud service or CDN (S3, Cloudinary …)',
    instead: "Files are kept on the app server's disk behind a storage adapter (file and image fields, attachments).",
    keys: [{ parent: /^#\/backend$/, key: /^(storage|s3|cloudinary|cdn)$/ }],
  },
  {
    id: 'captcha',
    what: 'A captcha service (reCAPTCHA, hCaptcha, Turnstile)',
    instead: 'Public forms are protected by a hidden honeypot field and rate limits.',
    keys: [{ parent: /^#\/(backend|frontend)$/, key: /^(captcha|recaptcha|hcaptcha|turnstile)$/ }],
  },
  {
    id: 'ai',
    what: 'Adding AI features (summaries, answers, suggestions, speech to text)',
    instead: 'It will be the first integration added, through a server-side adapter.',
    keys: [{ parent: /^#\/backend$/, key: /^(ai|llm|openai|anthropic|assistant)$/ }],
  },
];

/** The refusal: what was asked, that it is an integration, and what the app does instead. */
export const refusal = (i: Integration): string => `${i.what} is a third-party integration we don't build yet. ${i.instead}`;

export interface Asked {
  integration: Integration;
  /** where it was asked (`#/backend/payments`) */
  pointer: string;
  /** a whole step or list item asks for it: every other complaint about it is noise */
  whole?: string;
}

/** Every place a spec file asks for an integration. */
export function integrationsAsked(raw: unknown): Asked[] {
  const out: Asked[] = [];
  const walk = (x: unknown, path: PropertyKey[]): void => {
    if (Array.isArray(x)) {
      x.forEach((v, i) => {
        const at = pointer([...path, i]);
        if (typeof v === 'string') {
          const hit = INTEGRATIONS.find((g) => g.values?.some((r) => r.at.test(at) && r.value.test(v)));
          if (hit) out.push({ integration: hit, pointer: at, whole: at });
        }
        walk(v, [...path, i]);
      });
      return;
    }
    if (!x || typeof x !== 'object') return;
    const parent = pointer(path);
    for (const [k, v] of Object.entries(x)) {
      const hit = INTEGRATIONS.find((g) => g.keys?.some((r) => r.parent.test(parent) && r.key.test(k)));
      if (hit) out.push({ integration: hit, pointer: pointer([...path, k]), ...(STEP.test(parent) ? { whole: parent } : {}) });
      else walk(v, [...path, k]);
    }
  };
  walk(raw, []);
  return out;
}
