/**
 * User View Modal
 * Read-only user detail view
 */

'use client';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { User } from './user.types';
import { format } from 'date-fns';

interface UserViewModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    user: User | null;
}

export function UserViewModal({ open, onOpenChange, user }: UserViewModalProps) {
    if (!user) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>User Details</DialogTitle>
                    <DialogDescription>View user information</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex items-center gap-4">
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">
                            {user.firstName[0]}{user.lastName[0]}
                        </div>
                        <div>
                            <h3 className="text-lg font-semibold">{user.firstName} {user.lastName}</h3>
                            <p className="text-sm text-muted-foreground">{user.email}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <p className="text-sm text-muted-foreground">Status</p>
                            <Badge variant={user.isActive ? 'default' : 'secondary'}>
                                {user.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                        </div>
                        <div>
                            <p className="text-sm text-muted-foreground">Roles</p>
                            <div className="flex flex-wrap gap-1">
                                {user.roles.map((role) => (
                                    <Badge key={role} variant="outline">{role}</Badge>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 border-t pt-4">
                        <div>
                            <p className="text-sm text-muted-foreground">Created</p>
                            <p className="text-sm">{format(new Date(user.createdAt), 'PPp')}</p>
                        </div>
                        <div>
                            <p className="text-sm text-muted-foreground">Updated</p>
                            <p className="text-sm">{format(new Date(user.updatedAt), 'PPp')}</p>
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
