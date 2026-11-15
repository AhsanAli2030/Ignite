'use client';

/**
 * The emoji engine (frimousse, MIT): the full emoji picker behind `emojiPicker` and the "more" of `reactions`. A
 * search box first (typing filters at once; the arrow keys move through the grid from there, Enter picks), the
 * emoji in categories under sticky headings, the one under the pointer or keys named in a footer, and a skin tone
 * choice. Unstyled by the library, styled here only with the app's tokens. The emoji data (names in the app's
 * language) is fetched once from the Emojibase CDN and kept by the browser.
 */
import * as React from 'react';
import { EmojiPicker } from 'frimousse';
import { cn } from '@/lib/utils';
import { SPEC } from '../../spec';
import { t } from '../../text';

export interface EmojiEngineProps {
  onPick: (emoji: string, label: string) => void;
  /** emoji per row (default 8) */
  columns?: number;
  /** the picker's height (CSS), default 22rem */
  height?: string;
  autoFocus?: boolean;
  className?: string;
  /** the element's part classes: `search`, `grid`, `emoji`, `category`, `footer` */
  parts?: Record<string, string>;
  /** `data-el` of the element drawing it */
  el?: string;
}

const LOCALES = ['bn', 'da', 'de', 'en-gb', 'en', 'es-mx', 'es', 'et', 'fi', 'fr', 'hi', 'hu', 'it', 'ja', 'ko', 'lt', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'sv', 'th', 'uk', 'vi', 'zh-hant', 'zh'];
function pickerLocale(): string {
  const l = (SPEC.app.locale || 'en').toLowerCase();
  return LOCALES.find((x) => x === l) ?? LOCALES.find((x) => x === l.split('-')[0]) ?? 'en';
}

export default function EmojiEngine({ onPick, columns = 8, height = '22rem', autoFocus, className, parts, el = 'emojiPicker' }: EmojiEngineProps) {
  const p = (name: string, cls: string) => ({ 'data-el': el, 'data-part': name, className: cn(cls, parts?.[name]) });
  return (
    // the emoji data comes from the app itself (emojibase-data, served by /engine-assets), never from a CDN
    <EmojiPicker.Root emojibaseUrl="/engine-assets/emojibase-data" locale={pickerLocale() as 'en'} columns={columns} onEmojiSelect={(e) => onPick(e.emoji, e.label)} {...p('picker', cn('isolate flex w-full flex-col bg-transparent', className))} style={{ height }}>
      <div className="flex items-center gap-1.5 p-2">
        <EmojiPicker.Search autoFocus={autoFocus} aria-label={t('el.emojiPicker.search')} placeholder={t('el.emojiPicker.search')} {...p('search', 'h-9 min-w-0 flex-1 appearance-none rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40')} />
        <EmojiPicker.SkinToneSelector aria-label={t('el.emojiPicker.skinTone')} title={t('el.emojiPicker.skinTone')} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-lg transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      <EmojiPicker.Viewport {...p('grid', 'relative flex-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}>
        <EmojiPicker.Loading className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">{t('el.emojiPicker.loading')}</EmojiPicker.Loading>
        <EmojiPicker.Empty className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-muted-foreground">{t('el.emojiPicker.empty')}</EmojiPicker.Empty>
        <EmojiPicker.List
          className="select-none pb-1.5"
          components={{
            CategoryHeader: ({ category, ...props }) => (
              <div {...props} {...p('category', 'bg-popover/95 px-3 pb-1.5 pt-3 text-xs font-medium text-muted-foreground backdrop-blur')}>
                {category.label}
              </div>
            ),
            Row: ({ children, ...props }) => (
              <div {...props} className="scroll-my-1.5 px-1.5">
                {children}
              </div>
            ),
            Emoji: ({ emoji, ...props }) => (
              <button {...props} aria-label={emoji.label} {...p('emoji', 'flex size-9 items-center justify-center rounded-md text-xl data-[active]:bg-muted motion-safe:transition')}>
                {emoji.emoji}
              </button>
            ),
          }}
        />
      </EmojiPicker.Viewport>
      <div {...p('footer', 'flex h-10 items-center gap-2 border-t border-border px-3 text-xs text-muted-foreground')}>
        <EmojiPicker.ActiveEmoji>
          {({ emoji }) =>
            emoji ? (
              <>
                <span aria-hidden className="text-lg">
                  {emoji.emoji}
                </span>
                <span className="truncate">{emoji.label}</span>
              </>
            ) : (
              <span>{t('el.emojiPicker.hint')}</span>
            )
          }
        </EmojiPicker.ActiveEmoji>
      </div>
    </EmojiPicker.Root>
  );
}
