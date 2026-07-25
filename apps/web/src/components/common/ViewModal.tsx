/**
 * View Modal Component
 * Generic modal for viewing entity details in key-value format
 */

'use client';

import { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

export interface ViewField<TData> {
  /** Field key or accessor function */
  key: keyof TData | ((data: TData) => unknown);
  /** Display label */
  label: string;
  /** Render type */
  type?: 'text' | 'badge' | 'badges' | 'boolean' | 'date' | 'avatar' | 'custom';
  /** Custom render function */
  render?: (value: unknown, data: TData) => ReactNode;
  /** Column span in grid */
  colSpan?: 1 | 2;
}

interface ViewModalProps<TData> {
  /** Modal open state */
  open: boolean;
  /** Modal open change handler */
  onOpenChange: (open: boolean) => void;
  /** Modal title */
  title: string;
  /** Modal description */
  description?: string;
  /** Data to display */
  data: TData | null;
  /** Field configurations */
  fields: ViewField<TData>[];
  /** Avatar accessor (shows at top if provided) */
  avatar?: (data: TData) => string | undefined;
  /** Max width */
  maxWidth?: 'sm' | 'md' | 'lg';
}

const MAX_WIDTH_CLASSES = {
  sm: 'sm:max-w-[400px]',
  md: 'sm:max-w-[500px]',
  lg: 'sm:max-w-[600px]',
};

function getValue<TData>(data: TData, key: keyof TData | ((d: TData) => unknown)): unknown {
  return typeof key === 'function' ? key(data) : data[key];
}

function renderValue<TData>(field: ViewField<TData>, value: unknown, data: TData): ReactNode {
  if (field.render) {
    return field.render(value, data);
  }

  switch (field.type) {
    case 'badge':
      return <Badge variant="secondary">{String(value)}</Badge>;
    case 'badges':
      if (Array.isArray(value)) {
        return (
          <div className="flex flex-wrap gap-1">
            {value.map((v, i) => (
              <Badge key={i} variant="outline">
                {String(v)}
              </Badge>
            ))}
          </div>
        );
      }
      return '-';
    case 'boolean':
      return <Badge variant={value ? 'default' : 'secondary'}>{value ? 'Yes' : 'No'}</Badge>;
    case 'date':
      return value ? new Date(String(value)).toLocaleDateString() : '-';
    case 'avatar':
      return (
        <Avatar className="h-8 w-8">
          <AvatarImage src={value as string} />
          <AvatarFallback>?</AvatarFallback>
        </Avatar>
      );
    default:
      return value != null && value !== '' ? String(value) : '-';
  }
}

export function ViewModal<TData>({
  open,
  onOpenChange,
  title,
  description,
  data,
  fields,
  avatar,
  maxWidth = 'md',
}: ViewModalProps<TData>) {
  if (!data) return null;

  const avatarUrl = avatar?.(data);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={MAX_WIDTH_CLASSES[maxWidth]}>
        <DialogHeader>
          {avatarUrl && (
            <Avatar className="mx-auto mb-4 h-16 w-16">
              <AvatarImage src={avatarUrl} alt={title} />
              <AvatarFallback>{title.charAt(0)}</AvatarFallback>
            </Avatar>
          )}
          <DialogTitle className={avatarUrl ? 'text-center' : ''}>{title}</DialogTitle>
          {description && (
            <DialogDescription className={avatarUrl ? 'text-center' : ''}>{description}</DialogDescription>
          )}
        </DialogHeader>

        <div className="grid gap-4 py-4 sm:grid-cols-2">
          {fields.map((field, index) => {
            const value = getValue(data, field.key);
            return (
              <div key={index} className={cn('space-y-1', field.colSpan === 2 && 'sm:col-span-2')}>
                <p className="text-sm font-medium text-muted-foreground">{field.label}</p>
                <div className="text-sm">{renderValue(field, value, data)}</div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
