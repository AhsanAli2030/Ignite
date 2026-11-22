'use client';

/**
 * The rich text engine (TipTap 3, MIT): the editor behind the `richText` element and a richtext field's control,
 * styled only with the app's tokens. What it writes is HTML the API cleans again before keeping it.
 *
 * Variants, each its own shape at rest: `minimal` (a composer: the text in its own box, a few tools in a row under
 * it), `toolbar` (one frame: a filled strip of every tool above the text), `document` (a page to write on, centred on
 * a tinted surround, its toolbar kept in view) and `bubble` (no frame and no toolbar: it reads like the page's own text,
 * at a reading width; selecting words brings a small toolbar over them, and the formatting keys ⌘B / ⌘I / ⌘K …
 * always work). The toolbar is one tab stop: arrow keys move along it
 * (Home, End too), Alt+F10 reaches it from the text; a link is typed in a row under it, not a browser prompt.
 */
import * as React from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { Bold, Code, Heading2, Italic, Link2, List, ListOrdered, Quote, Redo2, Strikethrough, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PROSE } from '../../kind-values';
import { t } from '../../text';

export interface RichTextEngineProps {
  id?: string;
  value: string;
  onChange?: (html: string) => void;
  label: string;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  readOnly?: boolean;
  variant?: 'minimal' | 'toolbar' | 'document' | 'bubble';
  /** a limit on the text's length (shown as a count) */
  maxLength?: number;
  /** extra classes per part (`parts` of the element) */
  parts?: Record<string, string>;
}

type Tool = { key: string; label: () => string; icon: React.ComponentType<{ className?: string }>; on: (e: Editor) => boolean; run: (e: Editor) => void; full?: boolean };

const TOOLS: Tool[] = [
  { key: 'bold', label: () => t('el.richText.bold'), icon: Bold, on: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
  { key: 'italic', label: () => t('el.richText.italic'), icon: Italic, on: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { key: 'strike', label: () => t('el.richText.strike'), icon: Strikethrough, on: (e) => e.isActive('strike'), run: (e) => e.chain().focus().toggleStrike().run(), full: true },
  { key: 'heading', label: () => t('el.richText.heading'), icon: Heading2, on: (e) => e.isActive('heading', { level: 2 }), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), full: true },
  { key: 'bullets', label: () => t('el.richText.bulletList'), icon: List, on: (e) => e.isActive('bulletList'), run: (e) => e.chain().focus().toggleBulletList().run() },
  { key: 'numbers', label: () => t('el.richText.orderedList'), icon: ListOrdered, on: (e) => e.isActive('orderedList'), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { key: 'quote', label: () => t('el.richText.quote'), icon: Quote, on: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run(), full: true },
  { key: 'code', label: () => t('el.richText.code'), icon: Code, on: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run(), full: true },
];

export default function RichTextEngine(p: RichTextEngineProps) {
  const variant = p.variant ?? 'minimal';
  const onChange = React.useRef(p.onChange);
  onChange.current = p.onChange;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'], HTMLAttributes: { rel: 'noopener noreferrer nofollow' } } }),
      Placeholder.configure({ placeholder: p.placeholder ?? '' }),
      ...(p.maxLength ? [CharacterCount.configure({ limit: p.maxLength })] : []),
    ],
    content: p.value || '',
    editable: !p.disabled && !p.readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        ...(p.id ? { id: p.id } : {}),
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': p.label,
        ...(p.invalid ? { 'aria-invalid': 'true' } : {}),
        ...(p.describedBy ? { 'aria-describedby': p.describedBy } : {}),
        class: cn(PROSE, 'outline-none [&_.is-editor-empty:first-child::before]:pointer-events-none [&_.is-editor-empty:first-child::before]:float-start [&_.is-editor-empty:first-child::before]:h-0 [&_.is-editor-empty:first-child::before]:text-muted-foreground [&_.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]', variant === 'document' ? 'min-h-[24rem] px-10 py-8 text-base' : variant === 'bubble' ? 'min-h-16 px-1 py-1' : 'min-h-28 px-3 py-2.5'),
      },
    },
    onUpdate: ({ editor: e }) => onChange.current?.(e.getHTML()),
  });
  // a value from outside (a loaded record, a reset) replaces the text unless someone is typing in it
  React.useEffect(() => {
    if (!editor || editor.isFocused) return;
    if ((p.value || '') !== editor.getHTML()) editor.commands.setContent(p.value || '', { emitUpdate: false });
  }, [p.value, editor]);
  React.useEffect(() => {
    editor?.setEditable(!p.disabled && !p.readOnly);
  }, [editor, p.disabled, p.readOnly]);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? { active: TOOLS.map((tool) => tool.on(e)), link: e.isActive('link'), canUndo: e.can().undo(), canRedo: e.can().redo(), chars: p.maxLength ? (e.storage as { characterCount?: { characters: () => number } }).characterCount?.characters() ?? 0 : 0 } : null),
  });
  const [linking, setLinking] = React.useState(false);
  const [href, setHref] = React.useState('');
  const bar = React.useRef<HTMLDivElement>(null);
  const tools = TOOLS.filter((tool) => variant !== 'minimal' || !tool.full);
  const roving = (e: React.KeyboardEvent) => {
    const buttons = [...(bar.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const go = (j: number) => {
      e.preventDefault();
      buttons.forEach((b, k) => (b.tabIndex = k === j ? 0 : -1));
      buttons[j]?.focus();
    };
    if (e.key === 'ArrowRight') go((i + 1) % buttons.length);
    else if (e.key === 'ArrowLeft') go((i - 1 + buttons.length) % buttons.length);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(buttons.length - 1);
  };
  const saveLink = () => {
    if (!editor) return;
    const url = href.trim();
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: /^(https?:|mailto:)/.test(url) ? url : `https://${url}` }).run();
    setLinking(false);
  };
  const btn = 'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:text-foreground disabled:opacity-40';
  // bubble: a toolbar over the words selected, while the text has focus
  const frame = React.useRef<HTMLDivElement>(null);
  const picked = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e || variant !== 'bubble' || p.readOnly) return null;
      const { from, to, empty } = e.state.selection;
      return empty || !e.isFocused ? null : `${from}:${to}`;
    },
  });
  const [float, setFloat] = React.useState<{ top: number; left: number } | null>(null);
  React.useLayoutEffect(() => {
    if (!editor || !picked || !frame.current) return setFloat(null);
    const box = frame.current.getBoundingClientRect();
    // the selected words as the browser draws them (a position at the start of a list item would name the line before)
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const drawn = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    const [from, to] = picked.split(':').map(Number);
    const r = drawn && drawn.width > 0 ? drawn : (() => {
      const a = editor.view.coordsAtPos(from);
      const b = editor.view.coordsAtPos(to);
      return { top: a.top, left: a.left, width: b.left - a.left };
    })();
    const width = 9 * 34 + 8;
    setFloat({ top: Math.max(-40, r.top - box.top - 44), left: Math.max(0, Math.min(r.left + r.width / 2 - box.left - width / 2, box.width - width)) });
  }, [editor, picked]);
  const part = (name: string) => ({ 'data-el': 'richText', 'data-part': name });
  const toolbar = (floating: boolean) => (
    <div
      ref={bar}
      role="toolbar"
      aria-label={t('el.richText.toolbar')}
      onKeyDown={roving}
      // a click on a tool keeps the text's focus (and its selection), so the floating bar stays put
      onMouseDown={(e) => floating && e.preventDefault()}
      {...part('toolbar')}
      style={floating && float ? { top: float.top, left: float.left } : undefined}
      className={cn(
        'flex flex-wrap items-center gap-0.5',
        floating
          ? 'absolute z-20 rounded-lg border border-border bg-popover px-1 py-0.5 text-popover-foreground shadow-md'
          : variant === 'minimal'
            ? 'w-fit'
            : variant === 'toolbar'
              ? 'border-b border-border bg-muted/60 px-1.5 py-1'
              : 'border-b border-border px-1.5 py-1',
        variant === 'document' && 'sticky top-0 z-10 bg-background',
        p.parts?.toolbar,
      )}
    >
      {tools.map((tool, i) => {
        const Icon = tool.icon;
        const on = !!state?.active[TOOLS.indexOf(tool)];
        return (
          <button key={tool.key} type="button" tabIndex={i === 0 ? 0 : -1} aria-label={tool.label()} title={tool.label()} aria-pressed={on} disabled={!editor || p.disabled} onClick={() => editor && tool.run(editor)} className={btn}>
            <Icon className="size-4" />
          </button>
        );
      })}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('el.richText.link')}
        title={t('el.richText.link')}
        aria-pressed={!!state?.link}
        aria-expanded={linking}
        disabled={!editor || p.disabled}
        onClick={() => {
          setHref((editor?.getAttributes('link').href as string | undefined) ?? '');
          setLinking((x) => !x);
        }}
        className={btn}
      >
        <Link2 className="size-4" />
      </button>
      {variant === 'toolbar' || variant === 'document' ? (
        <>
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <button type="button" tabIndex={-1} aria-label={t('el.richText.undo')} title={t('el.richText.undo')} disabled={!state?.canUndo || p.disabled} onClick={() => editor?.chain().focus().undo().run()} className={btn}>
            <Undo2 className="size-4" />
          </button>
          <button type="button" tabIndex={-1} aria-label={t('el.richText.redo')} title={t('el.richText.redo')} disabled={!state?.canRedo || p.disabled} onClick={() => editor?.chain().focus().redo().run()} className={btn}>
            <Redo2 className="size-4" />
          </button>
        </>
      ) : null}
    </div>
  );
  const linkRow = linking ? (
    <div {...part('link')} className="flex items-center gap-2 border-b border-border px-2 py-1.5">
      <label className="sr-only" htmlFor={`${p.id ?? 'rt'}-link`}>
        {t('el.richText.linkPrompt')}
      </label>
      <input
        id={`${p.id ?? 'rt'}-link`}
        autoFocus
        value={href}
        placeholder={t('kind.url.placeholder')}
        onChange={(e) => setHref(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveLink();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setLinking(false);
            editor?.commands.focus();
          }
        }}
        className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <button type="button" onClick={saveLink} className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
        {t('el.richText.linkSave')}
      </button>
    </div>
  ) : null;
  const content = <EditorContent editor={editor} {...part('content')} className={p.parts?.content} />;
  const count = p.maxLength ? (
    <div aria-live="polite" {...part('count')} className="border-t border-border px-3 py-1 text-end text-xs tabular-nums text-muted-foreground">
      {t('el.richText.count', { n: String(state?.chars ?? 0), max: String(p.maxLength) })}
    </div>
  ) : null;
  const editable = !p.readOnly;
  return (
    <div
      ref={frame}
      {...part('editor')}
      data-variant={variant}
      aria-invalid={p.invalid || undefined}
      // Alt+F10 reaches the toolbar from the text (where there is one)
      onKeyDown={(e) => {
        if (e.altKey && e.key === 'F10' && bar.current) {
          e.preventDefault();
          bar.current.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
        }
      }}
      className={cn(
        'relative transition',
        // minimal: the frame is the text's own box (below); bubble: none at all, a ring only while writing
        variant === 'minimal'
          ? 'grid gap-1.5'
          : variant === 'bubble'
            ? 'max-w-prose rounded-md focus-within:ring-2 focus-within:ring-ring/40'
            : 'overflow-hidden border border-input shadow-xs focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40 aria-[invalid=true]:border-danger',
        variant === 'document' ? 'rounded-xl bg-muted/60' : variant === 'toolbar' ? 'rounded-lg bg-background' : '',
        p.parts?.editor,
      )}
    >
      {variant === 'minimal' ? (
        <>
          <div
            {...part('box')}
            aria-invalid={p.invalid || undefined}
            className={cn('overflow-hidden rounded-lg border border-input bg-background shadow-xs transition focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40 aria-[invalid=true]:border-danger', p.parts?.box)}
          >
            {linkRow}
            {content}
            {count}
          </div>
          {editable ? toolbar(false) : null}
        </>
      ) : variant === 'document' ? (
        <>
          {editable ? toolbar(false) : null}
          {linkRow}
          <div {...part('page')} className={cn('mx-auto my-6 w-[calc(100%-3rem)] max-w-[44rem] rounded-md border border-border bg-background shadow-sm', p.parts?.page)}>
            {content}
          </div>
          {count}
        </>
      ) : variant === 'bubble' ? (
        <>
          {editable && float ? toolbar(true) : null}
          {linkRow}
          {content}
          {count}
        </>
      ) : (
        <>
          {editable ? toolbar(false) : null}
          {linkRow}
          {content}
          {count}
        </>
      )}
    </div>
  );
}
