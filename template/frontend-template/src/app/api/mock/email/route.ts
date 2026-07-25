/**
 * Email mock route handler (mock seam). In-memory mailbox; PATCH toggles
 * read/starred, POST composes into Sent. Resets on server restart.
 */

import { NextResponse } from 'next/server';

import { seedEmails } from '@/lib/mock/email/data';
import { composeSchema, patchEmailSchema, type Email } from '@/lib/mock/email/schema';

let emails: Email[] = structuredClone(seedEmails);

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(emails);
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = patchEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { id, read, starred } = parsed.data;
  emails = emails.map((e) =>
    e.id === id ? { ...e, ...(read !== undefined ? { read } : {}), ...(starred !== undefined ? { starred } : {}) } : e
  );
  return NextResponse.json(emails);
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = composeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { to, subject, body: text } = parsed.data;
  const email: Email = {
    id: `m${emails.length}-${Math.round(performance.now())}`,
    folder: 'sent',
    from: { name: 'Alex Morgan', email: 'alex@codecraft.dev' },
    subject: subject || '(no subject)',
    snippet: text.slice(0, 80),
    body: `To: ${to}\n\n${text}`,
    time: 'Just now',
    read: true,
    starred: false,
  };
  emails = [email, ...emails];
  return NextResponse.json(emails);
}
