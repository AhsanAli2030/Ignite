'use client';

import { useEffect, useRef, type KeyboardEvent, type Ref } from 'react';
import { useCanDictate, useDictation, type Dictation } from '@/components/studio/voice/use-dictation';
import { withSpoken } from '@/components/studio/voice/voice';
import type { ComposerMode } from '@/lib/studio/views';
import { Icon } from './icon';
import { toast } from './toast';
import { tip } from './tooltip-attrs';

/** What rides along with the message: the page the person is on. Removable. */
export type ComposerChip = { text: string; tip?: string; icon?: string; removeLabel?: string; onRemove?: () => void; /** Technical's mono line (a page's path). */ tech?: string };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Kiln Composer: where the person talks to Studio, pinned under the thread and always usable (never disabled while Studio
 * works; only `mode: 'none'`, an archived project, turns it off). ↵ sends, ⇧↵ adds a line, Esc stops Studio when the composer
 * has focus and `mode` is `stop`. While `busy` (Studio works; defaults to `mode === 'stop'`) Send is Stop in the same slot.
 * The microphone dictates into `value` as the words are heard. The home of Cinder is this `.k-composer`; the caller's wrapper
 * brings `data-cinder-scope`.
 */
export function Composer({ mode, value, onChange, onSend, onStop, chip, placeholder, busy = mode === 'stop', choices, approve, voice, inputRef }: {
  mode: ComposerMode;
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  chip?: ComposerChip;
  /** What to do now, in the person's words. */
  placeholder: string;
  busy?: boolean;
  /** Open answers (`1–N to answer` hint while a question waits). */
  choices?: number;
  /** An approval waits in the thread (`⌘↵ to approve`). */
  approve?: boolean;
  /** A dictation to use instead of the browser's (tests and specimens). */
  voice?: Dictation;
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const typed = useRef('');
  const own = useDictation((spoken) => onChange(withSpoken(typed.current, spoken)), () => onChange(typed.current));
  const canDictate = useCanDictate();
  const dictation = voice ?? own;
  const off = mode === 'none';
  const empty = !value.trim();

  useEffect(() => { if (dictation.error) toast.error(dictation.error); }, [dictation.error]);

  const send = () => {
    if (off || empty) return;
    if (dictation.listening) dictation.stop();
    onSend(value);
  };
  const onEnter = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // ⌘↵ and Ctrl+↵ are not send: they approve the waiting card (ApprovalCard listens on the document)
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const onEsc = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && mode === 'stop' && !e.nativeEvent.isComposing) { e.preventDefault(); onStop(); }
  };
  const mic = () => {
    if (dictation.listening) dictation.stop();
    else { typed.current = value; dictation.start(); }
  };
  const micLabel = dictation.listening ? 'Stop listening' : 'Speak';

  return (
    <div className="k-composer" data-busy={busy ? '' : undefined} data-recording={dictation.listening ? '' : undefined} onKeyDown={onEsc}>
      {chip && (
        <div className="k-composer__chips">
          <span className="k-chip" {...tip(chip.tip)}>
            <Icon name={chip.icon ?? 'browser'} size="sm" />
            <span className="k-chip__text">{chip.text}</span>
            {chip.tech && <span className="k-mono s-live-tech">{chip.tech}</span>}
            {chip.onRemove && (
              <button type="button" aria-label={chip.removeLabel ?? 'Remove'} {...tip('Remove')} onClick={chip.onRemove}><Icon name="x" size="sm" /></button>
            )}
          </span>
        </div>
      )}
      <textarea
        ref={inputRef}
        className="k-composer__input"
        rows={1}
        placeholder={placeholder}
        aria-label="Message"
        disabled={off}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onEnter}
      />
      <div className="k-composer__bar">
        {(voice || canDictate) && (
          <button type="button" className="k-iconbtn k-composer__mic" aria-label={micLabel} {...tip(micLabel)} disabled={off} onClick={mic}><Icon name="microphone" /></button>
        )}
        <span className="k-composer__hint k-kbds--hint">
          {busy ? <><span className="k-kbd">Esc</span><span>to stop</span></>
            : mode === 'answer' && choices ? <>{choices > 1 ? <><span className="k-kbd">1</span>–<span className="k-kbd">{choices}</span></> : <span className="k-kbd">1</span>}<span>to answer</span></>
            : approve ? <><span className="k-kbd">⌘</span><span className="k-kbd">↵</span><span>to approve</span></>
            : null}
        </span>
        <span className="k-composer__rec"><span>{mmss(dictation.seconds)}</span><span className="k-sr">Listening</span></span>
        <span className="k-sendslot">
          <button type="button" className="k-send" aria-label="Send" {...tip('Send', '↵')} disabled={off || empty} inert={busy} onClick={send}><Icon name="arrow-up" /></button>
          <button type="button" className="k-stop" {...tip('Stop', 'Esc')} inert={!busy} onClick={onStop}>Stop</button>
        </span>
      </div>
    </div>
  );
}
