import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

function RoleSelect({ id }: { id: string }) {
    return (
        <Select defaultValue="member">
            <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Select a role" />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value="owner">Owner</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
        </Select>
    );
}

function Footer() {
    return (
        <>
            <Separator />
            <div className="flex justify-end gap-2">
                <Button variant="outline" type="button">
                    Cancel
                </Button>
                <Button type="button">Save</Button>
            </div>
        </>
    );
}

export default function FormLayoutsPage() {
    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · LAYOUTS
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Form layouts
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Three common arrangements for the same set of fields.
                </p>
            </div>

            <div className="space-y-4">
                {/* Vertical stacked */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Vertical stacked</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="v-name">Name</Label>
                            <Input id="v-name" placeholder="Ada Lovelace" />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="v-email">Email</Label>
                            <Input
                                id="v-email"
                                type="email"
                                placeholder="ada@example.com"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="v-role">Role</Label>
                            <RoleSelect id="v-role" />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="v-bio">Bio</Label>
                            <Textarea id="v-bio" rows={3} placeholder="Short bio…" />
                        </div>
                        <Footer />
                    </CardContent>
                </Card>

                {/* Horizontal */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Horizontal</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-[160px_1fr] items-center gap-3">
                            <Label htmlFor="h-name">Name</Label>
                            <Input id="h-name" placeholder="Ada Lovelace" />
                        </div>
                        <div className="grid grid-cols-[160px_1fr] items-center gap-3">
                            <Label htmlFor="h-email">Email</Label>
                            <Input
                                id="h-email"
                                type="email"
                                placeholder="ada@example.com"
                            />
                        </div>
                        <div className="grid grid-cols-[160px_1fr] items-center gap-3">
                            <Label htmlFor="h-role">Role</Label>
                            <RoleSelect id="h-role" />
                        </div>
                        <div className="grid grid-cols-[160px_1fr] items-start gap-3">
                            <Label htmlFor="h-bio" className="pt-2">
                                Bio
                            </Label>
                            <Textarea id="h-bio" rows={3} placeholder="Short bio…" />
                        </div>
                        <Footer />
                    </CardContent>
                </Card>

                {/* Two-column grid */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Two-column grid</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="g-first">First name</Label>
                                <Input id="g-first" placeholder="Ada" />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="g-last">Last name</Label>
                                <Input id="g-last" placeholder="Lovelace" />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="g-email">Email</Label>
                                <Input
                                    id="g-email"
                                    type="email"
                                    placeholder="ada@example.com"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="g-role">Role</Label>
                                <RoleSelect id="g-role" />
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="g-bio">Bio</Label>
                                <Textarea
                                    id="g-bio"
                                    rows={3}
                                    placeholder="Tell us about yourself…"
                                />
                            </div>
                        </div>
                        <Footer />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
