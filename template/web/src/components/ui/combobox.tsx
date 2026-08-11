/**
 * Combobox — standalone searchable select (Popover + Command).
 * Controlled value/onValueChange; for react-hook-form fields use form/relation-select instead.
 *
 * Two modes:
 *  - `onSearchChange` UNSET — the whole option set is in memory and cmdk filters it.
 *  - `onSearchChange` SET — the server already narrowed the list, so cmdk's own
 *    filter is turned off (it would filter the narrowed set a second time,
 *    against the label text, and hide server-matched rows).
 *
 * `fallbackLabel` is what the trigger shows when `value` is set but no option
 * carries it — an edit form's current selection, before (or without) a fetch.
 * Without it a populated field reads as empty and invites the user to re-pick.
 */

'use client';

import * as React from 'react';
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface ComboboxProps {
  options: { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  /** Server-side search. Given, the input is controlled and cmdk stops filtering. */
  onSearchChange?: (query: string) => void;
  /** Options are in flight — shows a spinner instead of "no results". */
  loading?: boolean;
  /** Display text for a `value` that isn't in `options`. */
  fallbackLabel?: string;
}

export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No results.',
  className,
  onSearchChange,
  loading = false,
  fallbackLabel,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const selectedLabel = options.find((o) => o.value === value)?.label ?? (value ? fallbackLabel : undefined);

  const search = (q: string) => {
    setQuery(q);
    onSearchChange?.(q);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className={cn('justify-between font-normal', className)}>
          <span className="truncate">
            {selectedLabel ?? <span className="text-muted-foreground">{placeholder}</span>}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={!onSearchChange}>
          <CommandInput placeholder={searchPlaceholder} className="h-9" value={query} onValueChange={search} />
          <CommandList>
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching…
              </div>
            ) : (
              <CommandEmpty>{emptyText}</CommandEmpty>
            )}
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.label}
                  onSelect={() => {
                    onValueChange(o.value);
                    setOpen(false);
                  }}
                >
                  {o.label}
                  <Check className={cn('ml-auto h-4 w-4', value === o.value ? 'opacity-100' : 'opacity-0')} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
