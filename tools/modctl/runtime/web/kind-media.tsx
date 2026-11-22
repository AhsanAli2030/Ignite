'use client';

/**
 * The richer kinds' controls and displays that are whole kit elements (a signature pad, a colour picker, a code
 * editor, a player, a PDF viewer): loaded only when a form or a record page shows such a field, so an app without
 * them never downloads them. Forms (controls.tsx) and record facts (kind-values.tsx) reach them through here.
 */
import * as React from 'react';
import { useAuthStore } from '@/lib/stores';
import type { KindControlProps } from './controls';
import { asFile, type FileValue } from './kinds';
import type { FieldSpec } from './types';
import type { ViewCtx } from './view-hooks';

const SignaturePadInput = React.lazy(() => import('./el-signaturepad').then((m) => ({ default: m.SignaturePadInput })));
const ColourPickerInput = React.lazy(() => import('./el-colorpicker').then((m) => ({ default: m.ColourPickerInput })));
const CodeInput = React.lazy(() => import('./el-codeeditor').then((m) => ({ default: m.CodeInput })));
const FormBuilderInput = React.lazy(() => import('./el-formbuilder').then((m) => ({ default: m.FormBuilderInput })));
const Player = React.lazy(() => import('./el-player').then((m) => ({ default: m.ElMediaPlayer })));
const Pdf = React.lazy(() => import('./el-pdf').then((m) => ({ default: m.ElPdfViewer })));

const Hold = ({ h = 'h-28' }: { h?: string }) => <div aria-hidden className={`${h} w-full animate-pulse rounded-lg bg-muted motion-reduce:animate-none`} />;

/** The control of a field of one of these kinds, or null when its kind has none here. */
export function MediaKindControl(p: KindControlProps): React.ReactElement | null {
  const k = p.info.kind;
  const C = k === 'signature' ? SignaturePadInput : k === 'color' ? ColourPickerInput : k === 'source' ? CodeInput : k === 'form' ? FormBuilderInput : null;
  if (!C) return null;
  return (
    <React.Suspense fallback={<Hold h={k === 'color' ? 'h-10' : 'h-36'} />}>
      <C {...p} />
    </React.Suspense>
  );
}

/** What the elements need of the page: who is reading (a player remembers each person's place). */
function useFieldCtx(): ViewCtx {
  const user = useAuthStore((s) => s.user);
  return React.useMemo(
    () => ({ surface: '', params: {}, query: {}, page: {}, user: (user ?? null) as ViewCtx['user'], roles: [], audience: 'staff', loading: false, error: null }) as unknown as ViewCtx,
    [user],
  );
}

/** A record's video, audio or PDF shown in place (a record page's facts); `compact` is for a table cell. */
export function MediaKindValue({ field, value, row, entity }: { field: FieldSpec; value: unknown; row?: Record<string, unknown>; entity?: string }) {
  const v = useFieldCtx();
  const first = Array.isArray(value) ? value.map(asFile).filter((x): x is FileValue => !!x) : asFile(value);
  if (!first || (Array.isArray(first) && !first.length)) return null;
  if (field.kind === 'pdf') {
    return (
      <React.Suspense fallback={<Hold h="h-96" />}>
        <Pdf v={v} variant="pages" record={(row ?? { [field.name]: value }) as never} field={field.name} entity={entity} value={row ? undefined : value} height="32rem" />
      </React.Suspense>
    );
  }
  return (
    <React.Suspense fallback={<Hold h={field.kind === 'audio' ? 'h-14' : 'h-56'} />}>
      <Player v={v} variant={field.kind === 'audio' ? 'mini' : 'inline'} record={(row ?? { [field.name]: value }) as never} field={field.name} kind={field.kind === 'audio' ? 'audio' : 'video'} label={field.label} />
    </React.Suspense>
  );
}
