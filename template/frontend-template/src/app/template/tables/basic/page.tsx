import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Mail,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

type InvoiceStatus = 'Paid' | 'Pending' | 'Overdue';

const invoices: {
  id: string;
  customer: string;
  date: string;
  amount: string;
  status: InvoiceStatus;
}[] = [
  { id: 'INV-1042', customer: 'Acme Corp', date: 'Jul 02, 2026', amount: '$2,400.00', status: 'Paid' },
  { id: 'INV-1043', customer: 'Globex LLC', date: 'Jul 05, 2026', amount: '$1,180.00', status: 'Pending' },
  { id: 'INV-1044', customer: 'Initech', date: 'Jun 28, 2026', amount: '$3,920.00', status: 'Overdue' },
  { id: 'INV-1045', customer: 'Umbrella Co', date: 'Jul 11, 2026', amount: '$640.00', status: 'Paid' },
  { id: 'INV-1046', customer: 'Soylent Inc', date: 'Jul 14, 2026', amount: '$5,210.00', status: 'Pending' },
  { id: 'INV-1047', customer: 'Hooli', date: 'Jul 18, 2026', amount: '$980.00', status: 'Paid' },
];

const statusStyles: Record<InvoiceStatus, string> = {
  Paid: 'bg-success-soft text-success',
  Pending: 'bg-warning-soft text-warning',
  Overdue: 'bg-danger-soft text-danger',
};

const team: {
  name: string;
  role: string;
  email: string;
  initials: string;
}[] = [
  { name: 'Dana Whitfield', role: 'Engineering Lead', email: 'dana@company.com', initials: 'DW' },
  { name: 'Marcus Lee', role: 'Product Designer', email: 'marcus@company.com', initials: 'ML' },
  { name: 'Priya Nair', role: 'Backend Engineer', email: 'priya@company.com', initials: 'PN' },
  { name: 'Tom Becker', role: 'QA Analyst', email: 'tom@company.com', initials: 'TB' },
  { name: 'Sofia Ramos', role: 'Frontend Engineer', email: 'sofia@company.com', initials: 'SR' },
  { name: 'Alex Kim', role: 'Data Scientist', email: 'alex@company.com', initials: 'AK' },
];

export default function BasicTablesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">TABLES · BASIC</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Basic tables</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Static shadcn tables with striped rows, status badges, and row actions.
        </p>
      </div>

      <div className="grid gap-6">
        {/* Invoices */}
        <Card>
          <CardHeader>
            <CardTitle>Recent invoices</CardTitle>
            <CardDescription>Latest billing activity across accounts.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv, i) => (
                    <TableRow
                      key={inv.id}
                      className={cn(i % 2 === 1 && 'bg-muted/40', 'hover:bg-primary-soft')}
                    >
                      <TableCell className="font-mono text-xs text-muted-foreground">{inv.id}</TableCell>
                      <TableCell className="font-medium">{inv.customer}</TableCell>
                      <TableCell className="text-muted-foreground">{inv.date}</TableCell>
                      <TableCell className="text-right font-mono">{inv.amount}</TableCell>
                      <TableCell className="text-right">
                        <Badge className={cn('border-transparent', statusStyles[inv.status])}>
                          {inv.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Team */}
        <Card>
          <CardHeader>
            <CardTitle>Team members</CardTitle>
            <CardDescription>People with access to this workspace.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="w-12 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {team.map((person) => (
                    <TableRow key={person.email} className="hover:bg-primary-soft">
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar>
                            <AvatarFallback className="bg-primary-soft text-xs font-medium text-primary">
                              {person.initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="font-medium leading-tight">{person.name}</p>
                            <p className="truncate text-xs text-muted-foreground">{person.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{person.role}</TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label="Row actions">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem>
                              <Mail className="h-4 w-4" /> Message
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                              <Pencil className="h-4 w-4" /> Edit role
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive">
                              <Trash2 className="h-4 w-4" /> Remove
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
