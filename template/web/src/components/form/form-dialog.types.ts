/**
 * Form Dialog Types
 * Type definitions for generic form dialog configuration
 */

import { z } from 'zod';

/** Supported field types */
export type FieldType = 'text' | 'email' | 'password' | 'number' | 'tel' | 'url' | 'textarea' | 'select' | 'checkbox' | 'switch' | 'date' | 'relation';

/** Select option */
export interface SelectOption {
  label: string;
  value: string;
}

/** Base field configuration */
interface BaseFieldConfig {
  name: string;
  label?: string;
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Column span in grid (1 or 2) */
  colSpan?: 1 | 2;
}

/** Text-based field */
interface TextFieldConfig extends BaseFieldConfig {
  type: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url';
}

/** Textarea field */
interface TextareaFieldConfig extends BaseFieldConfig {
  type: 'textarea';
  rows?: number;
}

/** Select field */
interface SelectFieldConfig extends BaseFieldConfig {
  type: 'select';
  options: SelectOption[];
}

/** Boolean fields */
interface BooleanFieldConfig extends BaseFieldConfig {
  type: 'checkbox' | 'switch';
}

/** Date field */
interface DateFieldConfig extends BaseFieldConfig {
  type: 'date';
}

/** Relation field (FK to another model) */
interface RelationFieldConfig extends BaseFieldConfig {
  type: 'relation';
  /** Hook that fetches the related model's list */
  useListHook: () => { data?: Record<string, unknown>[]; isLoading: boolean };
  /** Field on the related model to display as label */
  displayField: string;
  /** Field on the related model to use as value (PK) */
  valueField: string;
}

/** Union of all field configs */
export type FieldConfig =
  | TextFieldConfig
  | TextareaFieldConfig
  | SelectFieldConfig
  | BooleanFieldConfig
  | DateFieldConfig
  | RelationFieldConfig;

/** Form dialog props */
export interface FormDialogProps<TFormValues extends Record<string, unknown>> {
  /** Dialog open state */
  open: boolean;
  /** Dialog open change handler */
  onOpenChange: (open: boolean) => void;
  /** Dialog title */
  title: string;
  /** Dialog description */
  description?: string;
  /** Field configurations */
  fields: FieldConfig[];
  /** Zod schema for validation */
  schema: z.ZodType<TFormValues>;
  /** Default values */
  defaultValues?: Partial<TFormValues>;
  /** Submit handler */
  onSubmit: (data: TFormValues) => Promise<void>;
  /** Submit button label */
  submitLabel?: string;
  /** Cancel button label */
  cancelLabel?: string;
  /** Grid columns (1 or 2) */
  columns?: 1 | 2;
  /** Max width */
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
}
