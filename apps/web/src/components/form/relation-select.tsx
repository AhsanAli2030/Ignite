/**
 * RelationSelect Component
 * Industry-standard searchable combobox for foreign key relations
 * Uses shadcn Popover + Command (cmdk) for search, keyboard nav, and accessibility
 */

'use client';

import * as React from 'react';
import { UseFormReturn, FieldValues, Path } from 'react-hook-form';
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * Props for RelationSelect component
 */
interface RelationSelectProps<TForm extends FieldValues, TOption> {
  /** TanStack Query hook that returns { data, isLoading } */
  useListHook: () => { data?: TOption[]; isLoading: boolean };
  /** Field on the option object to display as label */
  displayField: keyof TOption;
  /** Field on the option object to use as value (ID) */
  valueField: keyof TOption;
  /** Form field name (must match Zod schema) */
  name: Path<TForm>;
  /** Label text */
  label: string;
  /** React Hook Form instance */
  form: UseFormReturn<TForm>;
  /** Placeholder text */
  placeholder?: string;
  /** Whether the field is required */
  required?: boolean;
}

/**
 * A searchable combobox component for foreign key relations.
 * Fetches options from an API hook and submits the selected ID.
 * Features: search/filter, keyboard navigation, loading state, check indicator
 */
export function RelationSelect<TForm extends FieldValues, TOption>({
  useListHook,
  displayField,
  valueField,
  name,
  label,
  form,
  placeholder,
  required = false,
}: RelationSelectProps<TForm, TOption>) {
  const [open, setOpen] = React.useState(false);
  const { data, isLoading } = useListHook();

  const currentValue = form.watch(name) as string;

  // Find selected item's display label
  const selectedItem = data?.find((item) => String(item[valueField]) === currentValue);
  const selectedLabel = selectedItem ? String(selectedItem[displayField]) : null;

  const handleSelect = (selectedValue: string) => {
    // Toggle selection if same value clicked
    const newValue = selectedValue === currentValue ? '' : selectedValue;
    form.setValue(name, newValue as TForm[Path<TForm>]);
    setOpen(false);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={String(name)}>
        {label}
        {required && <span className="text-destructive ml-1">*</span>}
      </Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={String(name)}
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between font-normal"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : selectedLabel ? (
              selectedLabel
            ) : (
              <span className="text-muted-foreground">{placeholder || `Select ${label.toLowerCase()}...`}</span>
            )}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder={`Search ${label.toLowerCase()}...`} className="h-9" />
            <CommandList>
              <CommandEmpty>No {label.toLowerCase()} found.</CommandEmpty>
              <CommandGroup>
                {data?.map((item) => {
                  const itemValue = String(item[valueField]);
                  const itemLabel = String(item[displayField]);
                  return (
                    <CommandItem key={itemValue} value={itemLabel} onSelect={() => handleSelect(itemValue)}>
                      {itemLabel}
                      <Check
                        className={cn('ml-auto h-4 w-4', currentValue === itemValue ? 'opacity-100' : 'opacity-0')}
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {form.formState.errors[name] && (
        <p className="text-sm text-destructive">{form.formState.errors[name]?.message as string}</p>
      )}
    </div>
  );
}
