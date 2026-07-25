/**
 * Role View Modal
 * Read-only role detail view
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
import { Role } from './role.types';
import { format } from 'date-fns';

interface RoleViewModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    role: Role | null;
}

export function RoleViewModal({ open, onOpenChange, role }: RoleViewModalProps) {
    if (!role) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>Role Details</DialogTitle>
                    <DialogDescription>View role information</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <p className="text-sm text-muted-foreground">Name</p>
                            <p className="font-medium">{role.name}</p>
                        </div>
                        <div>
                            <p className="text-sm text-muted-foreground">Status</p>
                            <Badge variant={role.isActive ? 'default' : 'secondary'}>
                                {role.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                        </div>
                    </div>

                    {role.description && (
                        <div>
                            <p className="text-sm text-muted-foreground">Description</p>
                            <p>{role.description}</p>
                        </div>
                    )}

                    <div>
                        <p className="text-sm text-muted-foreground mb-2">Permissions</p>
                        <div className="flex flex-wrap gap-1">
                            {role.permissions.length > 0 ? (
                                role.permissions.map((permission) => (
                                    <Badge key={permission} variant="outline" className="text-xs">
                                        {permission}
                                    </Badge>
                                ))
                            ) : (
                                <span className="text-sm text-muted-foreground">No permissions assigned</span>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 border-t pt-4">
                        <div>
                            <p className="text-sm text-muted-foreground">Created</p>
                            <p className="text-sm">{format(new Date(role.createdAt), 'PPp')}</p>
                        </div>
                        <div>
                            <p className="text-sm text-muted-foreground">Updated</p>
                            <p className="text-sm">{format(new Date(role.updatedAt), 'PPp')}</p>
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
