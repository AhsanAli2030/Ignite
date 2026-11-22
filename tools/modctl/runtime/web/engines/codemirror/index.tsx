'use client';

/**
 * The code engine (CodeMirror 6, MIT): the editor behind the `codeEditor` element and a source field's control.
 * Its colours are the app's tokens only: the text, gutter, selection and cursor from the theme, and the syntax from
 * primary, success, warning, danger, info, the chart colours and muted-foreground, as CSS variables, so a light or
 * dark theme (or another app's look) re-colours the code with nothing to rebuild. Tab is left to move focus (the
 * keyboard trap a code editor would otherwise be); ⌘] / Ctrl+] and ⌘[ indent, ⌘Enter runs, ⌘S keeps.
 */
import * as React from 'react';
import { basicSetup, minimalSetup } from 'codemirror';
import { EditorView, keymap, placeholder as hint } from '@codemirror/view';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { defaultHighlightStyle, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { sql } from '@codemirror/lang-sql';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { cn } from '@/lib/utils';

export type CodeLanguage = 'javascript' | 'typescript' | 'python' | 'sql' | 'html' | 'css' | 'json' | 'plain';

export interface CodeEngineProps {
  value: string;
  onChange?: (code: string) => void;
  language?: CodeLanguage;
  readOnly?: boolean;
  /** the id of the element naming it (else `label`) */
  labelledBy?: string;
  label?: string;
  describedBy?: string;
  invalid?: boolean;
  placeholder?: string;
  /** `inline`: no gutter, lines wrap, it grows with its text; else a fixed height with line numbers */
  variant?: 'editor' | 'split' | 'inline';
  /** the box's height (CSS) when not inline */
  height?: string;
  onCursor?: (line: number, col: number) => void;
  onRun?: () => void;
  onSave?: () => void;
  onBlur?: () => void;
  className?: string;
}

const mix = (token: string, pct: number) => `color-mix(in oklab, var(--color-${token}) ${pct}%, transparent)`;

// the default style's tags, painted with the theme's tokens (the tags are named by what they mark)
const PAINT: Record<string, string> = {
  meta: 'muted-foreground',
  keyword: 'primary',
  atom: 'info',
  literal: 'warning',
  string: 'success',
  regexp: 'danger',
  'definition(variableName)': 'foreground',
  'local(variableName)': 'foreground',
  typeName: 'chart-2',
  className: 'chart-2',
  'special(variableName)': 'chart-3',
  'definition(propertyName)': 'chart-1',
  comment: 'muted-foreground',
  invalid: 'danger',
};
const tokens = HighlightStyle.define(
  defaultHighlightStyle.specs.map((s) => {
    const first = Array.isArray(s.tag) ? (s.tag as readonly unknown[])[0] : s.tag;
    const name = String(first);
    const paint = PAINT[name];
    if (!paint || !('color' in s)) return s;
    return { ...s, color: `var(--color-${paint})`, ...(name === 'comment' ? { fontStyle: 'italic' } : {}), ...(name === 'keyword' ? { fontWeight: '600' } : {}) };
  }),
);

const theme = EditorView.theme({
  '&': { color: 'var(--color-foreground)', backgroundColor: 'transparent', fontSize: '0.8125rem' },
  '.cm-scroller': { fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--color-primary)', padding: '0.5rem 0' },
  '.cm-line': { padding: '0 0.75rem' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-primary)', borderLeftWidth: '2px' },
  // a visible ring while the editor has the keyboard (the frame around it is the element's)
  '&:focus-within': { outline: '2px solid var(--color-ring)', outlineOffset: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: mix('primary', 24) },
  '.cm-gutters': { backgroundColor: mix('muted', 60), color: 'var(--color-muted-foreground)', borderRight: '1px solid var(--color-border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--color-muted)', color: 'var(--color-foreground)' },
  '.cm-activeLine': { backgroundColor: mix('muted', 45) },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: mix('success', 22), outline: `1px solid ${mix('success', 55)}` },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: mix('danger', 22) },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--color-muted)', border: '1px solid var(--color-border)', color: 'var(--color-muted-foreground)' },
  '.cm-tooltip': { backgroundColor: 'var(--color-popover)', color: 'var(--color-popover-foreground)', border: '1px solid var(--color-border)', borderRadius: 'calc(var(--radius, 0.5rem) - 2px)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-foreground)' },
  '.cm-panels': { backgroundColor: 'var(--color-card)', color: 'var(--color-card-foreground)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--color-border)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--color-border)' },
  '.cm-textfield': { backgroundColor: 'var(--color-background)', border: '1px solid var(--color-input)', borderRadius: 'calc(var(--radius, 0.5rem) - 4px)', color: 'var(--color-foreground)' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--color-muted)', border: '1px solid var(--color-border)', borderRadius: 'calc(var(--radius, 0.5rem) - 4px)', color: 'var(--color-foreground)' },
  '.cm-searchMatch': { backgroundColor: mix('warning', 30) },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: mix('warning', 55) },
  '.cm-selectionMatch': { backgroundColor: mix('info', 18) },
  '.cm-placeholder': { color: 'var(--color-muted-foreground)' },
});
const fill = EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { overflow: 'auto' } });
const grow = EditorView.theme({ '.cm-content': { minHeight: '2.5rem' }, '.cm-line': { padding: '0 0.625rem' } });

function languageOf(l: CodeLanguage | undefined): Extension {
  switch (l) {
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ typescript: true, jsx: true });
    case 'python':
      return python();
    case 'sql':
      return sql();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'json':
      return json();
    default:
      return [];
  }
}

export default function CodeEngine(p: CodeEngineProps) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<EditorView | null>(null);
  const lang = React.useRef(new Compartment());
  const ro = React.useRef(new Compartment());
  const attrs = React.useRef(new Compartment());
  const cb = React.useRef(p);
  cb.current = p;
  const inline = p.variant === 'inline';
  const contentAttrs = (): Extension =>
    EditorView.contentAttributes.of({
      ...(p.labelledBy ? { 'aria-labelledby': p.labelledBy } : p.label ? { 'aria-label': p.label } : {}),
      ...(p.describedBy ? { 'aria-describedby': p.describedBy } : {}),
      ...(p.invalid ? { 'aria-invalid': 'true' } : {}),
      'aria-multiline': 'true',
    });
  React.useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: p.value ?? '',
        extensions: [
          inline ? minimalSetup : basicSetup,
          syntaxHighlighting(tokens),
          theme,
          inline ? [grow, EditorView.lineWrapping] : fill,
          lang.current.of(languageOf(p.language)),
          ro.current.of([EditorState.readOnly.of(!!p.readOnly), EditorView.editable.of(!p.readOnly)]),
          attrs.current.of(contentAttrs()),
          p.placeholder ? hint(p.placeholder) : [],
          keymap.of([
            { key: 'Mod-Enter', run: () => (cb.current.onRun ? (cb.current.onRun(), true) : false) },
            { key: 'Mod-s', run: () => (cb.current.onSave ? (cb.current.onSave(), true) : false), preventDefault: true },
          ]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) cb.current.onChange?.(u.state.doc.toString());
            if (u.selectionSet || u.docChanged) {
              const head = u.state.selection.main.head;
              const line = u.state.doc.lineAt(head);
              cb.current.onCursor?.(line.number, head - line.from + 1);
            }
            if (u.focusChanged && !u.view.hasFocus) cb.current.onBlur?.();
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a value from outside (a reloaded record) replaces the text unless someone is typing in it
  React.useEffect(() => {
    const v = view.current;
    if (!v || v.hasFocus) return;
    const now = v.state.doc.toString();
    if (now !== (p.value ?? '')) v.dispatch({ changes: { from: 0, to: now.length, insert: p.value ?? '' } });
  }, [p.value]);
  React.useEffect(() => {
    view.current?.dispatch({ effects: lang.current.reconfigure(languageOf(p.language)) });
  }, [p.language]);
  React.useEffect(() => {
    view.current?.dispatch({ effects: ro.current.reconfigure([EditorState.readOnly.of(!!p.readOnly), EditorView.editable.of(!p.readOnly)]) });
  }, [p.readOnly]);
  React.useEffect(() => {
    view.current?.dispatch({ effects: attrs.current.reconfigure(contentAttrs()) });
  }, [p.labelledBy, p.label, p.describedBy, p.invalid]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} data-el="codeEditor" data-part="editor" className={cn('min-w-0', inline ? '' : 'overflow-hidden', p.className)} style={!inline && p.height ? { height: p.height } : undefined} />;
}
