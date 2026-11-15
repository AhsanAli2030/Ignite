import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<Record<string, never>>) {
  const teams = await c.tx.team.findMany();
  const fixtures = await c.tx.fixture.findMany({ where: { state: 'APPROVED' } });
  const rows = new Map<string, { team: string; played: number; won: number; drawn: number; lost: number; gf: number; ga: number }>();
  for (const t of teams) rows.set(t.id, { team: t.id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 });
  for (const f of fixtures) {
    if (f.homeGoals == null || f.awayGoals == null) continue;
    const h = rows.get(f.homeTeamId);
    const a = rows.get(f.awayTeamId);
    if (!h || !a) continue;
    h.played++; a.played++;
    h.gf += f.homeGoals; h.ga += f.awayGoals;
    a.gf += f.awayGoals; a.ga += f.homeGoals;
    if (f.homeGoals > f.awayGoals) { h.won++; a.lost++; }
    else if (f.homeGoals < f.awayGoals) { a.won++; h.lost++; }
    else { h.drawn++; a.drawn++; }
  }
  const table = [...rows.values()].map((r) => ({ ...r, points: r.won * 3 + r.drawn, gd: r.gf - r.ga }));
  table.sort((x, y) => y.points - x.points || y.gd - x.gd || y.gf - x.gf);
  const now = new Date();
  const week = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  week.setUTCDate(week.getUTCDate() + ((7 - week.getUTCDay()) % 7));
  await c.tx.standingSnapshot.deleteMany({ where: { weekEnding: week } });
  let pos = 0;
  for (const r of table) {
    pos++;
    const data = {
      played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
      goalsFor: r.gf, goalsAgainst: r.ga, goalDifference: r.gd, points: r.points, position: pos,
    };
    const existing = await c.tx.leagueStanding.findFirst({ where: { teamId: r.team } });
    if (existing) await c.tx.leagueStanding.update({ where: { id: existing.id }, data });
    else await c.tx.leagueStanding.create({ data: { ...data, teamId: r.team } });
    await c.tx.standingSnapshot.create({
      data: { teamId: r.team, weekEnding: week, position: pos, points: r.points, goalDifference: r.gd },
    });
  }
  return { message: 'Standings recalculated.' };
}
