/**
 * Empty State Component
 * Wrapper around shadcn Empty with presets
 */

'use client';

import { ReactNode } from 'react';
import { FileQuestion, Search, Users, FolderOpen, Inbox } from 'lucide-react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Button } from '@/components/ui/button';

type EmptyStateVariant = 'default' | 'search' | 'users' | 'files' | 'inbox';

interface EmptyStateProps {
  title?: string;
  description?: string;
  variant?: EmptyStateVariant;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

const VARIANT_ICONS: Record<EmptyStateVariant, typeof FileQuestion> = {
  default: FileQuestion,
  search: Search,
  users: Users,
  files: FolderOpen,
  inbox: Inbox,
};

const VARIANT_DEFAULTS: Record<EmptyStateVariant, { title: string; description: string }> = {
  default: { title: 'No data found', description: 'There is no data to display.' },
  search: { title: 'No results', description: 'Try adjusting your search.' },
  users: { title: 'No users', description: 'Get started by adding a user.' },
  files: { title: 'No files', description: 'Upload files to get started.' },
  inbox: { title: 'Inbox empty', description: 'No messages at the moment.' },
};

export function EmptyState({ title, description, variant = 'default', icon, actionLabel, onAction }: EmptyStateProps) {
  const Icon = VARIANT_ICONS[variant];
  const defaults = VARIANT_DEFAULTS[variant];

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon ?? <Icon className="h-6 w-6" />}</EmptyMedia>
        <EmptyTitle>{title ?? defaults.title}</EmptyTitle>
        <EmptyDescription>{description ?? defaults.description}</EmptyDescription>
      </EmptyHeader>
      {actionLabel && onAction && (
        <EmptyContent>
          <Button onClick={onAction}>{actionLabel}</Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
