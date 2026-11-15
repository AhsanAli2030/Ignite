import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<Record<string, never>>) {
  const tx: any = c.tx;
  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const dueDate = new Date(periodStart.getTime() + 14 * 86400000);
  let reset = 0;
  let invoices = 0;

  const memberships = await tx.membership.findMany({ where: { state: { in: ['ACTIVE', 'PAUSED'] } }, include: { plan: true, member: true } });
  for (const ms of memberships) {
    await tx.membership.update({ where: { id: ms.id }, data: { creditsRemaining: ms.plan.monthlyCredits ?? 0 } });
    reset++;
  }
  const companies = await tx.company.findMany({ where: { active: true }, include: { plan: true } });
  for (const co of companies) {
    await tx.company.update({ where: { id: co.id }, data: { sharedCreditsRemaining: co.plan.monthlyCredits ?? 0 } });
    reset++;
  }

  for (const ms of memberships) {
    if (ms.state !== 'ACTIVE' || ms.member.companyAccountId) continue;
    const exists = await tx.invoice.findFirst({ where: { memberId: ms.memberId, companyId: null, periodStart, NOT: { state: 'VOID' } } });
    if (exists) continue;
    const purchases = await tx.creditPurchase.findMany({ where: { memberId: ms.memberId, companyId: null, invoiceId: null } });
    const extra = purchases.reduce((s: number, p: any) => s + p.amount, 0);
    const inv = await tx.invoice.create({ data: { memberId: ms.memberId, periodStart, planFee: ms.plan.monthlyPrice, extraCharges: extra, total: ms.plan.monthlyPrice + extra, dueDate, state: 'DRAFT' } });
    for (const p of purchases) await tx.creditPurchase.update({ where: { id: p.id }, data: { invoiceId: inv.id } });
    invoices++;
  }

  for (const co of companies) {
    const admin = await tx.memberProfile.findFirst({ where: { companyAccountId: co.id, isCompanyAdmin: true } });
    if (!admin) continue;
    const exists = await tx.invoice.findFirst({ where: { companyId: co.id, periodStart, NOT: { state: 'VOID' } } });
    if (exists) continue;
    const purchases = await tx.creditPurchase.findMany({ where: { companyId: co.id, invoiceId: null } });
    const extra = purchases.reduce((s: number, p: any) => s + p.amount, 0);
    const inv = await tx.invoice.create({ data: { memberId: admin.id, companyId: co.id, periodStart, planFee: co.plan.monthlyPrice, extraCharges: extra, total: co.plan.monthlyPrice + extra, dueDate, state: 'DRAFT' } });
    for (const p of purchases) await tx.creditPurchase.update({ where: { id: p.id }, data: { invoiceId: inv.id } });
    invoices++;
  }

  return { message: `Reset ${reset} credit pools and drafted ${invoices} invoices.`, reset, invoices };
}
