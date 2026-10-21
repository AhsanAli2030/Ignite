import { Injectable } from '@nestjs/common';
import type { CampaignState, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** One campaign and what it has raised so far. Deliberately carries no donor
 *  data — the public page is served from this shape. */
export interface CampaignProgressDto {
  id: string;
  title: string;
  summary: string | null;
  state: CampaignState;
  goalCents: number;
  /** Sum of RECEIVED donations — refunded and voided gifts never count. */
  raisedCents: number;
  /** Number of RECEIVED donations. */
  giftCount: number;
  startsOn: Date;
  endsOn: Date;
}

/** UTC midnight today — `endsOn` is `@db.Date`, so comparisons are by day. */
function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Campaign totals, summed live at read time.
 *
 * Not a stored column on purpose: recording a donation is a plain create, not
 * a Campaign write or a workflow transition, so neither a `computed` field nor
 * a transition effect would run when it happens — a stored total would go
 * stale with the first gift. Summing on read cannot drift.
 */
@Injectable()
export class CampaignProgressService {
  constructor(private prisma: PrismaService) {}

  /** Public: campaigns that are ACTIVE and have not passed their end date. */
  publicCampaigns(): Promise<CampaignProgressDto[]> {
    return this.progress({ state: 'ACTIVE', endsOn: { gte: todayUtc() } });
  }

  /** Staff: running and closed campaigns, so final totals stay visible. */
  staffProgress(): Promise<CampaignProgressDto[]> {
    return this.progress({ state: { in: ['ACTIVE', 'CLOSED'] } });
  }

  private async progress(where: Prisma.CampaignWhereInput): Promise<CampaignProgressDto[]> {
    const campaigns = await this.prisma.campaign.findMany({
      where,
      select: {
        id: true,
        title: true,
        summary: true,
        state: true,
        goalCents: true,
        startsOn: true,
        endsOn: true,
      },
      orderBy: [{ endsOn: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    if (campaigns.length === 0) return [];

    const totals = await this.prisma.donation.groupBy({
      by: ['campaignId'],
      where: { state: 'RECEIVED', campaignId: { in: campaigns.map((c) => c.id) } },
      _sum: { amountCents: true },
      _count: { _all: true },
      // Same shape as the generated /summary groupBy calls.
      orderBy: { campaignId: 'asc' },
    });
    const byCampaign = new Map(totals.map((t) => [t.campaignId, t]));

    return campaigns.map((c) => {
      const t = byCampaign.get(c.id);
      return { ...c, raisedCents: t?._sum.amountCents ?? 0, giftCount: t?._count._all ?? 0 };
    });
  }
}
