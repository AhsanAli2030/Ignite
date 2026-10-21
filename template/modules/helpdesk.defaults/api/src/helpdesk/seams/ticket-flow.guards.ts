import { BadRequestException } from '@nestjs/common';
import type { TicketFlowCtx } from '../workflows/ticket-flow.machine';

/**
 * [owned] Guard/effect implementations for the "ticketFlow" workflow
 * (module "helpdesk"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * ticket-flow.service.ts dispatches to these by name.
 *
 * Order inside apply's $transaction: dialog fields are written first, then the
 * compiled pre-rules, then these guards, then the state write + history row,
 * then the compiled post-rules (stamps), then these effects. Effects that
 * write the ticket are safe: the service re-reads the row before returning it.
 */

// The acting login must be a support agent who is currently taking work.
// @intent: Reject unless the acting user has an available support-agent profile.
export async function guardPickUp(ctx: TicketFlowCtx): Promise<void> {
  const agent = await ctx.tx.supportAgent.findFirst({
    where: { userId: ctx.actor.id },
    select: { isAvailable: true },
  });
  if (!agent) {
    throw new BadRequestException('Only support agents can pick up tickets — this login has no agent profile.');
  }
  if (!agent.isAvailable) {
    throw new BadRequestException('You are marked unavailable — set yourself available before picking up tickets.');
  }
}

// The guard above guarantees the profile exists; findFirstOrThrow keeps the
// effect honest if the profile vanished in between (the transaction rolls back).
// @intent: Assign the ticket to the support agent who picked it up (the SupportAgent linked to the acting user).
export async function effectPickUp(ctx: TicketFlowCtx): Promise<void> {
  const agent = await ctx.tx.supportAgent.findFirstOrThrow({
    where: { userId: ctx.actor.id },
    select: { id: true },
  });
  await ctx.tx.ticket.update({ where: { id: ctx.row.id }, data: { assigneeId: agent.id } });
}

// The dialog's assignee was already written (and requireFields checked it is
// set) before this runs, so ctx.row.assigneeId is the chosen agent.
// @intent: Reject when the chosen assignee is marked unavailable.
export async function guardAssign(ctx: TicketFlowCtx): Promise<void> {
  if (!ctx.row.assigneeId) {
    throw new BadRequestException('Choose an agent to assign the ticket to.');
  }
  const agent = await ctx.tx.supportAgent.findUnique({
    where: { id: ctx.row.assigneeId },
    select: { name: true, isAvailable: true },
  });
  if (!agent) {
    throw new BadRequestException('That support agent no longer exists.');
  }
  if (!agent.isAvailable) {
    throw new BadRequestException(`${agent.name} is marked unavailable — pick another agent.`);
  }
}

// Back to the unassigned queue: nobody owns it and it was never picked up.
// @intent: Clear the assignee and pickedUpAt so the ticket shows as unassigned in the queue again.
export async function effectRelease(ctx: TicketFlowCtx): Promise<void> {
  await ctx.tx.ticket.update({
    where: { id: ctx.row.id },
    data: { assigneeId: null, pickedUpAt: null },
  });
}

// A reopened ticket is live again and must not read as resolved (the SLA badge
// and "resolved" reporting key off resolvedAt). The resolution text is kept on
// purpose: the resolve dialog pre-fills it, so the agent revises what was
// tried instead of losing it — the reopen note says why it didn't work.
// @intent: Clear resolvedAt so the ticket no longer reads as resolved; keep the previous resolution text for the agent to revise.
export async function effectReopen(ctx: TicketFlowCtx): Promise<void> {
  await ctx.tx.ticket.update({
    where: { id: ctx.row.id },
    data: { resolvedAt: null },
  });
}
