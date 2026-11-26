/**
 * The interview, in plan mode, for an app and (since 2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md)
 * for a website from the interview, with the same forms, rounds and caps. A website's round may also hold Studio's own typed
 * questions (the facts a site needs: the forms' email, an address, opening hours; site/needs.ts `neededBatch`): a text box
 * instead of answers (`input`), its control `words`.
 *
 * The App interview, in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md): ask first, then plan,
 * the way Claude Code does before it writes a plan. Studio reads the person's description once, says back what it understood and
 * writes only that understanding (the app's name, what it is, who it is for, the modules and the people the description makes
 * clear). Then it asks a round of at most four questions about what changes the build and the description leaves open (sign-in and
 * accounts, the look, roles and what each may do, how the work moves, the rules), each with Studio's own pick already chosen; none
 * when the description truly settles everything, and then it writes the whole Brief and finishes. With the answers it writes the
 * whole Brief, and finishes, or asks one short follow-up round, only about something new the answers opened. After the second
 * round's answers it always finishes. A blank answer is the question's Studio pick. The forms live on interview messages
 * (`Message.form`): each round's questions, the person's answers to it, and the end ("done", with what Studio decided for them).
 *
 * Reading is lenient and writing is capped. A stored form is read with no limit on how many rounds, questions, answers or
 * decided lines it holds, so a cap changed later never turns a finished interview into one that looks unfinished; those caps
 * are kept where a form is written (the builder's tools, the API's delivery, `answersBodySchema`). Each question's own rules
 * (`batchQuestionSchema`: its tab, its words, its answers, its control and Studio's pick) apply when a form is read too, so
 * they may be loosened later but never tightened: a stored round that stopped reading would make its interview look
 * unfinished.
 */
import { z } from 'zod';
import { controlFault, isDecide, looseControl, parseControl, readAskControl, type AskControl } from './ask-control';
import { DIMENSIONS, type DimensionKey } from './coverage';
import { SITE_DIMENSIONS, type SiteDimensionKey } from './site/coverage';

// a question names a dimension of an app's Brief or of a website's (the two lists share a few keys)
const DIMENSION_KEYS = [...new Set([...DIMENSIONS.map((d) => d.key), ...SITE_DIMENSIONS.map((d) => d.key)])] as [DimensionKey | SiteDimensionKey, ...(DimensionKey | SiteDimensionKey)[]];

/**
 * An app interview asks at most two rounds (`MAX_ROUNDS`) of at most `MAX_QUESTIONS` questions each: the first after the
 * description, a short follow-up only when the first round's answers opened something new. A description that says everything
 * gets none. Kept where the questions are written (a round's `batch` is 1 or 2 there); a stored form is read whatever it holds.
 */
export const MAX_ROUNDS = 2;
export const MAX_QUESTIONS = 4;
/** A website's interview asks the same rounds as an app's (it is the same plan mode since 2026-11-26). */
export const SITE_MAX_ROUNDS = MAX_ROUNDS;

/* A website's typed facts and options (site/needs.ts): its own questions, not the app's round (`batchQuestionSchema`, below). */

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

/* The app's round: one card, a tab per question and a Review tab, Studio's pick already chosen on each. */

/**
 * How a question of the app's round is answered: the interview's own controls (ask-control.ts) without `words`, since every
 * tab of the card has an "Other" box for the person's own words.
 */
export const BATCH_KINDS = ['choice', 'confirm', 'multi', 'scale', 'number'] as const;
export type BatchKind = (typeof BATCH_KINDS)[number];
/**
 * A question as the card draws it: its tab (`header`) at most 16 characters; 2 to 4 answers to pick from, a scale 3 to 4
 * stops, a confirm exactly 2 (the yes first) and a number none (its range is the control).
 */
export const BATCH_LIMITS = { headerChars: 16, optionsMin: 2, optionsMax: 4, scaleMin: 3, scaleMax: 4 } as const;
/**
 * The caps kept where a form is written, never when one is read: Studio's read-back (`recap`) and summary, the lines of what
 * it decided, and the person's own words (each answer's Other box, and the note on the Review tab).
 */
export const FORM_LIMITS = { recapChars: 1200, summaryChars: 600, decided: 6, otherChars: 2000, noteChars: 4000 } as const;

/** How many answers a question of each kind has: least and most. */
const ANSWERS: Record<BatchKind, readonly [number, number]> = {
  choice: [BATCH_LIMITS.optionsMin, BATCH_LIMITS.optionsMax],
  confirm: [2, 2],
  multi: [BATCH_LIMITS.optionsMin, BATCH_LIMITS.optionsMax],
  scale: [BATCH_LIMITS.scaleMin, BATCH_LIMITS.scaleMax],
  number: [0, 0],
};
const isBatchKind = (k: string): k is BatchKind => (BATCH_KINDS as readonly string[]).includes(k);
const labelsOf = (q: { suggestions: { label: string }[] }) => q.suggestions.map((s) => s.label);

/** One answer of a question: its label, and a second line saying what Studio builds when it is picked. */
export const batchSuggestionSchema = z.object({
  label: z.string().min(1).max(60),
  detail: z.string().max(160).default(''),
});

/**
 * One question of the app's round, as the card draws it: a tab of its own (`header`), the question in one sentence, why it
 * matters (`lead`, '' for none), what it is about (a mention ref: `page:<screen>`, `role:<role>`, `rec:<record>`, or ''), how
 * it is answered (`control`, read against the answers' labels with `readAskControl`; a kind of `BATCH_KINDS`), and Studio's
 * own pick, which the card shows chosen: `pick` for a choice or a confirm (an index into `suggestions`), `control.on` for a
 * multi, `control.at` for a scale, `control.value` for a number. Parsed, `control` is the AskControl it reads as, and `pick`
 * is null on the kinds that keep their pick in the control.
 * The control is first read the way a per-turn question's is (ask-control.ts), because the model sends it that way: as JSON
 * text it is the object the text holds (`parseControl`), and its `on`, `at` and number fields may be text too (`looseControl`;
 * a multi with no `on` proposes nothing). No answer is "Decide for me": the card has its own Let Studio decide.
 */
export const batchQuestionSchema = z.object({
  /** camelCase, one per question of the round: the answers name their question by it. */
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, 'camelCase id').max(40),
  /** The tab: "Sign-in", "Payments". */
  header: z.string().min(1).max(BATCH_LIMITS.headerChars),
  question: z.string().min(1).max(240),
  lead: z.string().max(240).default(''),
  dimension: z.enum(DIMENSION_KEYS),
  about: z.string().default(''),
  control: z.preprocess((x) => looseControl(parseControl(x).value), z.unknown()),
  suggestions: z.array(batchSuggestionSchema).max(BATCH_LIMITS.optionsMax).default([]),
  pick: z.number().int().min(0).nullable().default(null),
  /**
   * A typed answer (a website's facts, asked by Studio itself: site/needs.ts `neededBatch`): the tab is a text box of this kind,
   * prefilled with `value` (Studio's pick: the account's email), with no answers to pick from; its control is `words`.
   */
  input: interviewInputSchema.optional(),
}).superRefine((q, ctx) => {
  // the round's own rules first (no "Decide for me", its kinds, its counts of answers), then the control's (ask-control.ts),
  // then Studio's pick
  const labels = labelsOf(q);
  if (labels.some(isDecide)) {
    ctx.addIssue({ code: 'custom', path: ['suggestions'], message: 'The card has its own Let Studio decide: leave "Decide for me" out of the answers' });
    return;
  }
  // a typed fact is a text box: its control is words, with no answers to pick from
  if (q.input) {
    const k = (q.control as { kind?: unknown } | null)?.kind;
    if (k !== 'words' || labels.length) ctx.addIssue({ code: 'custom', path: ['control'], message: 'A typed question (input) is {"kind":"words"} with no answers to pick from' });
    return;
  }
  const kind = (q.control as { kind?: unknown } | null)?.kind;
  if (typeof kind !== 'string' || !isBatchKind(kind)) {
    ctx.addIssue({ code: 'custom', path: ['control'], message: kind === 'words' ? "A question of the round has answers to pick from: its tab's Other box takes the person's own words" : `The control's kind is one of ${BATCH_KINDS.join(', ')}` });
    return;
  }
  const [least, most] = ANSWERS[kind];
  if (labels.length < least || labels.length > most) {
    ctx.addIssue({ code: 'custom', path: ['suggestions'], message: least === most ? `A ${kind} has ${least} answers; this has ${labels.length}` : `A ${kind} has ${least} to ${most} answers; this has ${labels.length}` });
    return;
  }
  const fault = controlFault(q.control, labels);
  if (fault) {
    ctx.addIssue({ code: 'custom', path: ['control'], message: fault });
    return;
  }
  if ((kind === 'choice' || kind === 'confirm') && (q.pick === null || q.pick >= labels.length)) {
    ctx.addIssue({ code: 'custom', path: ['pick'], message: `Studio's pick is one of the ${labels.length} answers, counted from 0` });
  }
}).transform((q) => {
  // a question that broke a rule above never gets here (the parse stops at its issues), so its control reads
  const control: AskControl = q.input ? { kind: 'words' } : readAskControl(q.control, labelsOf(q)) as AskControl;
  return { ...q, control, pick: control.kind === 'choice' || control.kind === 'confirm' ? q.pick : null };
});

/** What a typed question left blank keeps when Studio has nothing to prefill (an address, opening hours): the site goes without it for now. */
export const TYPED_BLANK = 'Leave it for now';

/**
 * The person's answer to one question: the labels they picked (`selected`), the number they set (`value`, on a number), and
 * their own words (`other`). A question with no answer in the list is blank: Studio keeps its pick.
 */
export const batchAnswerSchema = z.object({
  id: z.string().min(1),
  selected: z.array(z.string()).default([]),
  value: z.number().optional(),
  other: z.string().default(''),
});

export const messageFormSchema = z.discriminatedUnion('kind', [
  // `batch` is the round, counted from 1 (an app asks at most `MAX_ROUNDS`, which is kept where the form is written: read, any
  // whole number from 1 reads); `recap` is Studio's read-back of what it understood before it asks. An answers form carries the
  // batch of the round it answers
  z.object({ kind: z.literal('questions'), batch: z.number().int().min(1).default(1), recap: z.string().default(''), questions: z.array(batchQuestionSchema).min(1) }),
  z.object({ kind: z.literal('answers'), batch: z.number().int().min(1).default(1), questionsId: z.string(), answers: z.array(batchAnswerSchema), note: z.string().default('') }),
  // the end: Studio's summary, what it decided that the person may want to check (how people get in among them, when that was
  // Studio's call), and whether the Brief could be approved as it stood
  z.object({ kind: z.literal('done'), summary: z.string().default(''), decided: z.array(z.string()).default([]), ready: z.boolean().default(false) }),
]);

/** The answers as the page sends them (`POST :slug/answers`): this is where they are written, so the caps are kept here. */
export const answersBodySchema = z.object({
  questionsId: z.string().min(1),
  answers: z.array(batchAnswerSchema.extend({ other: z.string().max(FORM_LIMITS.otherChars).default('') })).max(MAX_QUESTIONS),
  note: z.string().max(FORM_LIMITS.noteChars).default(''),
});

export type InterviewOption = z.infer<typeof interviewOptionSchema>;
export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
export type InterviewAnswer = z.infer<typeof interviewAnswerSchema>;
export type BatchSuggestion = z.infer<typeof batchSuggestionSchema>;
export type BatchQuestion = z.infer<typeof batchQuestionSchema>;
export type BatchAnswer = z.infer<typeof batchAnswerSchema>;
export type MessageForm = z.infer<typeof messageFormSchema>;
export type AnswersBody = z.infer<typeof answersBodySchema>;

/**
 * Where an App interview stands, by its latest round: a second round asks and is worked on exactly as the first is.
 * reading: Studio is reading the description and writing what it understood · asking: the latest round waits for its answers ·
 * working: its answers are in and Studio is writing the plan (or a follow-up round) · done: the brief is written · stalled: a run
 * failed, nothing pending is being worked on (try again) · legacy: an older one-question-at-a-time interview that never finished.
 * An interview from before plan mode (the forms of 5daa526c) that never finished is legacy too: its questions form does not
 * read (it has no control), and its answers form, which still reads, counts only beside a round that reads. One that finished
 * still reads as done: its done form reads, with `ready` false.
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
  // answers are worked on only beside the round they answer. An older interview's answers still read but its questions do
  // not: it goes on below, where its Studio message, whose form does not read, makes it legacy
  if (lastForm?.kind === 'answers' && forms.some((f) => f?.kind === 'questions')) return thinking ? 'working' : 'stalled';
  // an older interview: questions without a form, or with one from before plan mode, which does not read
  const legacy = messages.some((m, i) => m.role === 'STUDIO' && !forms[i]);
  if (thinking) return 'reading';
  return legacy ? 'legacy' : 'stalled';
}

/** One round of an app's interview as its messages hold it: where its questions are (`at`, an index into the messages), its place (`batch`, from 1), the round, and its answers once they are in (`answersAt`: where). */
export type InterviewRound = { at: number; batch: number; recap: string; questions: BatchQuestion[]; answers: { at: number; answers: BatchAnswer[]; note: string } | null };

/**
 * The rounds of an app's interview, oldest first: each questions form that reads, with the first answers form after it and before
 * the next round (one that answers its questions by their message's id, when the messages have ids; by place when they do not).
 * A round's `batch` is its place, counted from 1, which is what the form was written with: an older form that said 1 for every
 * round still counts right. An older interview's questions, which do not read, are no round.
 */
export function roundsOf(messages: (FormMessage & { id?: string })[]): InterviewRound[] {
  const forms = messages.map(formOf);
  const rounds: InterviewRound[] = [];
  forms.forEach((f, i) => {
    if (f?.kind === 'questions') rounds.push({ at: i, batch: rounds.length + 1, recap: f.recap, questions: f.questions, answers: null });
    else if (f?.kind === 'answers') {
      const r = rounds.at(-1);
      const id = messages[r?.at ?? -1]?.id;
      if (r && !r.answers && (id === undefined || f.questionsId === id)) r.answers = { at: i, answers: f.answers, note: f.note };
    }
  });
  return rounds;
}

/** Studio's own pick for a question, in words: what a blank answer keeps ("Ask them to rebook", "The patient, The physio", "45 minutes"). */
export function studioPick(q: BatchQuestion): string {
  // a typed fact: what Studio prefilled (the account's email), else nothing for now
  if (q.input) return q.input.value?.trim() || TYPED_BLANK;
  const labels = labelsOf(q);
  const c = q.control;
  switch (c.kind) {
    case 'multi': return c.on.length ? c.on.map((i) => labels[i]).filter(Boolean).join(', ') : 'None';
    case 'scale': return labels[c.at] ?? '';
    case 'number': return `${c.value} ${c.unit}`;
    default: return q.pick !== null ? labels[q.pick] ?? '' : '';
  }
}

/**
 * An answer in words, and whether the words are Studio's: what the person picked, the number they set (with its unit) and
 * their own words, joined by "; ". A question with no answer, or with nothing in its answer, keeps Studio's pick (`studio`);
 * a multi answered with nothing ticked is the person's own "None".
 */
export function answerWords(q: BatchQuestion, a?: BatchAnswer | null): { words: string; studio: boolean } {
  if (a) {
    const own = [
      ...a.selected.map((s) => s.trim()).filter(Boolean),
      ...(q.control.kind === 'number' && typeof a.value === 'number' && Number.isFinite(a.value) ? [`${a.value} ${q.control.unit}`] : []),
      ...(a.other.trim() ? [a.other.trim()] : []),
    ];
    if (own.length) return { words: own.join('; '), studio: false };
    if (q.control.kind === 'multi') return { words: 'None', studio: false };
  }
  return { words: studioPick(q), studio: true };
}

/**
 * The answers as plain lines, for the transcript and for any reader without the form: "Header: words", "Header: Studio’s pick (words)",
 * "Also: note". A follow-up round's (`batch` 2 or more) are headed "Follow-up:", so a reader of the words alone tells the two rounds apart.
 */
export function answersText(questions: BatchQuestion[], answers: BatchAnswer[], note = '', batch = 1): string {
  const lines = batch > 1 ? ['Follow-up:'] : [];
  lines.push(...questions.map((q) => {
    const { words, studio } = answerWords(q, answers.find((x) => x.id === q.id));
    // a typed fact left blank: what Studio prefilled, or nothing for now
    if (q.input && studio) return `${q.header}: ${words === TYPED_BLANK ? 'left for now' : `${words} (as prefilled)`}`;
    return `${q.header}: ${studio ? (words ? `Studio’s pick (${words})` : 'Studio’s pick') : words}`;
  }));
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
 * "Kept: Job — customer, address, problem, urgency…", "Areas: Bookings, Patients, Billing"). Null when the change is not
 * worth a line.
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
    case 'modules': {
      // the parts of the app: the whole list, or one part added (a part's own summary or records say nothing worth a line)
      if (head.length > 2) return null;
      const names = (one ? [label(value)] : list(value)).filter(Boolean);
      return names.length ? `Areas: ${many(names)}` : null;
    }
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
