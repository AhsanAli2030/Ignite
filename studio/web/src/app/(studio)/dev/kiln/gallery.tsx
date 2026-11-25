'use client';

/**
 * The Kiln conversation components, every state, on one page: what e2e/tests/conversation.spec.ts renders (page.tsx lets it
 * through in mock mode only). One <Section> per component (`#composer`, `#messages`, ...), and `#thread` is the conversation
 * as the workspace frame composes it. `?cinder=live` starts the page's live Cinder (as the workspace does), so the static marks
 * drop out (one Cinder per page). `?map=harbour` lays the flow map over the page where the workspace puts its panel
 * (e2e/tests/flowmap.spec.ts renders it). `?brief=harbour` lays the brief document there, beside a blank map (e2e/tests/brief-doc.spec.ts
 * renders it); any project's slug works.
 */
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { batchQuestionSchema, type MapData, type MapNode, type MapStage, type PickOf } from 'studio-shared';
import { Answered, AnsweredFold } from '@/components/kiln/answered';
import { Ask, AskThink, Made, Trail } from '@/components/kiln/ask';
import { ApprovalCard, type ApprovalKind } from '@/components/kiln/approval';
import { ChangeCard, type ChangeState } from '@/components/kiln/change-card';
import { Composer } from '@/components/kiln/composer';
import { ErrorCard } from '@/components/kiln/error-card';
import { Mention } from '@/components/kiln/mention';
import { StudioLine, YouMsg, type Think } from '@/components/kiln/msg';
import { Notice, NoticeSlot } from '@/components/kiln/notice';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Steps } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import { BriefDoc, refsIn } from '@/components/studio/brief/brief-doc';
import { FlowMap } from '@/components/studio/map/flow-map';
import { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { isDecide, lineOf, type Line } from '@/components/studio/thread/line';
import { AnswerControl, type Sent } from '@/components/studio/thread/controls';
import { BatchArriving, BatchCard, reviewRows } from '@/components/studio/thread/batch';
import { PlanLineView, planLineOf } from '@/components/studio/thread/plan-steps';
import { EMPTY_DRAFT, type BatchDraft, type Round } from '@/components/studio/thread/batch-host';
import { Thread } from '@/components/studio/thread/thread';
import type { Dictation } from '@/components/studio/voice/use-dictation';
import { useCinder } from '@/hooks/use-cinder';
import { useBrief } from '@/lib/studio/api';
import { useDetail } from '@/lib/studio/detail';
import '@/components/studio/frame/frame.css';
import { HARBOUR } from './harbour-map';

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-h`} className="flex flex-col gap-4">
    <h2 id={`${id}-h`} className="m-0 text-lg font-semibold text-[var(--ink)]">{title}</h2>
    <div className="k-spec__row k-spec__row--top gap-x-10 gap-y-6">{children}</div>
  </section>
);
const Col = ({ children }: { children: ReactNode }) => <div className="k-spec__col">{children}</div>;
const Spec = ({ label, children, ...rest }: { label: string; children: ReactNode; 'data-specimen'?: string }) => (
  <div className="k-spec__group" {...rest}><span className="k-spec__label">{label}</span>{children}</div>
);
/** What a handler did, for the spec to read. */
const Log = ({ name, children }: { name: string; children: ReactNode }) => <span data-log={name}>{children}</span>;
const Num = ({ children }: { children: ReactNode }) => <span className="k-num">{children}</span>;
const prose = 'm-0 text-[var(--text-secondary)]';

const WRITE: Think = {
  state: 'done', task: 'Choosing what goes on the Today page', secs: 4,
  sum: 'Today comes first: the front desk opens it all day.', meta: 'turn 3 · read_brief, read_plan · 4.1s · $0.02',
};
const ASK = 'When a patient misses an appointment, what should happen?';
const OPTIONS = [
  { t: 'Charge a no-show fee', d: "I'll add it to their next invoice." },
  { t: 'Ask them to rebook', d: "I'll send them open times." },
  { t: 'Flag them after two missed appointments in a row', d: 'The front desk sees it when they next book.' },
  { t: 'Decide for me', d: "I'll pick what most clinics do." },
];
/** The thread's open question: a choice, as the interview draws it ("Decide for me" is the row under the tiles). */
const THREAD_LINE = lineOf({ id: 'thread-ask', text: ASK, focus: 'misses an appointment', control: { kind: 'choice' }, suggestions: OPTIONS.map((o) => o.t), details: OPTIONS.map((o) => o.d) });
/** What a control shows as picked once an answer was sent, as the interview's host does: the pick, else the "Decide for me" row. */
const shown = (line: Line, sent: { pick: PickOf | null } | null): PickOf | null => (sent ? sent.pick ?? { option: line.options.findIndex(isDecide) } : null);
const RAW = "check failed: tsc --noEmit\nsrc/pages/patients.tsx(42,18): error TS2339: Property 'room' does not exist on type 'Appointment'.\n1 error · build 7 · 14.2s";
const noop = () => {};

/* ---------------------------------------------------------------- thread: the conversation as the frame composes it */

function ThreadSection() {
  const [picked, setPicked] = useState<Sent | null>(null);
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [stops, setStops] = useState(0);
  return (
    <Section id="thread" title="Thread">
      <Col>
        <section className="s-convo h-[640px] rounded-[var(--radius-xl)] bg-[var(--canvas)] px-2 pb-2 shadow-[inset_0_0_0_1px_var(--line)]" aria-label="Conversation">
          <Thread>
            <YouMsg text="Send the reminder a day earlier." page={{ name: 'Appointment reminders', path: '/appointment-reminders' }} />
            <StudioLine
              think={{
                ...WRITE, task: 'Changing the reminder', sum: 'Reminders go out the day before, so patients have time to rebook.',
                steps: <Steps steps={[{ label: 'Changed the Appointment reminders page', state: 'done', tech: 'put_page reminders · 3.1s' }, { label: 'Checked that every page works', state: 'done', tech: 'run_checks · 1.0s' }]} />,
              }}
              text="Reminders now go out a day before the appointment."
            />
            <ChangeCard
              state="applied" latest title="Reminder sent a day earlier" pages={[{ name: 'Appointment reminders', path: '/appointment-reminders' }]}
              when="just now" tip="Change 14 · 38s · $0.31" onUndo={noop} onCompare={noop} onRestore={noop}
            />
            <StudioLine text="One more thing to settle." />
            <Ask lead={THREAD_LINE.lead} question={THREAD_LINE.text} focus={THREAD_LINE.focus}>
              <AnswerControl line={THREAD_LINE} locked={picked !== null} sent={shown(THREAD_LINE, picked)} enter={false} onPreview={noop} onAnswer={setPicked} />
            </Ask>
          </Thread>
          <div className="s-composer" data-cinder-scope>
            <Composer
              mode={busy ? 'stop' : 'answer'} choices={OPTIONS.length} value={draft} onChange={setDraft}
              placeholder={busy ? 'Tell me what to change while I work' : 'Or answer in your own words'}
              onSend={(text) => { setSent((s) => [...s, text]); setDraft(''); setBusy(true); }}
              onStop={() => { setStops((n) => n + 1); setBusy(false); }}
            />
          </div>
        </section>
      </Col>
      <Col>
        <Spec label="What the thread was told">
          <p className={prose}>Sent: <Log name="sent">{sent.length ? sent.join(' | ') : '—'}</Log></p>
          <p className={prose}>Stopped: <Log name="stops">{stops}</Log></p>
          <p className={prose}>Picked: <Log name="picked">{picked === null ? 'none' : picked.pick && 'option' in picked.pick ? picked.pick.option + 1 : picked.text}</Log></p>
          <div className="k-spec__row">
            <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => setPicked(null)}><span className="k-btn__label">Reopen the question</span></button>
          </div>
        </Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- composer */

const LISTENING: Dictation = { listening: true, level: 0, seconds: 7, error: null, start: noop, stop: noop, cancel: noop };

function ComposerSection() {
  const [answer, setAnswer] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const [fix, setFix] = useState('Put this photo above the fees table');
  const [chip, setChip] = useState(true);
  return (
    <Section id="composer" title="Composer">
      <Col>
        <Spec label="Answering">
          <Composer
            mode="answer" choices={4} value={answer} onChange={setAnswer} placeholder="Or answer in your own words" onStop={noop}
            onSend={(text) => { setSent((s) => [...s, text]); setAnswer(''); }}
          />
        </Spec>
        <p className={prose}>Sent: <Log name="composer-sent">{sent.length ? sent.join(' | ') : '—'}</Log></p>
        <Spec label="With context">
          <Composer
            mode="change" value={fix} onChange={setFix} placeholder="Tell me what to change" onSend={noop} onStop={noop}
            chip={chip ? { text: 'Cancellations, no-shows and late arrival fees', tip: "The page you're on · /settings/fees", removeLabel: 'Remove the page', onRemove: () => setChip(false) } : undefined}
          />
        </Spec>
      </Col>
      <Col>
        <Spec label="Working">
          <Composer mode="stop" value="" onChange={noop} placeholder="Tell me what to change while I work" onSend={noop} onStop={noop} />
        </Spec>
        <Spec label="Listening">
          <Composer mode="change" value="Make the booking button say" onChange={noop} placeholder="Tell me what to change" onSend={noop} onStop={noop} voice={LISTENING} />
        </Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- Studio's line, the person's message */

const WORDS = "I've made the Today page: who's in, who's next and who's late.";

/** Play: the task line names the work, folds to "Thought for", and the words stream in behind the caret. */
function StreamDemo() {
  const [phase, setPhase] = useState<'idle' | 'reading' | 'choosing' | 'saying'>('idle');
  const [text, setText] = useState(WORDS);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, f: () => void) => { timers.current.push(setTimeout(f, ms)); };
  const play = () => {
    if (phase !== 'idle') return;
    setText('');
    setPhase('reading');
    later(700, () => setPhase('choosing'));
    later(1400, () => {
      setPhase('saying');
      const words = WORDS.split(' ');
      words.forEach((_, i) => later(i * 60, () => setText(words.slice(0, i + 1).join(' '))));
      later(words.length * 60, () => setPhase('idle'));
    });
  };
  const think: Think = { ...WRITE, state: phase === 'reading' || phase === 'choosing' ? 'live' : 'done', task: phase === 'reading' ? 'Reading the brief' : WRITE.task };
  return (
    <div data-stream>
      <StudioLine think={think} text={text} streaming={phase === 'saying'} />
      <div className="k-spec__row mt-3">
        <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-disabled={phase !== 'idle'} onClick={play}><span className="k-btn__label">Play</span></button>
      </div>
    </div>
  );
}

function MessagesSection() {
  const [chip, setChip] = useState('none');
  return (
    <Section id="messages" title="Studio's line and the person's message">
      <Col>
        <Spec label="Thinking"><StudioLine think={{ ...WRITE, state: 'live', secs: 2 }} /></Spec>
        <Spec label="Streaming"><StudioLine think={{ ...WRITE, secs: 2 }} text="I'm starting with Today, because the front desk opens it" streaming /></Spec>
        <Spec label="Done, then open it"><StreamDemo /></Spec>
      </Col>
      <Col>
        <Spec label="Their words">
          <YouMsg text="Send the reminder a day earlier." page={{ name: 'Appointment reminders', path: '/appointment-reminders', onOpen: () => setChip('Appointment reminders') }} />
        </Spec>
        <Spec label="Naming a page"><YouMsg text="Put the booking button at the top of [[Today|page:today]]." /></Spec>
        <Spec label="With images"><YouMsg text="Make the front door bigger." images={[{ name: 'clinic-front.jpg', href: '#front' }, { name: 'waiting-room.png' }]} /></Spec>
        <p className={prose}>Chip opened: <Log name="chip">{chip}</Log></p>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- answered, fold */

const FOLD = [
  { q: 'Who will use it?', a: 'The front desk', shows: '1-front-desk' },
  { q: 'How do patients book?', a: 'By phone', shows: '3-by-phone' },
  { q: 'What happens to a no-show?', a: 'Ask them to rebook', shows: '6-rebook' },
];

function AnsweredSection() {
  const [shows, setShows] = useState('none');
  return (
    <Section id="answered" title="Answered and the fold">
      <Col>
        <Spec label="Collapsed"><Answered q={ASK} a="Ask them to rebook" onClick={noop} /></Spec>
        <Spec label="Folded"><AnsweredFold items={FOLD} onOpen={(_, it) => setShows(it.shows ?? 'none')} /></Spec>
        <p className={prose}>Shows: <Log name="shows">{shows}</Log></p>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- ask: the open question and its control, the trail, the wait's rows */

const ASKS = [
  { id: 'choice', label: 'Choice', text: 'When a patient misses an appointment, what should happen?', focus: 'misses an appointment', control: { kind: 'choice' } as unknown, suggestions: ['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two'], details: ['They get open times that week', 'Added to their next invoice', null] },
  { id: 'confirm', label: 'Confirm', lead: ['I’d start physios on My day: today’s patients, in order.'], text: 'Is that the right first screen?', focus: 'right first screen', control: { kind: 'confirm' } as unknown, suggestions: ['Yes', 'No'], details: ['Today’s patients, in order', 'Ask me what instead'] },
  { id: 'multi', label: 'Multi', text: 'Who should hear when an appointment changes?', focus: 'changes', control: { kind: 'multi', on: [0, 2] } as unknown, suggestions: ['The patient', 'Front desk', 'The physio', 'Operations manager'], details: ['By text', null, 'In the app', null] },
  { id: 'scale', label: 'Scale', text: 'How much can the front desk change on an invoice?', focus: 'change on an invoice', control: { kind: 'scale', at: 1 } as unknown, suggestions: ['Nothing', 'Notes', 'Discounts', 'Anything'], details: ['Only the manager changes an invoice', 'They add a note, never the amount', 'Up to 10% off, with a reason', 'Every change is kept in a log'] },
  { id: 'number', label: 'Number', text: 'How long is a first appointment?', focus: 'first appointment', control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes', marks: [{ at: 15, label: '15' }, { at: 30, label: 'Short' }, { at: 45, label: 'Usual' }, { at: 60, label: 'Long' }, { at: 90, label: '90' }] } as unknown, suggestions: [], details: [] },
  { id: 'words', label: 'Words', text: 'What should the booking page say first?', focus: 'say first', control: { kind: 'words' } as unknown, suggestions: ['Book a physio in two minutes', 'Find a time near you'], details: [null, null] },
  { id: 'unknown', label: 'A control the page cannot read', text: 'Which clinic opens first?', focus: null, control: { kind: 'dial-from-the-future' } as unknown, suggestions: ['Leeds', 'York'], details: [null, null] },
].map((a) => ({ ...a, line: lineOf({ id: a.id, text: a.text, lead: a.lead ?? [], suggestions: a.suggestions, details: a.details, control: a.control, focus: a.focus }) }));

function AskDemo({ ask }: { ask: (typeof ASKS)[number] }) {
  const [run, setRun] = useState(0);
  const [sent, setSent] = useState<{ text: string; pick: PickOf | null } | null>(null);
  const [pointed, setPointed] = useState<number[] | null>(null);
  return (
    <Spec label={ask.label} data-specimen={`ask-${ask.id}`}>
      <Ask lead={ask.line.lead} question={ask.line.text} focus={ask.line.focus} enter={run > 0}>
        <AnswerControl key={run} line={ask.line} locked={!!sent} sent={shown(ask.line, sent)} enter={run > 0} onPreview={setPointed} onAnswer={(a) => setSent({ text: a.text, pick: a.pick })} />
      </Ask>
      <p className={prose}>Sent: <Log name={`${ask.id}-sent`}>{sent ? sent.text : '—'}</Log> · Pointed at: <Log name={`${ask.id}-pointed`}>{pointed ? pointed.map((i) => i + 1).join(',') : 'none'}</Log></p>
      <div className="k-spec__row"><button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => { setSent(null); setPointed(null); setRun((n) => n + 1); }}><span className="k-btn__label">Ask again</span></button></div>
    </Spec>
  );
}

const TRAIL = [
  { q: 'What does it need to keep track of?', a: 'Patients, appointments, clinics, invoices', n: 4 },
  { q: 'How does an appointment go from booked to done?', a: 'Booked, checked in, seen', n: 2 },
  { q: 'What must never happen?', a: 'A physio booked twice', n: 1 },
  { q: 'How long is a first appointment?', a: '45 minutes', hot: true },
];
const MADE = [{ key: 'a', name: 'Missed → rebook text', kind: 'Rule', cool: true }, { key: 'b', name: 'Text to the patient', kind: 'Message', cool: false }];

function AskSection() {
  const [opened, setOpened] = useState('none');
  return (
    <Section id="ask" title="Answer controls">
      <Col>{ASKS.slice(0, 3).map((a) => <AskDemo key={a.id} ask={a} />)}</Col>
      <Col>{ASKS.slice(3, 6).map((a) => <AskDemo key={a.id} ask={a} />)}</Col>
      <Col>
        <AskDemo ask={ASKS[6]} />
        <Spec label="Trail" data-specimen="ask-trail"><Trail first="Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online, with a text for every change." items={TRAIL} onOpen={(i) => setOpened(TRAIL[i].a)} /></Spec>
        <p className={prose}>Opened: <Log name="ask-opened">{opened}</Log></p>
      </Col>
      <Col>
        <Spec label="The wait, writing" data-specimen="ask-made"><Ask lead={[]} question="" focus={null}><AskThink task="Adding the Invoices screen" /><Made rows={MADE} more={2} /></Ask></Spec>
        <Spec label="The wait, nothing written yet" data-specimen="ask-slot"><Ask lead={[]} question="" focus={null}><AskThink task="Reading your answer" /><Made rows={[]} /></Ask></Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- ask-batch: an app's round of questions, one card (plan mode) */

/** Harbour's round as an app's interview asks it: a choice, a number and a pick-several, each with Studio's pick already chosen. */
const ROUND: Round = {
  id: 'gallery-round',
  batch: 1,
  recap: 'Bookings for six physio clinics: the front desk books and checks patients in, physios run their day, patients book online and get a text for every change. Three things change the build.',
  questions: [
    { id: 'missedVisit', header: 'Missed visits', question: 'When a patient misses an appointment, what should happen?', lead: 'Missed appointments cost a clinic most of an hour.', dimension: 'rules', control: { kind: 'choice' }, pick: 0, suggestions: [{ label: 'Ask them to rebook', detail: 'They get open times that week' }, { label: 'Charge a £20 fee', detail: 'Added to their next invoice' }, { label: 'Flag them after two', detail: 'The front desk sees it when they next book' }] },
    { id: 'firstVisit', header: 'First visit', question: 'How long is a first appointment?', dimension: 'rules', control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes', marks: [{ at: 15, label: '15' }, { at: 45, label: 'Usual' }, { at: 90, label: '90' }] }, suggestions: [] },
    { id: 'whoHears', header: 'Who hears', question: 'Who should hear when an appointment changes?', dimension: 'notifications', control: { kind: 'multi', on: [0, 2] }, suggestions: [{ label: 'The patient', detail: 'By text' }, { label: 'Front desk' }, { label: 'The physio', detail: 'In the app' }, { label: 'Operations manager' }] },
  ].map((x) => batchQuestionSchema.parse(x)),
};

/** The follow-up round a first round's answers can open: two questions on what they opened, titled so; its Review lists the first round's answers too. */
const FOLLOW: Round = {
  id: 'gallery-follow',
  batch: 2,
  recap: 'I’ve written the plan with your answers. They opened two more things that change what I build, so before I finish: each has my pick ready.',
  questions: [
    { id: 'signIn', header: 'Sign-in', question: 'How do patients get in?', lead: 'Your answers mean people outside the team use it too.', dimension: 'roles', control: { kind: 'choice' }, pick: 0, suggestions: [{ label: 'They sign up themselves', detail: 'An account with their email, made in a minute' }, { label: 'The team invites them', detail: 'No one gets in without an invite' }, { label: 'No account needed', detail: 'They use it straight away, from a link' }] },
    { id: 'look', header: 'The look', question: 'How should it feel to use?', dimension: 'design', control: { kind: 'choice' }, pick: 0, suggestions: [{ label: 'Calm and clear', detail: 'Quiet colours and plenty of air' }, { label: 'Warm and friendly', detail: 'Soft colours and rounder corners' }, { label: 'Bold and modern', detail: 'One strong colour and sharp type' }] },
  ].map((x) => batchQuestionSchema.parse(x)),
};
/** The first round's answers, as a follow-up's Review lists them. */
const FIRST_ANSWERS = reviewRows(ROUND, (id) => (id === 'missedVisit' ? { id, selected: ['Charge a £20 fee'], other: '' } : null));

/** One card as the thread draws it, locked (the gallery's other controls keep the number keys); its tabs still open, to read. */
function BatchDemo({ label, specimen, start, sending, round = ROUND }: { label: string; specimen: string; start: BatchDraft; sending?: boolean; round?: Round }) {
  const [draft, setDraft] = useState(start);
  return <Spec label={label} data-specimen={specimen}><BatchCard round={round} draft={draft} setDraft={setDraft} locked sending={sending} earlier={round.batch > 1 ? FIRST_ANSWERS : undefined} onSend={noop} /></Spec>;
}

/** The plan's line at each point of an interview (thread/plan-steps.tsx `planLineOf`), as the conversation pins it. */
const NO_RUN: Omit<Parameters<typeof planLineOf>[0], 'state'> = { run: null, rounds: [], answered: [], round: null };
const answeredOf = (round: Round) => ({ kind: 'answered' as const, id: `a-${round.id}`, round, answers: [], note: '' });
const PLAN_AT: { label: string; specimen: string; at: Parameters<typeof planLineOf>[0] }[] = [
  { label: 'Reading your idea', specimen: 'plan-reading', at: { ...NO_RUN, state: 'reading' } },
  { label: 'Asking', specimen: 'plan-asking', at: { ...NO_RUN, state: 'asking', rounds: [ROUND], round: ROUND } },
  { label: 'Writing the plan', specimen: 'plan-writing', at: { ...NO_RUN, state: 'working', rounds: [ROUND], answered: [answeredOf(ROUND)] } },
  { label: 'A follow-up', specimen: 'plan-follow', at: { ...NO_RUN, state: 'asking', rounds: [ROUND, FOLLOW], answered: [answeredOf(ROUND)], round: FOLLOW } },
  { label: 'Ready to build', specimen: 'plan-ready', at: { ...NO_RUN, state: 'done', rounds: [ROUND, FOLLOW], answered: [answeredOf(ROUND), answeredOf(FOLLOW)] } },
];
function PlanStepsDemo() {
  return (
    <>
      {PLAN_AT.map((x) => (
        <Spec key={x.specimen} label={x.label} data-specimen={x.specimen}>
          {(() => { const line = planLineOf(x.at); return line && <PlanLineView line={line} />; })()}
        </Spec>
      ))}
    </>
  );
}

function AskBatchSection() {
  return (
    <Section id="ask-batch" title="An app's round">
      <Col>
        <Spec label="The read-back" data-specimen="batch-recap"><StudioLine text={ROUND.recap} /></Spec>
        <BatchDemo label="Studio's pick, chosen" specimen="batch-first" start={EMPTY_DRAFT} />
        <BatchDemo label="A question you changed" specimen="batch-yours" start={{ tab: 2, answers: { whoHears: { selected: ['The patient', 'Front desk'], other: 'And the clinic manager' } }, note: '' }} />
      </Col>
      <Col>
        <BatchDemo label="Review" specimen="batch-review" start={{ tab: 3, answers: { missedVisit: { selected: ['Charge a £20 fee'], other: '' } }, note: 'Most of our patients are over 60.' }} />
        <BatchDemo label="Sending" specimen="batch-sending" start={{ ...EMPTY_DRAFT, tab: 3 }} sending />
        <Spec label="Being written" data-specimen="batch-arriving"><BatchArriving arriving={ROUND.questions.slice(0, 2).map((q, index) => ({ index, header: q.header, text: q.question }))} /></Spec>
      </Col>
      <Col>
        <BatchDemo label="A follow-up round" specimen="batch-follow" start={EMPTY_DRAFT} round={FOLLOW} />
        <BatchDemo label="A follow-up's Review" specimen="batch-follow-review" start={{ ...EMPTY_DRAFT, tab: 2 }} round={FOLLOW} />
        <PlanStepsDemo />
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- approval */

function ApprovalDemo(props: { kind: ApprovalKind; title: string; facts: ReactNode; detail?: string; approveLabel?: string; keepLabel?: string; approvedLabel?: string; done?: { text?: string; rest?: ReactNode }; onOpen?: () => void }) {
  const [state, setState] = useState<'open' | 'busy' | 'done'>('open');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const approve = () => { setState('busy'); timer.current = setTimeout(() => setState('done'), 1000); };
  return <ApprovalCard {...props} state={state} onApprove={approve} onSecondary={noop} />;
}

function ApprovalSection() {
  const [run, setRun] = useState(0);
  const [opened, setOpened] = useState('none');
  return (
    <Section id="approval" title="Approval">
      <Col>
        <Spec label="Brief">
          <ApprovalDemo
            key={`b${run}`} kind="brief" title="The brief is ready to build" onOpen={() => setOpened('Brief approved')}
            facts={<><Num>88%</Num> covered · nothing blocking · version <Num>2</Num></>} done={{ rest: <>version <Num>2</Num></> }}
          />
        </Spec>
        <Spec label="Plan">
          <ApprovalDemo
            key={`p${run}`} kind="plan" title="The plan is ready" detail="spec v3 · 4 tables · 27 columns · $0.84"
            facts={<>4 kinds of things · <Num>27</Num> details · <Num>6</Num> screens</>} done={{ rest: <><Num>6</Num> screens</> }}
          />
        </Spec>
        <Spec label="Irreversible">
          <ApprovalDemo
            key={`r${run}`} kind="risk" title="Remove the phone number from patients" approveLabel="Remove phone numbers" keepLabel="Keep phone numbers" approvedLabel="Removed"
            facts={<><Num>412</Num> numbers · text reminders stop</>} done={{ text: 'Removed the phone number from patients', rest: <><Num>412</Num> records</> }}
          />
        </Spec>
        <div className="k-spec__row">
          <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => setRun((n) => n + 1)}><span className="k-btn__label">Reset</span></button>
          <span className={prose}>Opened: <Log name="opened">{opened}</Log></span>
        </div>
      </Col>
      <Col>
        <Spec label="Approved">
          <ApprovalCard
            kind="plan" state="done" title="The plan is ready" facts={null} done={{ rest: <><Num>6</Num> screens</> }} onApprove={noop}
          />
        </Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- steps */

function StepsSection() {
  return (
    <Section id="steps" title="Steps">
      <Col>
        <Spec label="Next, live, done">
          <Steps
            steps={[
              { label: 'Made the Today page', state: 'done', href: '#today', tech: 'put_page today · 4.2s' },
              { label: 'Made the Patients page', state: 'done', href: '#patients', tech: 'put_page patients · 5.8s' },
              { label: 'Making the Appointments page', state: 'doing', sub: <>Adding example appointments · <Num>18</Num> of <Num>36</Num></>, tech: 'put_page appointments' },
              { label: 'Make the Invoices page', state: 'todo', tech: 'put_page invoices' },
              { label: 'Check that every page works', state: 'todo', tech: 'run_checks' },
            ]}
          />
        </Spec>
      </Col>
      <Col>
        <Spec label="Stopped, failed">
          <Steps
            steps={[
              { label: 'Make the Clinics page', state: 'stopped', tech: 'put_page clinics · 1.9s' },
              { label: 'Make the Reports page', state: 'failed', sub: 'appointments have no room', tech: 'run_checks reports · 1 error' },
            ]}
          />
        </Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- error */

const CTX = 'build 7 · page /patients · failed after 14.2s';
const SENTENCE = "I couldn't finish the Patients page: appointments don't keep a room yet.";
const FIXED = { what: 'added a room to appointments', tip: 'Open the Patients page' };

function ErrorDemo() {
  const [state, setState] = useState<'error' | 'fixing' | 'fixed'>('error');
  const [tries, setTries] = useState(2);
  const [say, setSay] = useState({ verb: 'Fixing it', work: 'Adding a room to appointments' });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ErrorCard
      title="The Patients page didn't build" sentence={SENTENCE} details={RAW} context={CTX} state={state} tries={tries} verb={say.verb} work={say.work} fixed={FIXED}
      onFix={() => { setSay({ verb: 'Fixing it', work: 'Adding a room to appointments' }); setState('fixing'); timer.current = setTimeout(() => setState('fixed'), 1500); }}
      onRetry={() => { setSay({ verb: 'Trying again', work: 'Making the page again' }); setState('fixing'); timer.current = setTimeout(() => { setTries((n) => n - 1); setState('error'); }, 1200); }}
    />
  );
}

function ErrorSection() {
  const common = { title: "The Patients page didn't build", sentence: SENTENCE, details: RAW, context: CTX, fixed: FIXED, onFix: noop };
  return (
    <Section id="error" title="Error">
      <Col>
        <Spec label="Needs help"><ErrorDemo /></Spec>
      </Col>
      <Col>
        <Spec label="Fixing"><ErrorCard {...common} state="fixing" work="Adding a room to appointments" /></Spec>
        <Spec label="Fixed"><ErrorCard {...common} state="fixed" /></Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- change */

const TIP = (n: number, t: string, c: string) => `Change ${n} · ${t} · ${c}`;

function ChangeSection() {
  const [started] = useState(() => Date.now() - 12_000);
  const [first, setFirst] = useState<ChangeState>('applied');
  const [did, setDid] = useState('none');
  const act = (what: string) => () => setDid(what);
  const handlers = { onCompare: act('compare'), onRestore: act('restore'), onUndo: act('undo'), onOpenPage: (p: { name: string }) => setDid(`open ${p.name}`) };
  return (
    <Section id="change" title="Change">
      <Col>
        <Spec label="Applying">
          <ChangeCard state="applying" latest title="Book appointment at the top of Today" pages={[{ name: 'Today', path: '/today', live: true }]} startedAt={started} {...handlers} />
        </Spec>
        <Spec label="Applied">
          <ChangeCard
            state={first} latest title="Book appointment at the top of Today" pages={[{ name: 'Today', path: '/today' }]} when="2m ago" tip={TIP(14, '38s', '$0.31')}
            {...handlers} onUndo={() => { setFirst('undone'); setDid('undo'); }}
          />
        </Spec>
        <Spec label="Older">
          <ChangeCard
            state="applied" latest={false} title="Clinic name in every page header" when="1h ago" tip={TIP(13, '52s', '$0.42')} {...handlers}
            pages={[{ name: 'Today', path: '/today' }, { name: 'Patients', path: '/patients' }, { name: 'Appointments', path: '/appointments' }, { name: 'Appointment reminders', path: '/appointment-reminders' }]}
          />
        </Spec>
        <p className={prose}>Did: <Log name="change">{did}</Log></p>
      </Col>
      <Col>
        <Spec label="Undone">
          <ChangeCard state="undone" latest title="A bigger Check in button" pages={[{ name: 'Today', path: '/today' }]} when="9m ago" tip={TIP(12, '31s', '$0.18')} {...handlers} />
        </Spec>
        <Spec label="Stopped">
          <ChangeCard state="stopped" latest title="Reminders by text message" pages={[{ name: 'Appointment reminders', path: '/appointment-reminders' }]} {...handlers} />
        </Spec>
        <Spec label="Failed">
          <ChangeCard
            state="failed" latest title="Invoices as a printable PDF" say="Nothing changed in the app." pages={[{ name: 'Invoices', path: '/invoices' }]}
            when="1m ago" tip={TIP(15, '22s', '$0.09')} onRetry={noop} {...handlers}
          />
        </Spec>
        <Spec label="Needs new data">
          <ChangeCard
            state="data" latest title="Each patient's insurer on Today" say="Patients don't keep an insurer yet." detail="+ patients.insurer · text, optional"
            pages={[]} when="just now" onPlan={noop} {...handlers}
          />
        </Spec>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- mention, notice, toast */

function MentionSection() {
  return (
    <Section id="mention" title="Mention">
      <Col>
        <Spec label="Rest"><p className={prose}>A <Mention refKey="role:physio">physio</Mention> is never booked twice at once.</p></Spec>
        <Spec label="New"><p className={prose}>A <Mention refKey="new:Receptionist" isNew>Receptionist</Mention> answers the phone.</p></Spec>
        <Spec label="Hot, then cool"><p className={prose} data-hot>Checking people in on <Mention refKey="page:today" hot>Today</Mention>.</p></Spec>
      </Col>
    </Section>
  );
}

function NoticeSection() {
  const [open, setOpen] = useState(true);
  const [did, setDid] = useState('none');
  const act = (label: string) => ({ label, onClick: () => setDid(label) });
  return (
    <Section id="notice" title="Notice">
      <Col>
        <Spec label="Info"><Notice kind="info">Pages appear here as each one is ready.</Notice></Spec>
        <Spec label="Success"><Notice kind="success" action={act('Open it')}>The app is live.</Notice></Spec>
        <Spec label="Warning"><Notice kind="warning" action={act('See why')} tech="version 6 · build 7 failed at /patients">Showing the last working version.</Notice></Spec>
        <Spec label="Danger"><Notice kind="danger" action={act('Try again')}>I couldn&apos;t save your last answer.</Notice></Spec>
        <p className={prose}>Action: <Log name="notice">{did}</Log></p>
      </Col>
      <Col>
        <Spec label="In a panel">
          <div className="k-spec__panel k-notice-demo">
            <NoticeSlot open={open}><Notice kind="warning" action={act('See why')}>Showing the last working version.</Notice></NoticeSlot>
            <div className="k-notice-rows">
              <div className="k-notice-row"><span className="k-num">09:00</span><span>Amina Yusuf</span><span className="k-notice-row__what">Knee review</span></div>
              <div className="k-notice-row"><span className="k-num">09:30</span><span>Tom Okafor</span><span className="k-notice-row__what">Follow-up</span></div>
            </div>
          </div>
          <div className="k-spec__row">
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setOpen((o) => !o)}><span className="k-btn__label">{open ? 'Hide' : 'Show'}</span></button>
          </div>
        </Spec>
      </Col>
    </Section>
  );
}

function ToastSection() {
  const [did, setDid] = useState('none');
  const spawn = {
    Neutral: () => toast({ text: 'Stopped. Everything so far is kept.' }),
    Success: () => toast.success('Weekly summary turned on'),
    Error: () => toast.error("Couldn't save your settings. Nothing changed."),
    Undo: () => toast({ kind: 'undo', text: 'Archived Marrow & Grain', onAct: () => setDid('undo') }),
    Build: () => toast({ kind: 'build', text: 'Harbour Clinics is live', onAct: () => setDid('open') }),
  };
  return (
    <Section id="toast" title="Toast">
      <Col>
        <Spec label="Try it">
          <div className="k-spec__row">
            {Object.entries(spawn).map(([name, f]) => (
              <button key={name} type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={f}><span className="k-btn__label">{name}</span></button>
            ))}
          </div>
        </Spec>
        <p className={prose}>Acted: <Log name="toast">{did}</Log></p>
      </Col>
    </Section>
  );
}

/* ---------------------------------------------------------------- flow map (?map=harbour) */

declare global {
  interface Window {
    /** `?map=harbour`: the map's engine (the component's ref), for e2e/tests/flowmap.spec.ts. */
    __map?: FlowMapEngine | null;
    /** The engine and the data, so the spec can mount the port beside the artifact's flowmap.js. */
    __FlowMap?: { Engine: typeof FlowMapEngine; HARBOUR: MapData };
  }
}

const STAGES = [['brief', 'Brief'], ['plan', 'Plan'], ['build', 'Build']] as const;
/** Build: Today's slot holds its page miniature (Task 10 draws real ones), so a record still lights it through its sections. */
const miniature = (n: MapNode, stage: MapStage) => (stage === 'build' && n.id === 'today' ? '<span data-mini="today"></span>' : null);

/**
 * Harbour's map in the workspace's panel (beside the conversation's column, under a top bar's height), as plan-ready.html
 * leaves it: every page planned in Harbour's look, every record planned.
 */
function HarbourMap() {
  const map = useRef<FlowMapEngine>(null);
  const [stage, setStage] = useState<MapStage>('plan');
  const [detail, setDetail] = useDetail();
  const [lit, setLit] = useState<string | null>(null);
  const [picked, setPicked] = useState('none');
  useSiteFonts(['fraunces', 'inter']);   // Harbour's faces, worn by its pages
  useLayoutEffect(() => {
    const m = map.current;
    HARBOUR.nodes.forEach((n) => m?.wear(n.id, true));
    window.__map = m;
    window.__FlowMap = { Engine: FlowMapEngine, HARBOUR };
    return () => { window.__map = null; };
  }, []);
  return (
    <div id="flowmap" className="s-app z-[var(--layer-dialog)]">
      <header className="flex h-[var(--topbar-height)] items-center gap-4 px-4">
        <h1 className="m-0 text-sm font-semibold text-[var(--ink)]">Flow map</h1>
        <Seg label="Stage" size="sm">
          {STAGES.map(([s, label]) => <SegItem key={s} pressed={stage === s} onClick={() => setStage(s)}>{label}</SegItem>)}
        </Seg>
        <Seg label="Detail" size="sm">
          <SegItem pressed={detail === 'simple'} onClick={() => setDetail('simple')}>Simple</SegItem>
          <SegItem pressed={detail === 'technical'} onClick={() => setDetail('technical')}>Technical</SegItem>
        </Seg>
      </header>
      <div className="s-body">
        <section className="s-convo" aria-label="What the map said">
          <div className="flex flex-col gap-2 px-2 py-5">
            <p className={prose}>Lit: <Log name="map-lit">{lit ?? 'none'}</Log></p>
            <p className={prose}>Picked: <Log name="map-picked">{picked}</Log></p>
          </div>
        </section>
        <section className="s-panel" aria-label="Plan">
          <div className="k-briefpanel">
            <header className="k-briefpanel__head"><h2 className="k-briefpanel__meta">{HARBOUR.name}</h2></header>
            <FlowMap ref={map} data={HARBOUR} stage={stage} state="planned" look={HARBOUR.look} content={miniature} onLight={setLit} onPick={setPicked} />
          </div>
        </section>
      </div>
    </div>
  );
}

function MapVariant() {
  return useSearchParams().get('map') === 'harbour' ? <HarbourMap /> : null;
}

/* ---------------------------------------------------------------- the brief document (?brief=<slug>) */

/**
 * The brief document where the workspace puts an app's brief: the drawer at the panel's outer edge, 42% of it and never wider than the conversation
 * (views/brief-drawer.css), over a blank canvas; the column on the left says what BriefDoc handed on: the sentence read last and what it names, and the
 * interview's events.
 */
function BriefDemo({ slug }: { slug: string }) {
  const { data } = useBrief(slug);
  const [detail, setDetail] = useDetail();
  const [read, setRead] = useState('none');
  const [names, setNames] = useState('none');
  const [events, setEvents] = useState<string[]>([]);
  return (
    <div id="brief" className="s-app z-[var(--layer-sticky)]">   {/* under the @ menu, which is on <body> at the popover layer */}
      <header className="flex h-[var(--topbar-height)] items-center gap-4 px-4">
        <h1 className="m-0 text-sm font-semibold text-[var(--ink)]">Brief</h1>
        <Seg label="Detail" size="sm">
          <SegItem pressed={detail === 'simple'} onClick={() => setDetail('simple')}>Simple</SegItem>
          <SegItem pressed={detail === 'technical'} onClick={() => setDetail('technical')}>Technical</SegItem>
        </Seg>
      </header>
      <div className="s-body">
        <section className="s-convo" aria-label="What the brief said">
          <div className="flex flex-col gap-2 px-2 py-5">
            <p className={prose}>Read: <Log name="brief-read">{read}</Log></p>
            <p className={prose}>Names: <Log name="brief-names">{names}</Log></p>
            <p className={prose}>Events: <Log name="brief-events">{events.length ? events.join(' ') : 'none'}</Log></p>
          </div>
        </section>
        <section className="s-panel" aria-label="Brief">
          <div className="k-briefpanel">
            <header className="k-briefpanel__head"><h2 className="k-sr">Brief</h2></header>
            <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_clamp(320px,42%,var(--chat-width))]">
              <div className="bg-[var(--canvas)]" aria-hidden />
              <div className="k-briefpanel__body border-l border-[var(--line)] px-6 pt-8 pb-10">
                {data && (
                  <BriefDoc
                    slug={slug} brief={data}
                    onRead={(p) => { setRead(p.dataset.line ?? ''); setNames(refsIn(p).join(' ') || 'none'); }}
                    onEvents={(e) => setEvents((l) => [...l, e.type])}
                  />
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function BriefVariant() {
  const slug = useSearchParams().get('brief');
  return slug ? <BriefDemo slug={slug} /> : null;
}

/* ---------------------------------------------------------------- page */

/** `?cinder=live`: the live Cinder, at home on the thread's composer. */
function LiveCinder() {
  useCinder('#thread .k-composer', { only: 'cinder' });
  return null;
}

function CinderVariant() {
  return useSearchParams().get('cinder') === 'live' ? <LiveCinder /> : null;
}

export function KilnGallery() {
  const [detail, setDetail] = useDetail();
  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-14 px-6 py-8">
      <Suspense fallback={null}><CinderVariant /><MapVariant /><BriefVariant /></Suspense>
      <header className="flex items-center justify-between gap-4">
        <h1 className="m-0 text-2xl font-semibold text-[var(--ink)]">Kiln conversation</h1>
        <Seg label="Detail" size="sm">
          <SegItem pressed={detail === 'simple'} onClick={() => setDetail('simple')}>Simple</SegItem>
          <SegItem pressed={detail === 'technical'} onClick={() => setDetail('technical')}>Technical</SegItem>
        </Seg>
      </header>
      <ThreadSection />
      <ComposerSection />
      <MessagesSection />
      <AnsweredSection />
      <AskSection />
      <AskBatchSection />
      <ApprovalSection />
      <StepsSection />
      <ErrorSection />
      <ChangeSection />
      <MentionSection />
      <NoticeSection />
      <ToastSection />
    </div>
  );
}
