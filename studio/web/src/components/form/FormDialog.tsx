/**
 * Form Dialog Component
 * Generic form dialog that renders fields from configuration
 */

'use client';

import { useEffect } from 'react';
import { useForm, FieldValues, DefaultValues, Path } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { FieldConfig, FormDialogProps } from './form-dialog.types';
import { RelationSelect } from './relation-select';
import { cn } from '@/lib/utils';

const MAX_WIDTH_CLASSES = {
  sm: 'sm:max-w-[400px]',
  md: 'sm:max-w-[500px]',
  lg: 'sm:max-w-[600px]',
  xl: 'sm:max-w-[800px]',
};

export function FormDialog<TFormValues extends FieldValues>({
  open,
  onOpenChange,
  title,
  description,
  fields,
  schema,
  defaultValues,
  onSubmit,
  submitLabel = 'Save',
  cancelLabel = 'Cancel',
  columns = 1,
  maxWidth = 'md',
}: Omit<FormDialogProps<TFormValues>, 'schema'> & { schema: z.ZodType<TFormValues> }) {
  const form = useForm<TFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(schema as any),
    defaultValues: defaultValues as DefaultValues<TFormValues>,
  });

  // Reset form when dialog opens with new defaultValues
  useEffect(() => {
    if (open) {
      form.reset(defaultValues as DefaultValues<TFormValues>);
    }
  }, [open, defaultValues, form]);

  const handleSubmit = async (data: TFormValues) => {
    await onSubmit(data);
    form.reset();
    onOpenChange(false);
  };

  const renderField = (fieldConfig: FieldConfig) => {
    const name = fieldConfig.name as Path<TFormValues>;

    // Handle relation fields using the reusable RelationSelect component
    if (fieldConfig.type === 'relation') {
      return (
        <RelationSelect
          key={fieldConfig.name}
          form={form}
          name={name}
          label={fieldConfig.label || fieldConfig.name}
          useListHook={fieldConfig.useListHook}
          displayField={fieldConfig.displayField as keyof Record<string, unknown>}
          valueField={fieldConfig.valueField as keyof Record<string, unknown>}
          placeholder={fieldConfig.placeholder}
        />
      );
    }

    return (
      <FormField
        key={fieldConfig.name}
        control={form.control}
        name={name}
        render={({ field }) => (
          <FormItem className={fieldConfig.className}>
            {fieldConfig.label && <FormLabel>{fieldConfig.label}</FormLabel>}
            <FormControl>
              {fieldConfig.type === 'textarea' ? (
                <Textarea
                  placeholder={fieldConfig.placeholder}
                  disabled={fieldConfig.disabled}
                  rows={fieldConfig.rows}
                  {...field}
                />
              ) : fieldConfig.type === 'select' ? (
                <Select onValueChange={field.onChange} defaultValue={field.value} disabled={fieldConfig.disabled}>
                  <SelectTrigger>
                    <SelectValue placeholder={fieldConfig.placeholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {fieldConfig.options.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : fieldConfig.type === 'checkbox' ? (
                <Checkbox checked={field.value} onCheckedChange={field.onChange} disabled={fieldConfig.disabled} />
              ) : fieldConfig.type === 'switch' ? (
                <Switch checked={field.value} onCheckedChange={field.onChange} disabled={fieldConfig.disabled} />
              ) : fieldConfig.type === 'date' ? (
                (() => {
                  const selectedDate = field.value ? new Date(field.value) : undefined;
                  return (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          disabled={fieldConfig.disabled}
                          className={cn(
                            'w-full justify-start text-left font-normal',
                            !field.value && 'text-muted-foreground'
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {selectedDate ? (
                            format(selectedDate, 'PPP')
                          ) : (
                            <span>{fieldConfig.placeholder || 'Pick a date'}</span>
                          )}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={(date) => {
                            if (date) {
                              field.onChange(date.toISOString());
                            } else {
                              field.onChange('');
                            }
                          }}
                          disabled={fieldConfig.disabled}
                          captionLayout="dropdown"
                        />
                      </PopoverContent>
                    </Popover>
                  );
                })()
              ) : (
                <Input
                  type={fieldConfig.type}
                  placeholder={fieldConfig.placeholder}
                  disabled={fieldConfig.disabled}
                  {...field}
                />
              )}
            </FormControl>
            {fieldConfig.description && <FormDescription>{fieldConfig.description}</FormDescription>}
            <FormMessage />
          </FormItem>
        )}
      />
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={MAX_WIDTH_CLASSES[maxWidth]}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <div className={cn('grid gap-4', columns === 2 && 'sm:grid-cols-2')}>
              {fields.map((fieldConfig) => (
                <div key={fieldConfig.name} className={cn(fieldConfig.colSpan === 2 && 'sm:col-span-2')}>
                  {renderField(fieldConfig)}
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {cancelLabel}
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving...' : submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
