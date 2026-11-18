'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type Ref } from 'react';
import { useCanDictate, useDictation, type Dictation } from '@/components/studio/voice/use-dictation';
import { withSpoken } from '@/components/studio/voice/voice';
import type { ComposerMode } from '@/lib/studio/views';
import { Icon } from './icon';
import { toast } from './toast';
import { tip } from './tooltip-attrs';

/** What rides along with the message: the page the person is on. Removable. */
export type ComposerChip = { text: string; tip?: string; icon?: string; removeLabel?: string; onRemove?: () => void; /** Technical's mono line (a page's path). */ tech?: string; /** `gone`: what it names is not there any more (quiet). */ state?: 'gone'; /** It may take the whole row (words of a sentence), not the usual 240px. */ wide?: boolean };
/** "Point at something": the pointing mode (an arrow with click sparks) that picks a piece of the screen for the next words to be about (`aiming`: it is on, and the hint slot says Esc cancels, in Simple too: it is a mode, and the way out is not on screen). */
export type ComposerPoint = { aiming: boolean; onToggle: () => void };

/** A note about a part of the app, made by pointing at it (its number is on its pin in the app): its chip opens it, to write again or to delete. `page`: the page it is on, when that is not the one on screen; `gone`: the part is not there any more. */
export type ComposerNote = { id: number; n: number; label: string; whole: string; text: string; page?: string; gone?: boolean; onOpen: () => void; onRemove: () => void };

/** An image attached to the message: being added, attached, or failed (`why`, and Try again). It can be removed unless it is being added. */
export type ComposerImage = { key: string; name: string; state: 'uploading' | 'done' | 'failed'; why?: string; onRemove?: () => void; onRetry?: () => void };
/** "Add images": the kinds of file it takes, and what it does with the ones chosen, pasted or dropped on the composer. */
export type ComposerAttach = { accept: string; onFiles: (files: File[]) => void };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Kiln Composer: where the person talks to Studio, pinned under the thread and always usable (never disabled while Studio
 * works; only `mode: 'none'`, an archived project, turns it off). ↵ sends, ⇧↵ adds a line, Esc stops Studio when the composer
 * has focus and `mode` is `stop`. While `busy` (Studio works; defaults to `mode === 'stop'`) Send is Stop in the same slot.
 * The microphone dictates into `value` as the words are heard. The home of Cinder is this `.k-composer`; the caller's wrapper
 * brings `data-cinder-scope`.
 */
export function Composer({ mode, value, onChange, onSend, onStop, chip, point, notes, notesSend = true, images, attach, placeholder, busy = mode === 'stop', choices, approve, voice, inputRef }: {
  mode: ComposerMode;
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  chip?: ComposerChip;
  /** Where "Point at something" is offered: a button before Send. */
  point?: ComposerPoint;
  /** The notes that go with the message, numbered, after the page chip: with notes, Send is on with no words of its own (`notesSend`). */
  notes?: ComposerNote[];
  /** The notes go with a message sent from here (the default): false where the message goes elsewhere (to the plan, to the build's queue), so the chips are shown and Send is not on for them alone. */
  notesSend?: boolean;
  /** Images attached to the message, after the notes. */
  images?: ComposerImage[];
  /** Where "Add images" is offered: the paperclip, and an image pasted or files dropped on the composer. */
  attach?: ComposerAttach;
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
  const files = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const own = useDictation((spoken) => onChange(withSpoken(typed.current, spoken)), () => onChange(typed.current));
  const canDictate = useCanDictate();
  const dictation = voice ?? own;
  const off = mode === 'none';
  const empty = !value.trim() && !(notesSend && notes?.length);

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
  // an image pasted into the text is attached (a paste with words in it is still a paste of words); files dropped on the composer are
  // all handed over, so a file that isn't an image is told so as it is when chosen
  const takes = !!attach && !off;
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (takes && pasted.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); attach?.onFiles(pasted); }
  };
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const onDragOver = (e: DragEvent) => { if (takes && hasFiles(e)) { e.preventDefault(); setDropping(true); } };
  const onDragLeave = (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); };
  const onDrop = (e: DragEvent) => {
    setDropping(false);
    const dropped = [...(e.dataTransfer?.files ?? [])];
    if (takes && dropped.length) { e.preventDefault(); attach?.onFiles(dropped); }
  };
  const mic = () => {
    if (dictation.listening) dictation.stop();
    else { typed.current = value; dictation.start(); }
  };
  const micLabel = dictation.listening ? 'Stop listening' : 'Speak';

  return (
    <div className="k-composer" data-own-cursor="" data-drop={dropping ? '' : undefined} data-busy={busy ? '' : undefined} data-recording={dictation.listening ? '' : undefined} onKeyDown={onEsc} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {(chip || !!notes?.length || !!images?.length) && (
        <div className="k-composer__chips">
          {chip && (
            <span className="k-chip" data-state={chip.state} data-wide={chip.wide ? '' : undefined} {...tip(chip.tip)}>
              <Icon name={chip.icon ?? 'browser'} size="sm" />
              <span className="k-chip__text">{chip.text}</span>
              {chip.tech && <span className="k-mono s-live-tech">{chip.tech}</span>}
              {chip.onRemove && (
                <button type="button" aria-label={chip.removeLabel ?? 'Remove'} {...tip('Remove')} onClick={chip.onRemove}><Icon name="x" size="sm" /></button>
              )}
            </span>
          )}
          {notes?.map((x) => (
            <span key={x.id} className="k-chip" data-state={x.gone ? 'gone' : undefined} data-wide="" {...tip(`${x.whole}: ${x.text}`)}>
              <span className="k-chip__main">
                <button type="button" className="k-chip__open" data-note={x.id} aria-label={`Note ${x.n}: ${x.label}${x.gone ? ', gone' : ''}${x.page ? `, on ${x.page}` : ''}. Edit it`} onClick={x.onOpen}>
                  <span className="s-point-n" aria-hidden="true">{x.n}</span>
                  <span className="k-chip__text">{x.label}{x.gone ? ' (gone)' : ''}</span>
                  {x.page && <span className="s-point-page">on {x.page}</span>}
                </button>
              </span>
              <button type="button" aria-label={`Remove note ${x.n}`} {...tip('Remove')} onClick={x.onRemove}><Icon name="x" size="sm" /></button>
            </span>
          ))}
          {images?.map((x) => (
            <span key={x.key} className="k-chip" data-state={x.state} {...tip(x.state === 'failed' ? x.why : x.name)}>
              {x.state === 'uploading' ? <span className="k-spinner" aria-hidden="true" /> : <Icon name={x.state === 'failed' ? 'warning-circle' : 'image'} size="sm" />}
              <span className="k-chip__text">{x.name}</span>
              <span className="k-sr" role="status">{x.state === 'uploading' ? 'Adding' : x.state === 'failed' ? x.why : 'Added'}</span>
              {x.onRetry && <button type="button" aria-label={`Try ${x.name} again`} {...tip('Try again')} onClick={x.onRetry}><Icon name="arrow-clockwise" size="sm" /></button>}
              {x.onRemove && <button type="button" aria-label={`Remove ${x.name}`} {...tip('Remove')} onClick={x.onRemove}><Icon name="x" size="sm" /></button>}
            </span>
          ))}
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
        onPaste={onPaste}
      />
      <div className="k-composer__bar">
        {(voice || canDictate) && (
          <button type="button" className="k-iconbtn k-composer__mic" aria-label={micLabel} {...tip(micLabel)} disabled={off} onClick={mic}><Icon name="microphone" /></button>
        )}
        {attach && (
          <>
            <input ref={files} type="file" accept={attach.accept} multiple hidden tabIndex={-1} aria-hidden="true" onChange={(e) => { const picked = [...(e.target.files ?? [])]; e.target.value = ''; if (picked.length) attach.onFiles(picked); }} />
            <button type="button" className="k-iconbtn" aria-label="Add images" {...tip('Add images')} disabled={off} onClick={() => files.current?.click()}><Icon name="paperclip" /></button>
          </>
        )}
        <span className={point?.aiming ? 'k-composer__hint' : 'k-composer__hint k-kbds--hint'}>
          {point?.aiming ? <><span className="k-kbd">Esc</span><span>to cancel</span></>
            : busy ? <><span className="k-kbd">Esc</span><span>to stop</span></>
            : mode === 'answer' && choices ? <>{choices > 1 ? <><span className="k-kbd">1</span>–<span className="k-kbd">{choices}</span></> : <span className="k-kbd">1</span>}<span>to answer</span></>
            : approve ? <><span className="k-kbd">⌘</span><span className="k-kbd">↵</span><span>to approve</span></>
            : null}
        </span>
        {point && (
          <button type="button" className="k-iconbtn k-composer__point" aria-label="Point at something" aria-pressed={point.aiming} {...tip('Point at something', '.')} disabled={off} onClick={point.onToggle}><Icon name="cursor-click" /></button>
        )}
        <span className="k-composer__rec"><span>{mmss(dictation.seconds)}</span><span className="k-sr">Listening</span></span>
        <span className="k-sendslot">
          <button type="button" className="k-send" aria-label="Send" {...tip('Send', '↵')} disabled={off || empty} inert={busy} onClick={send}><Icon name="arrow-up" /></button>
          <button type="button" className="k-stop" {...tip('Stop', 'Esc')} inert={!busy} onClick={onStop}>Stop</button>
        </span>
      </div>
    </div>
  );
}
