import { Download, Printer, Zap } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const lineItems = [
    { description: 'Platform subscription — Growth plan', qty: 1, unit: 480 },
    { description: 'Additional seats (5 × $24)', qty: 5, unit: 24 },
    { description: 'Priority support add-on', qty: 1, unit: 120 },
    { description: 'Onboarding & data migration', qty: 3, unit: 90 },
];

const currency = (value: number) =>
    value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export default function InvoicePage() {
    const subtotal = lineItems.reduce((sum, item) => sum + item.qty * item.unit, 0);
    const tax = subtotal * 0.08;
    const total = subtotal + tax;

    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · BILLING</p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Invoice</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Invoice view with print-ready layout.</p>
                </div>
                <div className="flex shrink-0 gap-2">
                    <Button variant="outline">
                        <Printer className="size-4" />
                        Print
                    </Button>
                    <Button>
                        <Download className="size-4" />
                        Download PDF
                    </Button>
                </div>
            </div>

            <Card>
                <CardContent className="px-6 sm:px-8">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-center gap-2">
                            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                                <Zap className="size-5" />
                            </span>
                            <span className="text-lg font-semibold tracking-tight">Northwind Labs</span>
                        </div>
                        <div className="sm:text-right">
                            <p className="text-sm font-semibold">INVOICE #INV-2043</p>
                            <p className="text-sm text-muted-foreground">Issued Jul 12, 2026</p>
                            <Badge className="mt-2 bg-success-soft text-success">Paid</Badge>
                        </div>
                    </div>

                    <Separator className="my-6" />

                    <div className="grid gap-6 sm:grid-cols-2">
                        <div>
                            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">From</p>
                            <p className="mt-2 text-sm font-medium">Northwind Labs, Inc.</p>
                            <p className="text-sm text-muted-foreground">548 Market Street, Suite 300</p>
                            <p className="text-sm text-muted-foreground">San Francisco, CA 94104</p>
                            <p className="text-sm text-muted-foreground">billing@northwindlabs.com</p>
                        </div>
                        <div className="sm:text-right">
                            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Bill to</p>
                            <p className="mt-2 text-sm font-medium">Acme Corporation</p>
                            <p className="text-sm text-muted-foreground">1200 Innovation Drive</p>
                            <p className="text-sm text-muted-foreground">Austin, TX 78701</p>
                            <p className="text-sm text-muted-foreground">ap@acme.co</p>
                        </div>
                    </div>

                    <div className="mt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Description</TableHead>
                                    <TableHead className="text-right">Qty</TableHead>
                                    <TableHead className="text-right">Unit price</TableHead>
                                    <TableHead className="text-right">Amount</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {lineItems.map((item) => (
                                    <TableRow key={item.description}>
                                        <TableCell className="font-medium">{item.description}</TableCell>
                                        <TableCell className="text-right text-muted-foreground">{item.qty}</TableCell>
                                        <TableCell className="text-right text-muted-foreground">{currency(item.unit)}</TableCell>
                                        <TableCell className="text-right">{currency(item.qty * item.unit)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    <div className="mt-6 flex justify-end">
                        <div className="w-full max-w-xs space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">Subtotal</span>
                                <span>{currency(subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">Tax (8%)</span>
                                <span>{currency(tax)}</span>
                            </div>
                            <Separator />
                            <div className="flex justify-between text-lg font-bold">
                                <span>Total</span>
                                <span>{currency(total)}</span>
                            </div>
                        </div>
                    </div>

                    <Separator className="my-6" />

                    <p className="text-xs text-faint">
                        Payment received in full. Thank you for your business. Questions about this invoice? Contact
                        billing@northwindlabs.com.
                    </p>
                </CardContent>
            </Card>
        </div>
    );
}
