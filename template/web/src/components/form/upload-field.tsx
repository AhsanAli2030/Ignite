'use client';

import { useRef, useState } from 'react';
import { FileUp, Loader2, Paperclip, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** `<uuid>-<original name>` -> the original name. */
export function uploadFilename(key: string): string {
  const dash = key.indexOf('-');
  return dash === -1 ? key : key.slice(dash + 1);
}

/** Files are read through the web app's own proxy, never straight from the
 *  API — same-origin, so the session cookie applies and no public URL exists. */
export function uploadUrl(key: string): string {
  return `/api/files/${encodeURIComponent(key)}`;
}

async function upload(file: File, kind: 'image' | 'file'): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  const res = await fetch(`${API_URL}/apis/v1/uploads?kind=${kind}`, {
    method: 'POST',
    body,
    // The upload route is guarded like everything else.
    credentials: 'include',
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.message ?? `Upload failed (${res.status})`);
  }
  return ((await res.json()) as { key: string }).key;
}

/**
 * Shared behaviour for the two upload controls: pick a file, POST it, and put
 * the returned KEY into the form.
 *
 * The form value is always the key string, so the record's create/update
 * payload stays ordinary JSON — nothing about the existing write path changes
 * because a field happens to hold a file.
 *
 * An upload is the one form interaction that visibly takes time, so the
 * pending and error states are part of the control rather than an afterthought.
 */
function useUpload(kind: 'image' | 'file', onChange: (key: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = () => inputRef.current?.click();

  const onPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset immediately so re-picking the SAME file fires change again.
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await upload(file, kind));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return { inputRef, busy, error, pick, onPicked };
}

export function ImageField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
}) {
  const { inputRef, busy, error, pick, onPicked } = useUpload('image', onChange);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied, non-static
          <img
            src={uploadUrl(value)}
            alt={uploadFilename(value)}
            className="h-16 w-16 rounded-md border border-border object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
            <FileUp className="h-5 w-5" aria-hidden />
          </div>
        )}

        <div className="flex flex-col gap-1">
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={pick} disabled={disabled || busy}>
              {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />}
              {value ? 'Replace' : 'Upload'}
            </Button>
            {value && !busy && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange('')}
                disabled={disabled}
                className="text-muted-foreground hover:text-danger"
              >
                Remove
              </Button>
            )}
          </div>
          {value && <span className="truncate text-xs text-muted-foreground">{uploadFilename(value)}</span>}
        </div>
      </div>

      {error && <p className="text-xs text-danger">{error}</p>}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPicked} />
    </div>
  );
}

export function FileField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
}) {
  const { inputRef, busy, error, pick, onPicked } = useUpload('file', onChange);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {value ? (
          <a
            href={uploadUrl(value)}
            target="_blank"
            rel="noreferrer"
            className="flex min-w-0 items-center gap-1.5 text-sm text-primary hover:underline"
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">{uploadFilename(value)}</span>
          </a>
        ) : (
          <span className="text-sm text-muted-foreground">No file</span>
        )}

        <div className="ml-auto flex shrink-0 gap-2">
          <Button type="button" variant="outline" size="sm" onClick={pick} disabled={disabled || busy}>
            {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />}
            {value ? 'Replace' : 'Upload'}
          </Button>
          {value && !busy && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onChange('')}
              disabled={disabled}
              aria-label="Remove file"
              className="h-8 w-8 text-muted-foreground hover:text-danger"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {error && <p className="text-xs text-danger">{error}</p>}
      <input ref={inputRef} type="file" className="hidden" onChange={onPicked} />
    </div>
  );
}
