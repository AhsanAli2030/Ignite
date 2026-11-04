import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { formRoutes } from '@/site/form-routes';
import { forms } from '@/site/forms';
import { site } from '@/site/config';
import { fieldError, fieldText, HONEYPOT } from '../form-rules';
import type { SiteFormDef } from '../types';

/** Handles POST /api/forms/[form]. Server code only: it reads the recipients (src/site/form-routes.ts). */

const MAX_BODY_BYTES = 64 * 1024;
const LIMITS = [
  { window: 60_000, max: 5 },
  { window: 3_600_000, max: 30 },
];

type Reply = { ok: boolean; message: string; fields?: Record<string, string> };

function reply(status: number, body: Reply, headers?: HeadersInit) {
  return Response.json(body, { status, headers });
}

/** The body as text, or null if it is over the limit. Checks the declared length first, and counts the real bytes either way. */
async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (declared > MAX_BODY_BYTES) return null;
  if (!request.body) return '';

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// On globalThis so a dev server's hot reload doesn't reset the counts.
const store = globalThis as typeof globalThis & { __kitFormHits?: Map<string, number[]> };
const hits = (store.__kitFormHits ??= new Map<string, number[]>());
const HITS_KEPT = 20_000;

/** Records this post unless it is over the limit. Returns the seconds to wait when it is. */
function overLimit(ip: string, form: string): number | null {
  const now = Date.now();
  const longest = LIMITS[LIMITS.length - 1].window;
  const key = `${ip}|${form}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < longest);

  for (const { window, max } of LIMITS) {
    const inWindow = recent.filter((t) => now - t < window);
    if (inWindow.length >= max) {
      hits.set(key, recent);
      return Math.ceil((inWindow[0] + window - now) / 1000);
    }
  }

  recent.push(now);
  hits.set(key, recent);

  // A flood of invented addresses must not grow this for ever.
  if (hits.size > HITS_KEPT) {
    for (const [k, times] of hits) {
      if (!times.some((t) => now - t < longest)) hits.delete(k);
    }
    if (hits.size > HITS_KEPT) hits.clear();
  }
  return null;
}

interface Message {
  id: string;
  form: string;
  formTitle: string;
  at: string;
  to: string;
  fields: { key: string; label: string; value: string }[];
  delivered: 'smtp' | 'outbox';
}

/** Writes the message to .outbox/, which Studio's preview shows as the Inbox. False if it couldn't (a read-only disk). */
async function writeOutbox(file: string, message: Message): Promise<boolean> {
  try {
    const dir = path.join(/* turbopackIgnore: true */ process.cwd(), '.outbox');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(/* turbopackIgnore: true */ dir, file), `${JSON.stringify(message, null, 2)}\n`);
    return true;
  } catch (error) {
    console.error(`Forms: could not write ${file} to .outbox`, error);
    return false;
  }
}

/** The SMTP address with time limits (nodemailer reads options from its query), so a dead server can't hold a visitor's request open. */
function withTimeouts(smtpUrl: string): string {
  const url = new URL(smtpUrl);
  for (const [option, ms] of [['connectionTimeout', '10000'], ['greetingTimeout', '10000'], ['socketTimeout', '20000']]) {
    if (!url.searchParams.has(option)) url.searchParams.set(option, ms);
  }
  return url.toString();
}

async function sendEmail(smtpUrl: string, def: SiteFormDef, message: Message): Promise<void> {
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport(withTimeouts(smtpUrl));
  const replyTo = def.fields.find((f) => f.type === 'email' && message.fields.some((m) => m.key === f.key && m.value));
  const lines = message.fields.map((f) => {
    const label = /[?!.:]$/.test(f.label.trim()) ? f.label : `${f.label}:`;
    return f.value.includes('\n') ? `${label}\n${f.value}` : `${label} ${f.value}`;
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM || `no-reply@${new URL(smtpUrl).hostname}`,
    to: message.to,
    replyTo: replyTo ? message.fields.find((m) => m.key === replyTo.key)?.value : undefined,
    subject: `${def.title} — ${site.name}`,
    text: `${lines.join('\n')}\n`,
  });
}

function askToEmail(): string {
  const email = site.contact?.email;
  return email ? `The message could not be sent. Please email ${email} instead.` : 'The message could not be sent. Please try again later.';
}

export async function handleFormPost(request: Request, form: string): Promise<Response> {
  const def = Object.hasOwn(forms, form) ? forms[form] : undefined;
  if (!def) return reply(404, { ok: false, message: 'This form does not exist.' });

  const raw = await readBody(request);
  if (raw === null) return reply(413, { ok: false, message: 'That message is too long to send. Shorten it and try again.' });

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, message: 'The form could not be read. Reload the page and try again.' });
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return reply(400, { ok: false, message: 'The form could not be read. Reload the page and try again.' });
  }
  const body = data as Record<string, unknown>;
  const success = def.success || 'Your message has been sent.';

  // A bot gets the same answer as a person, so it learns nothing, and nothing is kept.
  const trap = Object.hasOwn(body, HONEYPOT) ? body[HONEYPOT] : '';
  if (trap !== null && String(trap).trim() !== '') return reply(201, { ok: true, message: success });

  const problems: Record<string, string> = {};
  for (const field of def.fields) {
    const value = Object.hasOwn(body, field.key) ? body[field.key] : undefined;
    const problem = fieldError(field, value);
    if (problem) problems[field.key] = problem;
  }
  if (Object.keys(problems).length) return reply(400, { ok: false, message: 'Check the highlighted fields and try again.', fields: problems });

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const wait = overLimit(ip, form);
  if (wait !== null) {
    return reply(429, { ok: false, message: 'Too many messages from this address. Wait a little and try again.' }, { 'retry-after': String(wait) });
  }

  const stamp = Date.now();
  const id = `${stamp}-${form}-${randomBytes(3).toString('hex')}`;
  const file = `${id}.json`;
  const message: Message = {
    id,
    form,
    formTitle: def.title,
    at: new Date(stamp).toISOString(),
    to: process.env.MAIL_TO || (Object.hasOwn(formRoutes, form) ? formRoutes[form] : ''),
    fields: def.fields.map((field) => ({ key: field.key, label: field.label, value: fieldText(field, body[field.key]) })),
    delivered: 'outbox',
  };

  // Written before sending, so a stalled mail server can't lose the message.
  const stored = await writeOutbox(file, message);

  // A Studio preview never sends email and never fails: its outbox is the Inbox.
  const preview = process.env.STUDIO_PREVIEW === '1';
  const smtpUrl = process.env.SMTP_URL;
  if (smtpUrl && !preview) {
    try {
      await sendEmail(smtpUrl, def, message);
    } catch (error) {
      console.error(`Forms: could not send "${form}" by SMTP; the message stays in .outbox`, error);
      return reply(502, { ok: false, message: askToEmail() });
    }
    await writeOutbox(file, { ...message, delivered: 'smtp' });
    return reply(201, { ok: true, message: success });
  }

  if (!stored && !preview) return reply(503, { ok: false, message: askToEmail() });
  return reply(201, { ok: true, message: success });
}
