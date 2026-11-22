/**
 * The App interview: Studio reads the person's description once, writes the Brief, and asks only what it can't
 * decide — all at once, as one form (a header, a question, 2–4 options, single or multiple choice, and "Other").
 * The person answers once; Studio records the answers and the interview is done. A second, short form only when an
 * answer leaves something critical unbuildable. The forms live on interview messages (`Message.form`).
 */
import { z } from 'zod';
import { DIMENSIONS, type DimensionKey } from './coverage';
import { SITE_DIMENSIONS, type SiteDimensionKey } from './site/coverage';

// a question names a dimension of an app's Brief or of a website's (the two lists share a few keys)
const DIMENSION_KEYS = [...new Set([...DIMENSIONS.map((d) => d.key), ...SITE_DIMENSIONS.map((d) => d.key)])] as [DimensionKey | SiteDimensionKey, ...(DimensionKey | SiteDimensionKey)[]];

/**
 * A safety net, never a target: the interviewer decides how many rounds an interview needs (a detailed description
 * may need none, a one-line idea two or three). Each round is one form with all of that round's questions.
 */
export const MAX_ROUNDS = 5;
export const MAX_QUESTIONS = 10;
/** A website's interview: one form of what its description leaves open, and one more only if the answers open something. */
export const SITE_MAX_ROUNDS = 2;

export const interviewOptionSchema = z.object({
  label: z.string().min(1).max(60),
  description: z.string().max(240).default(''),
});

/** A fact the person types (a website's email, its address): a text box instead of options, prefilled with `value`. */
export const interviewInputSchema = z.object({
  kind: z.enum(['email', 'phone', 'text']),
  placeholder: z.string().max(80).optional(),
  value: z.string().max(200).optional(),
});

export const interviewQuestionSchema = z.object({
  id: z.string().min(1).max(40),
  /** A short chip: "Payments", "Sign-in". */
  header: z.string().min(1).max(16),
  question: z.string().min(1),
  dimension: z.enum(DIMENSION_KEYS),
  /** 2–4 choices; none for a typed fact (`input`). */
  options: z.array(interviewOptionSchema).max(4).default([]),
  multiSelect: z.boolean().default(false),
  /** The option label Studio would pick. */
  recommended: z.string().optional(),
  input: interviewInputSchema.optional(),
}).refine((q) => !!q.input || q.options.length >= 2, { message: 'A question needs 2–4 options, or a typed answer (input)', path: ['options'] });

export const interviewAnswerSchema = z.object({
  id: z.string().min(1),
  /** Option labels the person picked. */
  selected: z.array(z.string()).default([]),
  /** What they typed under "Other". */
  other: z.string().max(4000).default(''),
});

export const messageFormSchema = z.discriminatedUnion('kind', [
  // `batch` is the round; `recap` is Studio's read-back of what it understood before it asks (older forms: intro only)
  z.object({ kind: z.literal('questions'), batch: z.number().int().min(1).max(MAX_ROUNDS), intro: z.string().default(''), recap: z.string().default(''), questions: z.array(interviewQuestionSchema).min(1).max(MAX_QUESTIONS) }),
  z.object({ kind: z.literal('answers'), batch: z.number().int().min(1).max(MAX_ROUNDS), questionsId: z.string(), answers: z.array(interviewAnswerSchema), note: z.string().default('') }),
  z.object({ kind: z.literal('done'), summary: z.string().default(''), decided: z.array(z.string()).default([]) }),
]);

export const answersBodySchema = z.object({
  questionsId: z.string().min(1),
  answers: z.array(interviewAnswerSchema).max(MAX_QUESTIONS),
  note: z.string().max(4000).default(''),
});

export type InterviewOption = z.infer<typeof interviewOptionSchema>;
export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
export type InterviewAnswer = z.infer<typeof interviewAnswerSchema>;
export type MessageForm = z.infer<typeof messageFormSchema>;
export type AnswersBody = z.infer<typeof answersBodySchema>;

/**
 * Where an App interview stands.
 * reading: Studio is reading the description (or the answers) and writing the brief · asking: a form waits for answers ·
 * working: the answers are in and being recorded · done: the brief is written · stalled: a run failed, nothing pending
 * is being worked on (try again) · legacy: an older one-question-at-a-time interview that never finished.
 */
export type InterviewState = 'reading' | 'asking' | 'working' | 'done' | 'stalled' | 'legacy';

type FormMessage = { role: string; form?: unknown };

export function formOf(m: FormMessage): MessageForm | null {
  if (!m.form) return null;
  const r = messageFormSchema.safeParse(m.form);
  return r.success ? r.data : null;
}

export function interviewStateOf(messages: FormMessage[], thinking: boolean): InterviewState {
  const forms = messages.map(formOf);
  if (forms.some((f) => f?.kind === 'done')) return 'done';
  const last = messages.length - 1;
  const lastForm = forms[last];
  if (lastForm?.kind === 'questions') return 'asking';
  if (lastForm?.kind === 'answers') return thinking ? 'working' : 'stalled';
  // an older interview: questions without a form
  const legacy = messages.some((m, i) => m.role === 'STUDIO' && !forms[i]);
  if (thinking) return 'reading';
  return legacy ? 'legacy' : 'stalled';
}

/** The answers as plain lines, for the transcript and for any reader without the form. */
export function answersText(questions: InterviewQuestion[], answers: InterviewAnswer[], note = ''): string {
  const lines = questions.map((q) => {
    const a = answers.find((x) => x.id === q.id);
    const picked = [...(a?.selected ?? []), ...(a?.other.trim() ? [a.other.trim()] : [])];
    return `${q.header}: ${picked.length ? picked.join('; ') : 'Studio decides'}`;
  });
  if (note.trim()) lines.push(`Also: ${note.trim()}`);
  return lines.join('\n');
}

const label = (v: unknown) => (v && typeof v === 'object' ? String((v as { label?: unknown; title?: unknown; name?: unknown; text?: unknown; when?: unknown }).label ?? (v as { title?: unknown }).title ?? (v as { name?: unknown }).name ?? (v as { text?: unknown }).text ?? (v as { when?: unknown }).when ?? '') : '');
const fieldsOf = (v: unknown) => {
  const fs = (v as { fields?: { label?: string; key?: string }[] })?.fields;
  return Array.isArray(fs) && fs.length ? ` — ${fs.slice(0, 6).map((f) => (f.label ?? f.key ?? '').toLowerCase()).filter(Boolean).join(', ')}${fs.length > 6 ? '…' : ''}` : '';
};
const HOW: Record<string, string> = { self: 'signs up themselves', invite: 'is invited', created: 'has an account from the start' };

/**
 * A brief change in plain words, for the live feed of what Studio is noting as it reads ("People: Office, Plumber",
 * "Kept: Job — customer, address, problem, urgency…"). Null when the change is not worth a line.
 */
export function describePatch(path: string, value: unknown): string | null {
  const head = path.split('.');
  const list = (xs: unknown) => (Array.isArray(xs) ? xs.map(label).filter(Boolean) : []);
  const many = (xs: string[]) => (xs.length > 5 ? `${xs.slice(0, 5).join(', ')} +${xs.length - 5}` : xs.join(', '));
  const one = head[head.length - 1] === '-' || /^\d+$/.test(head[head.length - 1] ?? '');
  switch (head[0]) {
    case 'app':
      if (head[1] === 'name' && typeof value === 'string') return `Named it ${value}`;
      if (head[1] === 'oneLiner' && typeof value === 'string') return `In short: ${value}`;
      if (head[1] === 'publicSite') return value === 'none' ? 'Opens on its sign-in page; nothing public' : value === 'pages' ? 'Some pages open to the public' : 'A public website in front';
      if (head[1] === 'currency' && typeof value === 'string') return `Prices in ${value}`;
      if (!head[1] && value && typeof value === 'object') return (value as { name?: string }).name ? `Named it ${(value as { name: string }).name}` : null;
      return null;
    case 'context':
      if (head[1] === 'industry' && typeof value === 'string' && value) return `Industry: ${value}`;
      if (!head[1] && value && typeof value === 'object' && (value as { industry?: string }).industry) return `Industry: ${(value as { industry: string }).industry}`;
      return null;
    case 'roles': {
      const names = one ? [label(value)] : list(value);
      return names.filter(Boolean).length ? `People: ${many(names.filter(Boolean))}` : null;
    }
    case 'access': {
      const a = (head[1] ? { [head[1]]: value } : value) as { signIn?: string; signUp?: { role: string; how: string }[] };
      if (a?.signIn === 'none') return 'Sign-in: none — the app opens straight away';
      if (Array.isArray(a?.signUp) && a.signUp.length) return `Sign-in: ${a.signUp.map((s) => `${s.role} ${HOW[s.how] ?? s.how}`).join('; ')}`;
      return 'Sign-in and accounts settled';
    }
    case 'records':
      if (head.length > 2) return null;
      if (one) return label(value) ? `Keeps: ${label(value)}${fieldsOf(value)}` : null;
      return list(value).length ? `Keeps: ${many(list(value))}` : null;
    case 'lifecycles': {
      const ls = (one ? [value] : Array.isArray(value) ? value : []) as { record?: string; states?: { label?: string }[] }[];
      const lines = ls.filter((l) => l?.record && l.states?.length).map((l) => `${l.record}: ${l.states!.map((s) => s.label).join(' → ')}`);
      return lines.length ? `Steps — ${lines.join(' · ')}` : null;
    }
    case 'rules': {
      const rs = one ? [label(value)] : list(value);
      return rs.length ? (rs.length === 1 ? `Rule: ${rs[0]}` : `${rs.length} rules, e.g. “${rs[0]}”`) : null;
    }
    case 'screens': {
      const ss = one ? [label(value)] : list(value);
      return ss.length ? `Screens: ${many(ss)}` : null;
    }
    case 'components': {
      const cs = (one ? [value] : Array.isArray(value) ? value : []) as { ask?: string }[];
      return cs.length ? `On screen: ${cs.map((c) => c.ask).filter(Boolean).slice(0, 2).join(' · ')}` : null;
    }
    case 'notifications': {
      const ns = one ? [label(value)] : list(value);
      return ns.length ? `Alerts: ${many(ns)}` : null;
    }
    case 'reports': {
      const rs = one ? [label(value)] : list(value);
      return rs.length ? `Reports: ${many(rs)}` : null;
    }
    case 'notNeeded':
      return Array.isArray(value) && value.length ? `Not needed: ${value.join(' and ')}` : null;
    case 'design':
      if (head[1] === 'direction' || (!head[1] && (value as { direction?: string })?.direction)) {
        const d = head[1] ? String(value) : String((value as { direction: string }).direction);
        return d.startsWith('Studio designs') ? 'The look: an original design, made for this app' : `The look: ${d}`;
      }
      return null;
    case 'demo': {
      const ps = (head[1] === 'personas' ? (one ? [value] : value) : (value as { personas?: unknown })?.personas) as { name?: string }[] | undefined;
      return Array.isArray(ps) && ps.length ? `Demo people: ${many(ps.map((p) => p.name ?? '').filter(Boolean))}` : null;
    }
    default:
      return null;
  }
}
