/**
 * User Form Modal
 * Create/Edit user modal using reusable form fields
 */

'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { TextField, SwitchField } from '@/components/form';
import { userSchema, UserFormValues } from './user.schema';
import { User } from './user.types';

interface UserFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  user?: User | null;
  onSubmit: (data: UserFormValues) => Promise<void>;
}

export function UserFormModal({ open, onOpenChange, mode, user, onSubmit }: UserFormModalProps) {
  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      email: user?.email ?? '',
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      password: '',
      roles: user?.roles ?? [],
      isActive: user?.isActive ?? true,
    },
  });

  const handleSubmit = async (data: UserFormValues) => {
    await onSubmit(data);
    form.reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Create User' : 'Edit User'}</DialogTitle>
          <DialogDescription>
            {mode === 'create' ? 'Add a new user to the system.' : 'Update user details.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <TextField control={form.control} name="firstName" label="First Name" placeholder="John" />
              <TextField control={form.control} name="lastName" label="Last Name" placeholder="Doe" />
            </div>

            <TextField control={form.control} name="email" label="Email" type="email" placeholder="john@example.com" />

            <TextField
              control={form.control}
              name="password"
              label={mode === 'create' ? 'Password' : 'New Password (optional)'}
              type="password"
              placeholder="••••••••"
            />

            <SwitchField control={form.control} name="isActive" label="Active Status" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving...' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
