'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Check, ChevronLeft, Loader2, Plus, ShoppingBag, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { CardPaymentForm } from './blocks-shop';
import { useCart } from './cart';
import { formatMoney } from './format';
import { EntityForm } from './forms';
import { entity as entityOf, linkFor, pathFor, SPEC } from './spec';
import type { FlowSpec, FlowStepSpec } from './types';
import { EmptyNote, ImageBox, Panel, Spinner } from './ui';

type Inputs = Record<string, any>;

function useQuote(items: { variantId: string; quantity: number }[], inputs: Inputs, enabled: boolean) {
  const body = { items, shippingMethodId: inputs.shippingMethodId, couponCode: inputs.appliedCoupon, paymentMethod: inputs.paymentMethod };
  return useQuery({ queryKey: ['quote', body], queryFn: () => api.quote(body), enabled: enabled && items.length > 0 });
}

function ChooseCard({ selected, disabled, onSelect, children }: { selected: boolean; disabled?: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors',
        selected ? 'border-primary bg-primary-soft/50 ring-1 ring-primary' : 'border-border hover:border-primary/50',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>
        {selected && <Check className="h-3 w-3" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}

function matches(row: any, pred: Record<string, unknown> | undefined): boolean {
  return !!pred && Object.entries(pred).every(([k, v]) => row?.[k] === v);
}

function ChooseStep({ step, inputs, setInput, quote }: { step: FlowStepSpec; inputs: Inputs; setInput: (k: string, v: any) => void; quote: any }) {
  const src = step.source;
  const [adding, setAdding] = React.useState(false);
  const list = useQuery({
    queryKey: [src?.source === 'public' ? 'public' : 'list', src?.entity, 'choose', src?.sort],
    queryFn: () => (src!.source === 'public' ? api.publicList(src!.entity, { sort: src!.sort, limit: 50 }) : api.list(src!.entity, { sort: src!.sort, limit: 50 })),
    enabled: !!src,
  });
  const rows = list.data?.data ?? [];
  React.useEffect(() => {
    if (!src || inputs[step.input] || rows.length === 0) return;
    const pick = rows.find((r: any) => matches(r, src.default)) ?? rows[0];
    if (pick) setInput(step.input, pick.id);
  }, [rows, src, step.input, inputs, setInput]);
  if (step.options === 'payment.methods') {
    const methods: { value: string; label: string; allowed: boolean; reason?: string }[] =
      quote?.paymentMethods ?? Object.entries(SPEC.checkout?.methods ?? {}).map(([value, m]) => ({ value, label: m.label, allowed: true }));
    return (
      <div className="grid gap-3">
        {methods.map((m) => (
          <ChooseCard key={m.value} selected={inputs[step.input] === m.value} disabled={!m.allowed} onSelect={() => setInput(step.input, m.value)}>
            <span className="block font-medium">{m.label}</span>
            {!m.allowed && <span className="block text-xs text-muted-foreground">{m.reason}</span>}
          </ChooseCard>
        ))}
      </div>
    );
  }
  if (!src) return null;
  return (
    <div className="grid gap-3">
      {list.isLoading && <Spinner />}
      {!list.isLoading && rows.length === 0 && !adding && <EmptyNote>Nothing saved yet{step.create ? ' — add one below.' : '.'}</EmptyNote>}
      {rows.map((r: any) => (
        <ChooseCard key={r.id} selected={inputs[step.input] === r.id} onSelect={() => setInput(step.input, r.id)}>
          <span className="flex items-center justify-between gap-3">
            <span className="font-medium">{r[src.title]}</span>
            {src.price && (
              <span className="text-sm font-semibold tabular-nums">
                {quote && inputs[step.input] === r.id && quote.shippingCents === 0 ? 'Free' : formatMoney(r[src.price])}
              </span>
            )}
          </span>
          {src.lines?.length ? (
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {src.lines
                .map((l: string) => r[l])
                .filter(Boolean)
                .join(', ')}
            </span>
          ) : null}
        </ChooseCard>
      ))}
      {step.create &&
        (adding ? (
          <div className="rounded-xl border border-border p-4">
            <EntityForm
              entity={entityOf(step.create.entity)}
              submitLabel={`Save ${entityOf(step.create.entity).label.toLowerCase()}`}
              onCancel={() => setAdding(false)}
              onSaved={(row) => {
                setAdding(false);
                setInput(step.input, row.id);
                void list.refetch();
              }}
            />
          </div>
        ) : (
          <Button type="button" variant="outline" className="w-fit" onClick={() => setAdding(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> {step.create.label}
          </Button>
        ))}
    </div>
  );
}

function Summary({ quote, loading }: { quote: any; loading: boolean }) {
  if (loading && !quote) return <Spinner />;
  if (!quote) return null;
  const row = (label: string, v: React.ReactNode, strong = false) => (
    <div className={cn('flex justify-between text-sm', strong && 'text-base font-semibold')}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
  return (
    <div className="grid gap-4">
      <ul className="grid gap-3">
        {quote.lines.map((l: any) => (
          <li key={l.variantId} className="flex items-center gap-3">
            <ImageBox src={l.imageUrl} alt={l.productName} label={l.productName} className="h-12 w-12 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{l.productName}</p>
              <p className="text-xs text-muted-foreground">
                {l.label} × {l.quantity}
              </p>
              {l.problem && <p className="text-xs text-danger">{l.problem === 'INSUFFICIENT_STOCK' ? `Only ${l.available} left` : 'No longer available'}</p>}
            </div>
            <span className="text-sm tabular-nums">{formatMoney(l.lineTotalCents)}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-1.5 border-t border-border pt-3">
        {row('Subtotal', formatMoney(quote.subtotalCents))}
        {quote.discountCents > 0 && row(`Discount${quote.coupon?.applied ? ` (${quote.coupon.code})` : ''}`, `−${formatMoney(quote.discountCents)}`)}
        {row('Shipping', quote.shippingCents === null ? 'Choose a delivery option' : quote.shippingCents === 0 ? 'Free' : formatMoney(quote.shippingCents))}
        {row('Tax', formatMoney(quote.taxCents))}
        <div className="border-t border-border pt-2">{row('Total', formatMoney(quote.totalCents), true)}</div>
      </div>
    </div>
  );
}

export function CheckoutFlow({ flow }: { flow: FlowSpec }) {
  const router = useRouter();
  const qc = useQueryClient();
  const lines = useCart((s) => s.lines);
  const clear = useCart((s) => s.clear);
  const [step, setStep] = React.useState(0);
  const [inputs, setInputs] = React.useState<Inputs>({});
  const [couponText, setCouponText] = React.useState('');
  const [placing, setPlacing] = React.useState(false);
  const [problem, setProblem] = React.useState<string>();
  const [result, setResult] = React.useState<any>(null);
  const [placedQuote, setPlacedQuote] = React.useState<any>(null); // the summary stays visible once the cart is cleared
  const keyRef = React.useRef<string>('');
  if (!keyRef.current) keyRef.current = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  const items = React.useMemo(() => lines.map((l) => ({ variantId: l.variantId, quantity: l.qty })), [lines]);
  const setInput = React.useCallback((k: string, v: any) => setInputs((s) => ({ ...s, [k]: v })), []);
  const quote = useQuote(items, inputs, !result);
  const steps = flow.steps;
  const current = steps[step];
  const finish = React.useCallback(
    (res: any) => {
      const href = linkFor(flow.onSuccess.redirect, null, { result: res, params: {} });
      if (flow.onSuccess.toast) toast.success(flow.onSuccess.toast);
      router.push(href ?? '/');
    },
    [flow, router],
  );

  if (!result && lines.length === 0) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-4 py-16 text-center">
        <ShoppingBag className="h-10 w-10 text-muted-foreground" />
        <h2 className="text-xl font-semibold">Your cart is empty</h2>
        <Button asChild>
          <Link href="/">Continue shopping</Link>
        </Button>
      </div>
    );
  }

  const ready = (s: FlowStepSpec) => (s.kind === 'choose' ? !!inputs[s.input] : true);
  const place = async () => {
    setPlacing(true);
    setProblem(undefined);
    try {
      const res = await api.place({
        checkoutKey: keyRef.current,
        items,
        addressId: inputs.addressId,
        shippingMethodId: inputs.shippingMethodId,
        paymentMethod: inputs.paymentMethod,
        couponCode: inputs.appliedCoupon || undefined,
        customerNote: inputs.customerNote || undefined,
      });
      setPlacedQuote(quote.data ?? null);
      clear();
      setResult(res);
      await qc.invalidateQueries();
      const payIdx = steps.findIndex((s) => s.kind === 'pay');
      const pay = steps[payIdx];
      if (pay && inputs[pay.when.input] === pay.when.equals) setStep(payIdx);
      else finish(res);
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="grid gap-6">
      <ol className="flex flex-wrap items-center gap-2 text-sm">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <span
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full border text-xs font-semibold',
                i < step ? 'border-primary bg-primary text-primary-foreground' : i === step ? 'border-primary text-primary' : 'border-border text-muted-foreground',
              )}
            >
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cn(i === step ? 'font-medium' : 'text-muted-foreground')}>{s.title}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-border" />}
          </li>
        ))}
      </ol>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Panel title={current.title}>
          {current.kind === 'choose' && <ChooseStep step={current} inputs={inputs} setInput={setInput} quote={quote.data} />}
          {current.kind === 'review' && (
            <div className="grid gap-5">
              {(current.fields ?? []).map((f: any) =>
                f.apply === 'quote' ? (
                  <div key={f.input} className="grid gap-1.5">
                    <Label htmlFor="coupon">{f.label}</Label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input id="coupon" className="pl-9 uppercase" value={couponText} onChange={(e) => setCouponText(e.target.value)} placeholder="e.g. WELCOME10" />
                      </div>
                      <Button type="button" variant="outline" onClick={() => setInput('appliedCoupon', couponText.trim().toUpperCase() || undefined)}>
                        Apply
                      </Button>
                      {inputs.appliedCoupon && (
                        <Button type="button" variant="ghost" onClick={() => (setInput('appliedCoupon', undefined), setCouponText(''))}>
                          Remove
                        </Button>
                      )}
                    </div>
                    {quote.data?.coupon && (
                      <p className={cn('text-xs', quote.data.coupon.applied ? 'text-success' : 'text-danger')}>
                        {quote.data.coupon.applied ? `Coupon ${quote.data.coupon.code} applied` : quote.data.coupon.reason}
                      </p>
                    )}
                  </div>
                ) : (
                  <div key={f.input} className="grid gap-1.5">
                    <Label htmlFor={`f-${f.input}`}>{f.label}</Label>
                    <Textarea id={`f-${f.input}`} rows={3} value={inputs[f.input] ?? ''} onChange={(e) => setInput(f.input, e.target.value)} placeholder="Optional" />
                  </div>
                ),
              )}
              {quote.data?.problems?.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4" /> Some items in your cart are unavailable — update your cart to continue.
                </div>
              )}
              {problem && <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">{problem}</p>}
            </div>
          )}
          {current.kind === 'pay' && result?.payment && (
            <CardPaymentForm
              paymentId={result.payment.id}
              amountCents={result.payment[SPEC.checkout?.payment.amount ?? '']}
              procedure={current.procedure}
              onApproved={() => finish(result)}
              onSkip={() => finish(result)}
              skipLabel={current.skipLabel}
            />
          )}
          {current.kind !== 'pay' && (
            <div className="mt-6 flex items-center justify-between gap-3">
              <Button type="button" variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
                <ChevronLeft className="mr-1 h-4 w-4" /> Back
              </Button>
              {current.kind === 'review' ? (
                <Button size="lg" disabled={placing || !quote.data?.canPlace || steps.slice(0, step).some((s) => !ready(s))} onClick={place}>
                  {placing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {current.submit?.label ?? 'Place order'}
                </Button>
              ) : (
                <Button disabled={!ready(current)} onClick={() => setStep((s) => s + 1)}>
                  Continue
                </Button>
              )}
            </div>
          )}
        </Panel>
        <Panel title="Order summary">
          <Summary quote={quote.data ?? placedQuote} loading={quote.isLoading && !placedQuote} />
          {quote.error && <p className="text-sm text-danger">{errorMessage(quote.error)}</p>}
          {result && <p className="mt-3 text-sm text-success">Order {result.order?.[SPEC.checkout?.order.number ?? 'id'] ?? ''} placed.</p>}
        </Panel>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Need to change something?{' '}
        <Link href={SPEC.navbar.cart ? pathFor(SPEC.navbar.cart.page) : '/'} className="underline">
          Back to cart
        </Link>
      </p>
    </div>
  );
}
