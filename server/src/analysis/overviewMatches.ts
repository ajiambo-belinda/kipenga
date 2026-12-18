import { prisma } from '../db.js'

const fixtureSelect = {
  id: true,
  season: true,
  matchDate: true,
  kickoffAt: true,
  status: true,
  statusShort: true,
  minute: true,
  homeGoals: true,
  awayGoals: true,
  competition: { select: { id: true, name: true, country: true, tier: true } },
  homeTeam: { select: { id: true, name: true } },
  awayTeam: { select: { id: true, name: true } },
} as const

export async function getOverviewMatches(date: string, hoursAheadOfUtc: number) {
  const [year, month, day] = date.split('-').map(Number)
  const start = new Date(Date.UTC(year, month - 1, day) - hoursAheadOfUtc * 3_600_000)
  const end = new Date(start.getTime() + 24 * 3_600_000)
  const upcomingEnd = new Date(end.getTime() + 24 * 3_600_000)

  const [today, upcoming, finished] = await Promise.all([
    prisma.match.findMany({
      where: { kickoffAt: { gte: start, lt: end } },
      orderBy: { kickoffAt: 'asc' },
      select: fixtureSelect,
    }),
    prisma.match.findMany({
      where: {
        status: 'SCHEDULED',
        kickoffAt: { gte: end, lt: upcomingEnd },
      },
      orderBy: { kickoffAt: 'asc' },
      take: 5,
      select: fixtureSelect,
    }),
    prisma.match.findMany({
      where: {
        status: 'FINISHED',
        homeGoals: { not: null },
        awayGoals: { not: null },
      },
      orderBy: { matchDate: 'desc' },
      take: 5,
      select: fixtureSelect,
    }),
  ])

  return { today, upcoming, finished }
}
