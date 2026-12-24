import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { prisma } from './db.js'
import { getHeadToHead } from './analysis/headToHead.js'
import { getTeamForm, getSeasonSummaries } from './analysis/teamForm.js'
import { answerQuestion, AskServiceError } from './analysis/ask.js'
import { getOverviewMatches } from './analysis/overviewMatches.js'
import { startAutoSync } from './jobs/autoSync.js'
import {
  getFixtureEvents,
  getFixtureLineups,
  getFixtureStatistics,
  getTeamSquad,
  type FixtureTeamLineup,
  type FixtureTeamStatistics,
  type TeamSquad,
} from './provider/apiFootball.js'

const app = express()
const clientOrigins = new Set(
  (process.env.CLIENT_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
)
type MatchCentreResponse = {
  events: Awaited<ReturnType<typeof getFixtureEvents>> | null
  statistics: {
    home: FixtureTeamStatistics['statistics']
    away: FixtureTeamStatistics['statistics']
  } | null
  lineups: { home: FixtureTeamLineup; away: FixtureTeamLineup } | null
  errors: { events?: string; statistics?: string; lineups?: string }
  updatedAt: string
  message: string | null
}
const matchCentreCache = new Map<number, { expiresAt: number; value: MatchCentreResponse }>()
const teamSquadCache = new Map<
  number,
  {
    expiresAt: number
    value: {
      team: { name: string; logo: string | null } | null
      players: TeamSquad['players']
      updatedAt: string | null
      message: string | null
    }
  }
>()

app.use(helmet())
app.use(
  cors({
    origin: (origin, callback) => {
      const isLocalDevOrigin = origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      const isConfiguredClientOrigin = origin && clientOrigins.has(origin)
      callback(null, !origin || Boolean(isLocalDevOrigin || isConfiguredClientOrigin))
    },
  }),
)
app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/teams', async (_req, res) => {
  const teams = await prisma.team.findMany({ orderBy: { name: 'asc' } })
  res.json(teams)
})

app.get('/api/search', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (query.length < 2 || query.length > 80) {
    res.status(400).json({ error: 'Search query must be between 2 and 80 characters' })
    return
  }

  const contains = { contains: query, mode: 'insensitive' as const }
  const [teams, matches, referees, incidents] = await Promise.all([
    prisma.team.findMany({
      where: { name: contains },
      orderBy: { name: 'asc' },
      take: 5,
      select: { id: true, name: true, country: true },
    }),
    prisma.match.findMany({
      where: {
        OR: [
          { homeTeam: { name: contains } },
          { awayTeam: { name: contains } },
          { competition: { is: { name: contains } } },
        ],
      },
      orderBy: { matchDate: 'desc' },
      take: 5,
      select: {
        id: true,
        season: true,
        matchDate: true,
        kickoffAt: true,
        status: true,
        homeGoals: true,
        awayGoals: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    }),
    prisma.match.findMany({
      where: { referee: contains },
      distinct: ['referee'],
      orderBy: { referee: 'asc' },
      take: 5,
      select: { referee: true },
    }),
    prisma.varIncident.findMany({
      where: {
        OR: [
          { detail: contains },
          { teamName: contains },
          { fixture: { is: { homeTeam: contains } } },
          { fixture: { is: { awayTeam: contains } } },
        ],
      },
      orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'asc' }],
      take: 5,
      select: {
        id: true,
        minute: true,
        extra: true,
        detail: true,
        fixture: {
          select: {
            season: true,
            kickoffAt: true,
            homeTeam: true,
            awayTeam: true,
          },
        },
      },
    }),
  ])

  res.json([
    ...teams.map((team) => ({
      kind: 'team' as const,
      id: String(team.id),
      title: team.name,
      detail: team.country ? `Team · ${team.country}` : 'Team',
    })),
    ...matches.map((match) => ({
      kind: 'match' as const,
      id: String(match.id),
      date: (match.kickoffAt ?? match.matchDate).toISOString(),
      title:
        match.homeGoals !== null && match.awayGoals !== null
          ? `${match.homeTeam.name} ${match.homeGoals}–${match.awayGoals} ${match.awayTeam.name}`
          : `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      detail: `${match.season} · Saved status: ${match.status}`,
    })),
    ...referees.flatMap((item) =>
      item.referee
        ? [{ kind: 'referee' as const, id: item.referee, title: item.referee, detail: 'Referee profile' }]
        : [],
    ),
    ...incidents.map((incident) => ({
      kind: 'incident' as const,
      id: String(incident.id),
      season: incident.fixture.season,
      title: `${incident.fixture.homeTeam} vs ${incident.fixture.awayTeam}`,
      detail: `${incident.minute}${incident.extra ? `+${incident.extra}` : ''}′ · ${incident.detail} · Recorded event, not a verified ruling`,
    })),
  ])
})

app.get('/api/notifications', async (_req, res) => {
  const now = new Date()
  const nextDay = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  const recentWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const [liveMatches, upcomingMatches, recentIncidents] = await Promise.all([
    prisma.match.findMany({
      where: { status: 'LIVE', kickoffAt: { gte: new Date(now.getTime() - 4 * 60 * 60 * 1000) } },
      orderBy: { kickoffAt: 'desc' },
      take: 5,
      select: {
        id: true,
        kickoffAt: true,
        minute: true,
        homeGoals: true,
        awayGoals: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    }),
    prisma.match.findMany({
      where: { status: 'SCHEDULED', kickoffAt: { gte: now, lte: nextDay } },
      orderBy: { kickoffAt: 'asc' },
      take: 5,
      select: {
        id: true,
        kickoffAt: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    }),
    prisma.varIncident.findMany({
      where: { fixture: { kickoffAt: { gte: recentWeek, lte: now } } },
      orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'desc' }],
      take: 5,
      select: {
        id: true,
        minute: true,
        detail: true,
        fixture: {
          select: {
            season: true,
            kickoffAt: true,
            homeTeam: true,
            awayTeam: true,
          },
        },
      },
    }),
  ])

  res.json([
    ...liveMatches.flatMap((match) =>
      match.kickoffAt
        ? [{
            id: `live-${match.id}`,
            kind: 'live' as const,
            title: `Saved live status · ${match.homeTeam.name} vs ${match.awayTeam.name}`,
            detail: `${match.homeGoals ?? '—'}–${match.awayGoals ?? '—'} · ${match.minute ?? 'Live'}′`,
            matchId: match.id,
            kickoffAt: match.kickoffAt.toISOString(),
          }]
        : [],
    ),
    ...recentIncidents.map((incident) => ({
      id: `incident-${incident.id}`,
      kind: 'incident' as const,
      title: `Recorded VAR event · ${incident.fixture.homeTeam} vs ${incident.fixture.awayTeam}`,
      detail: `${incident.minute}′ · ${incident.detail} · Not a verified official ruling`,
      incidentId: incident.id,
      season: incident.fixture.season,
      kickoffAt: incident.fixture.kickoffAt.toISOString(),
    })),
    ...upcomingMatches.flatMap((match) =>
      match.kickoffAt
        ? [{
            id: `upcoming-${match.id}`,
            kind: 'upcoming' as const,
            title: `Kickoff soon · ${match.homeTeam.name} vs ${match.awayTeam.name}`,
            detail: match.kickoffAt.toISOString(),
            matchId: match.id,
            kickoffAt: match.kickoffAt.toISOString(),
          }]
        : [],
    ),
  ])
})

app.get('/api/teams/:id/form', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid team id' })
    return
  }
  const limit = Math.min(Number(req.query.limit) || 5, 20)
  res.json(await getTeamForm(id, limit))
})

app.get('/api/ask/status', (_req, res) => {
  res.json({
    configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
    model: process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
  })
})

app.post('/api/ask', async (req, res) => {
  const question = req.body?.question
  if (typeof question !== 'string' || question.trim().length === 0 || question.length > 500) {
    res.status(400).json({ error: 'Provide a question between 1 and 500 characters' })
    return
  }
  try {
    res.json(await answerQuestion(question.trim(), req.body?.history))
  } catch (error) {
    if (error instanceof AskServiceError) {
      res.status(error.statusCode).json({ error: error.message })
      return
    }
    throw error
  }
})

app.get('/api/teams/:id/seasons', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid team id' })
    return
  }
  res.json(await getSeasonSummaries(id))
})

app.get('/api/matches', async (req, res) => {
  const season = typeof req.query.season === 'string' ? req.query.season : undefined
  const limit = Math.min(Number(req.query.limit) || 20, 100)

  const matches = await prisma.match.findMany({
    where: season ? { season } : undefined,
    orderBy: { matchDate: 'desc' },
    take: limit,
    select: {
      id: true,
      season: true,
      matchDate: true,
      homeGoals: true,
      awayGoals: true,
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
    },
  })
  res.json(matches)
})

app.get('/api/matches/:id/live-centre', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid match id' })
    return
  }

  const match = await prisma.match.findUnique({
    where: { id },
    select: {
      id: true,
      externalId: true,
      status: true,
      homeTeam: { select: { externalId: true, name: true } },
      awayTeam: { select: { externalId: true, name: true } },
    },
  })
  if (!match) {
    res.status(404).json({ error: 'Match not found' })
    return
  }
  if (match.externalId === null) {
    res.json({
      events: null,
      statistics: null,
      lineups: null,
      errors: {},
      updatedAt: null,
      message: 'Provider event, statistics and lineup data is unavailable for this match.',
    })
    return
  }
  if (match.status === 'SCHEDULED') {
    res.json({
      events: null,
      statistics: null,
      lineups: null,
      errors: {},
      updatedAt: null,
      message: 'Lineups may be published closer to kick-off. Commentary and statistics may become available after kick-off, if covered by the provider.',
    })
    return
  }

  const cached = matchCentreCache.get(match.externalId)
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.value)
    return
  }

  const [eventResult, statsResult, lineupResult] = await Promise.allSettled([
    getFixtureEvents(match.externalId),
    getFixtureStatistics(match.externalId),
    getFixtureLineups(match.externalId),
  ])
  const errors: { events?: string; statistics?: string; lineups?: string } = {}
  const events = eventResult.status === 'fulfilled' ? eventResult.value : null
  const providerStats = statsResult.status === 'fulfilled' ? statsResult.value : null
  const providerLineups = lineupResult.status === 'fulfilled' ? lineupResult.value : null

  if (eventResult.status === 'rejected') {
    errors.events = eventResult.reason instanceof Error ? eventResult.reason.message : 'Event request failed'
    console.error(`[match-centre] events failed for fixture ${match.externalId}:`, eventResult.reason)
  }
  if (statsResult.status === 'rejected') {
    errors.statistics = statsResult.reason instanceof Error ? statsResult.reason.message : 'Statistics request failed'
    console.error(`[match-centre] statistics failed for fixture ${match.externalId}:`, statsResult.reason)
  }
  if (lineupResult.status === 'rejected') {
    errors.lineups = lineupResult.reason instanceof Error ? lineupResult.reason.message : 'Lineup request failed'
    console.error(`[match-centre] lineups failed for fixture ${match.externalId}:`, lineupResult.reason)
  }

  const homeStats = providerStats?.find(
    (team) =>
      (match.homeTeam.externalId !== null && team.teamExternalId === match.homeTeam.externalId) ||
      team.teamName === match.homeTeam.name,
  )
  const awayStats = providerStats?.find(
    (team) =>
      (match.awayTeam.externalId !== null && team.teamExternalId === match.awayTeam.externalId) ||
      team.teamName === match.awayTeam.name,
  )
  if (providerStats && providerStats.length > 0 && (!homeStats || !awayStats)) {
    errors.statistics = 'Provider statistics could not be matched to both teams.'
  }
  const homeLineup = providerLineups?.find(
    (team) =>
      (match.homeTeam.externalId !== null && team.teamExternalId === match.homeTeam.externalId) ||
      team.teamName === match.homeTeam.name,
  )
  const awayLineup = providerLineups?.find(
    (team) =>
      (match.awayTeam.externalId !== null && team.teamExternalId === match.awayTeam.externalId) ||
      team.teamName === match.awayTeam.name,
  )
  if (providerLineups && providerLineups.length > 0 && (!homeLineup || !awayLineup)) {
    errors.lineups = 'Provider lineups could not be matched to both teams.'
  }

  const value = {
    events,
    statistics: homeStats && awayStats ? { home: homeStats.statistics, away: awayStats.statistics } : null,
    lineups: homeLineup && awayLineup ? { home: homeLineup, away: awayLineup } : null,
    errors,
    updatedAt: new Date().toISOString(),
    message: null,
  }
  const cacheDuration = match.status === 'LIVE' ? 5 * 60_000 : 24 * 60 * 60_000
  matchCentreCache.set(match.externalId, { value, expiresAt: Date.now() + cacheDuration })
  res.json(value)
})

app.get('/api/head-to-head', async (req, res) => {
  const teamA = Number(req.query.teamA)
  const teamB = Number(req.query.teamB)
  if (!Number.isInteger(teamA) || !Number.isInteger(teamB) || teamA === teamB) {
    res.status(400).json({ error: 'Provide two different team ids, like ?teamA=1&teamB=2' })
    return
  }
  const limit = Math.min(Number(req.query.limit) || 10, 50)
  res.json(await getHeadToHead(teamA, teamB, limit))
})

app.get('/api/overview', async (_req, res) => {
  const [teams, matchesPlayed, seasons, latestMatch] = await Promise.all([
    prisma.team.count(),
    prisma.match.count({ where: { homeGoals: { not: null } } }),
    prisma.match.findMany({
      distinct: ['season'],
      select: { season: true },
      orderBy: { season: 'desc' },
    }),
    prisma.match.findFirst({
      where: { homeGoals: { not: null } },
      orderBy: { matchDate: 'desc' },
      select: {
        matchDate: true,
        homeGoals: true,
        awayGoals: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    }),
  ])

  res.json({ teams, matchesPlayed, seasons: seasons.map((s) => s.season), latestMatch })
})

app.get('/api/overview/matches', async (req, res) => {
  const dateParam = typeof req.query.date === 'string' ? req.query.date : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
    ? dateParam
    : new Date().toISOString().slice(0, 10)
  const offset = Math.max(-12, Math.min(14, Number(req.query.offset) || 0))
  res.json(await getOverviewMatches(date, offset))
})

app.get('/api/competitions', async (_req, res) => {
  const competitions = await prisma.competition.findMany({
    where: { enabled: true },
    orderBy: [{ tier: 'asc' }, { country: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, country: true, tier: true },
  })
  res.json(competitions)
})

app.get('/api/competitions/:id/table', async (req, res) => {
  const competitionId = Number(req.params.id)
  const season = typeof req.query.season === 'string' ? req.query.season : ''
  if (!Number.isSafeInteger(competitionId) || competitionId <= 0) {
    res.status(400).json({ error: 'Invalid competition id' })
    return
  }
  if (!/^\d{4}\/\d{2}$/.test(season)) {
    res.status(400).json({ error: 'Provide a season such as 2026/27' })
    return
  }

  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    select: { id: true },
  })
  if (!competition) {
    res.status(404).json({ error: 'Competition not found' })
    return
  }

  const matches = await prisma.match.findMany({
    where: {
      competitionId,
      season,
      status: 'FINISHED',
      homeGoals: { not: null },
      awayGoals: { not: null },
    },
    orderBy: { matchDate: 'desc' },
    select: {
      matchDate: true,
      homeGoals: true,
      awayGoals: true,
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
    },
  })

  type Standing = {
    teamId: number
    team: string
    played: number
    wins: number
    draws: number
    losses: number
    goalsFor: number
    goalsAgainst: number
    points: number
    form: ('W' | 'D' | 'L')[]
  }
  const standings = new Map<number, Standing>()
  const getStanding = (teamId: number, team: string) => {
    let row = standings.get(teamId)
    if (!row) {
      row = {
        teamId,
        team,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        form: [],
      }
      standings.set(teamId, row)
    }
    return row
  }

  for (const match of matches) {
    if (match.homeGoals === null || match.awayGoals === null) continue
    const home = getStanding(match.homeTeam.id, match.homeTeam.name)
    const away = getStanding(match.awayTeam.id, match.awayTeam.name)
    home.played++
    away.played++
    home.goalsFor += match.homeGoals
    home.goalsAgainst += match.awayGoals
    away.goalsFor += match.awayGoals
    away.goalsAgainst += match.homeGoals

    if (match.homeGoals > match.awayGoals) {
      home.wins++
      home.points += 3
      away.losses++
      home.form.push('W')
      away.form.push('L')
    } else if (match.homeGoals < match.awayGoals) {
      away.wins++
      away.points += 3
      home.losses++
      home.form.push('L')
      away.form.push('W')
    } else {
      home.draws++
      away.draws++
      home.points++
      away.points++
      home.form.push('D')
      away.form.push('D')
    }
  }

  const table = [...standings.values()]
    .map((row) => ({ ...row, goalDifference: row.goalsFor - row.goalsAgainst, form: row.form.slice(0, 5) }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.goalDifference - a.goalDifference ||
        b.goalsFor - a.goalsFor ||
        a.team.localeCompare(b.team),
    )
  res.json(table)
})

app.get('/api/fixtures', async (req, res) => {
  const dateParam = typeof req.query.date === 'string' ? req.query.date : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : new Date().toISOString().slice(0, 10)
  const offset = Math.max(-12, Math.min(14, Number(req.query.offset) || 0)) // hours ahead of UTC
  const competitionParam = req.query.competitionId
  let competitionId: number | undefined
  if (competitionParam !== undefined) {
    if (typeof competitionParam !== 'string') {
      res.status(400).json({ error: 'Invalid competition id' })
      return
    }
    const parsedCompetitionId = Number(competitionParam)
    if (!Number.isSafeInteger(parsedCompetitionId) || parsedCompetitionId <= 0) {
      res.status(400).json({ error: 'Invalid competition id' })
      return
    }
    competitionId = parsedCompetitionId
  }

  const [y, m, d] = date.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, d) - offset * 3600000)
  const end = new Date(start.getTime() + 24 * 3600000)

  const fixtures = await prisma.match.findMany({
    where: {
      kickoffAt: { gte: start, lt: end },
      ...(competitionId === undefined ? {} : { competitionId }),
    },
    orderBy: { kickoffAt: 'asc' },
    select: {
      id: true,
      season: true,
      kickoffAt: true,
      status: true,
      statusShort: true,
      minute: true,
      homeGoals: true,
      awayGoals: true,
      competition: { select: { id: true, name: true, country: true, tier: true } },
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
    },
  })
  res.json(fixtures)
})

app.get('/api/stats/seasons', async (_req, res) => {
  const rows = await prisma.$queryRaw<
    { season: string; home: bigint; draw: bigint; away: bigint; goals: bigint; played: bigint }[]
  >`
    SELECT m.season,
      COUNT(*) FILTER (WHERE m."homeGoals" > m."awayGoals") AS home,
      COUNT(*) FILTER (WHERE m."homeGoals" = m."awayGoals") AS draw,
      COUNT(*) FILTER (WHERE m."homeGoals" < m."awayGoals") AS away,
      SUM(m."homeGoals" + m."awayGoals") AS goals,
      COUNT(*) AS played
    FROM "Match" m
    JOIN "Competition" c ON c.id = m."competitionId"
    WHERE c."externalId" = 39
      AND m.status = 'FINISHED'
      AND m."homeGoals" IS NOT NULL
      AND m."awayGoals" IS NOT NULL
    GROUP BY m.season
    ORDER BY m.season
  `
  res.json(
    rows.map((r) => ({
      season: r.season,
      home: Number(r.home),
      draw: Number(r.draw),
      away: Number(r.away),
      played: Number(r.played),
      goalsPerMatch: r.played > 0n ? Math.round((Number(r.goals) / Number(r.played)) * 100) / 100 : 0,
    })),
  )
})

app.get('/api/clubs', async (_req, res) => {
  const rows = await prisma.$queryRaw<
    { id: number; externalId: number | null; name: string; country: string | null; played: bigint }[]
  >`
    SELECT t.id, t."externalId", t.name, t.country,
      (SELECT COUNT(*) FROM "Match" m
        WHERE m.status = 'FINISHED'
          AND (m."homeTeamId" = t.id OR m."awayTeamId" = t.id)) AS played
    FROM "Team" t
    ORDER BY t.name
  `
  res.json(rows.map((r) => ({ ...r, played: Number(r.played) })))
})

app.get('/api/teams/:id/squad', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid team id' })
    return
  }

  const team = await prisma.team.findUnique({
    where: { id },
    select: { externalId: true, name: true },
  })
  if (!team) {
    res.status(404).json({ error: 'Team not found' })
    return
  }
  if (team.externalId === null) {
    res.json({
      team: { name: team.name, logo: null },
      players: [],
      updatedAt: null,
      message: 'This club is not linked to a squad provider.',
    })
    return
  }

  const cached = teamSquadCache.get(id)
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.value)
    return
  }

  try {
    const squad = await getTeamSquad(team.externalId)
    const value = {
      team: squad ? { name: squad.teamName, logo: squad.logo } : { name: team.name, logo: null },
      players: squad?.players ?? [],
      updatedAt: new Date().toISOString(),
      message: squad
        ? squad.players.length > 0
          ? null
          : 'The provider has no current squad list for this club.'
        : 'The provider has no current squad list for this club.',
    }
    teamSquadCache.set(id, { value, expiresAt: Date.now() + 24 * 60 * 60_000 })
    res.json(value)
  } catch (error) {
    console.error(`[team-squad] provider request failed for team ${team.externalId}:`, error)
    res.status(503).json({
      error: error instanceof Error ? error.message : 'Current squad data is temporarily unavailable.',
    })
  }
})

app.get('/api/teams/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid team id' })
    return
  }
  const team = await prisma.team.findUnique({
    where: { id },
    select: { id: true, name: true, country: true },
  })
  if (!team) {
    res.status(404).json({ error: 'Team not found' })
    return
  }
  res.json(team)
})

app.get('/api/var/summary', async (_req, res) => {
  const [fixtures, checked, incidents, types, seasons] = await Promise.all([
    prisma.varFixture.count(),
    prisma.varFixture.count({ where: { eventsFetchedAt: { not: null } } }),
    prisma.varIncident.count(),
    prisma.$queryRaw<{ detail: string; n: bigint }[]>`
      SELECT detail, COUNT(*) AS n FROM "VarIncident" GROUP BY detail ORDER BY n DESC
    `,
    prisma.$queryRaw<{ season: number; n: bigint }[]>`
      SELECT season, COUNT(*) AS n FROM "VarFixture"
      WHERE "eventsFetchedAt" IS NOT NULL GROUP BY season ORDER BY season DESC
    `,
  ])
  res.json({
    fixtures,
    checked,
    incidents,
    types: types.map((t) => ({ detail: t.detail, count: Number(t.n) })),
    seasons: seasons.map((s) => ({ season: s.season, checked: Number(s.n) })),
  })
})

app.get('/api/var/incidents', async (req, res) => {
  const season = Number(req.query.season) || undefined
  const detail = typeof req.query.detail === 'string' && req.query.detail ? req.query.detail : undefined
  const limit = Math.min(Number(req.query.limit) || 50, 200)

  const rows = await prisma.varIncident.findMany({
    where: {
      ...(detail ? { detail } : {}),
      ...(season ? { fixture: { season } } : {}),
    },
    orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'asc' }],
    take: limit,
    select: {
      id: true,
      minute: true,
      extra: true,
      teamName: true,
      detail: true,
      fixture: {
        select: {
          externalId: true,
          season: true,
          kickoffAt: true,
          homeTeam: true,
          awayTeam: true,
          homeGoals: true,
          awayGoals: true,
        },
      },
    },
  })
  res.json(rows)
})

const FAN_JURY_VOTING_WINDOW_MS = 72 * 60 * 60 * 1000

app.get('/api/fan-jury/incidents', async (req, res) => {
  const voterKey = typeof req.query.voterKey === 'string' ? req.query.voterKey.trim() : ''
  const limit = Math.min(Number(req.query.limit) || 30, 100)

  const incidents = await prisma.varIncident.findMany({
    orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'asc' }],
    take: limit,
    select: {
      id: true,
      minute: true,
      extra: true,
      teamName: true,
      detail: true,
      votes: {
        where: { voterKey },
        select: { choice: true },
      },
      createdAt: true,
      fixture: {
        select: {
          season: true,
          kickoffAt: true,
          homeTeam: true,
          awayTeam: true,
          homeGoals: true,
          awayGoals: true,
        },
      },
    },
  })

  const now = Date.now()
  const closedIncidentIds = incidents
    .filter((incident) => now >= incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS)
    .map((incident) => incident.id)
  const groupedVotes = closedIncidentIds.length
    ? await prisma.fanVote.groupBy({
        by: ['incidentId', 'choice'],
        where: { incidentId: { in: closedIncidentIds } },
        _count: { _all: true },
      })
    : []

  const counts = new Map<number, { agree: number; disagree: number }>()
  for (const vote of groupedVotes) {
    const current = counts.get(vote.incidentId) ?? { agree: 0, disagree: 0 }
    if (vote.choice === 'agree') current.agree = vote._count._all
    if (vote.choice === 'disagree') current.disagree = vote._count._all
    counts.set(vote.incidentId, current)
  }

  res.json(
    incidents.map((incident) => ({
      id: incident.id,
      minute: incident.minute,
      extra: incident.extra,
      teamName: incident.teamName,
      detail: incident.detail,
      fixture: incident.fixture,
      openedAt: incident.createdAt.toISOString(),
      closesAt: new Date(incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS).toISOString(),
      status:
        now >= incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS ? 'closed' : 'open',
      counts:
        now >= incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS
          ? counts.get(incident.id) ?? { agree: 0, disagree: 0 }
          : null,
      totalVotes:
        now >= incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS
          ? (counts.get(incident.id)?.agree ?? 0) + (counts.get(incident.id)?.disagree ?? 0)
          : null,
      myVote: voterKey ? incident.votes[0]?.choice ?? null : null,
    })),
  )
})

app.post('/api/fan-jury/vote', async (req, res) => {
  const incidentId = Number(req.body?.incidentId)
  const choice = req.body?.choice
  const voterKey = typeof req.body?.voterKey === 'string' ? req.body.voterKey.trim() : ''

  if (!Number.isSafeInteger(incidentId) || incidentId <= 0 || !['agree', 'disagree'].includes(choice)) {
    res.status(400).json({ error: 'A valid incident and vote choice are required' })
    return
  }
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(voterKey)) {
    res.status(400).json({ error: 'A valid voter key is required' })
    return
  }

  const incident = await prisma.varIncident.findUnique({
    where: { id: incidentId },
    select: { createdAt: true },
  })
  if (!incident) {
    res.status(404).json({ error: 'Incident not found' })
    return
  }
  if (Date.now() >= incident.createdAt.getTime() + FAN_JURY_VOTING_WINDOW_MS) {
    res.status(410).json({ error: 'Voting is closed for this case' })
    return
  }

  try {
    await prisma.fanVote.create({
      data: { incidentId, voterKey, choice },
    })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      res.status(409).json({ error: 'You have already voted on this decision' })
      return
    }
    throw error
  }
  res.status(201).json({ ok: true })
})


app.get('/api/referees', async (_req, res) => {
  const rows = await prisma.$queryRaw<
    {
      referee: string
      matches: bigint
      yellow_matches: bigint
      yellows: bigint
      red_matches: bigint
      reds: bigint
      first_season: string
      last_season: string
    }[]
  >`
    SELECT referee,
      COUNT(*) AS matches,
      COUNT(*) FILTER (WHERE "homeYellow" IS NOT NULL AND "awayYellow" IS NOT NULL) AS yellow_matches,
      COALESCE(SUM("homeYellow" + "awayYellow") FILTER (
        WHERE "homeYellow" IS NOT NULL AND "awayYellow" IS NOT NULL
      ), 0) AS yellows,
      COUNT(*) FILTER (WHERE "homeRed" IS NOT NULL AND "awayRed" IS NOT NULL) AS red_matches,
      COALESCE(SUM("homeRed" + "awayRed") FILTER (
        WHERE "homeRed" IS NOT NULL AND "awayRed" IS NOT NULL
      ), 0) AS reds,
      MIN(season) AS first_season,
      MAX(season) AS last_season
    FROM "Match"
    WHERE referee IS NOT NULL
      AND status = 'FINISHED'
    GROUP BY referee
    ORDER BY COUNT(*) DESC, referee
  `

  // The E0 CSV seed contains Premier League-only rows; provider-synced rows carry Competition relations.
  const competitionRows = await prisma.$queryRaw<
    { referee: string; competition: string; country: string }[]
  >`
    SELECT DISTINCT m.referee,
      COALESCE(c.name, 'Premier League') AS competition,
      COALESCE(c.country, 'England') AS country
    FROM "Match" m
    LEFT JOIN "Competition" c ON c.id = m."competitionId"
    WHERE m.referee IS NOT NULL AND m.status = 'FINISHED'
    ORDER BY m.referee, competition
  `

  const competitionsByReferee = new Map<string, { name: string; country: string }[]>()
  for (const row of competitionRows) {
    const items = competitionsByReferee.get(row.referee) ?? []
    items.push({ name: row.competition, country: row.country })
    competitionsByReferee.set(row.referee, items)
  }

  const round = (n: number) => Math.round(n * 100) / 100
  const referees = rows.map((r) => {
    const matches = Number(r.matches)
    const yellowMatches = Number(r.yellow_matches)
    const redMatches = Number(r.red_matches)
    const assignedCompetitions = competitionsByReferee.get(r.referee) ?? []
    return {
      referee: r.referee,
      matches,
      yellowCards: Number(r.yellows),
      yellowMatches,
      yellowsPerMatch: yellowMatches ? round(Number(r.yellows) / yellowMatches) : null,
      redCards: Number(r.reds),
      redMatches,
      redsPerMatch: redMatches ? round(Number(r.reds) / redMatches) : null,
      refereeCountry: null,
      competitions: assignedCompetitions,
      firstSeason: r.first_season,
      lastSeason: r.last_season,
    }
  })
  const totalMatches = rows.reduce((s, r) => s + Number(r.matches), 0)
  const totalYellowMatches = rows.reduce((s, r) => s + Number(r.yellow_matches), 0)
  const totalYellows = rows.reduce((s, r) => s + Number(r.yellows), 0)
  const totalRedMatches = rows.reduce((s, r) => s + Number(r.red_matches), 0)
  const totalReds = rows.reduce((s, r) => s + Number(r.reds), 0)
  res.json({
    average: {
      matches: totalMatches,
      yellowCards: totalYellows,
      yellowMatches: totalYellowMatches,
      yellowsPerMatch: totalYellowMatches ? round(totalYellows / totalYellowMatches) : null,
      redCards: totalReds,
      redMatches: totalRedMatches,
      redsPerMatch: totalRedMatches ? round(totalReds / totalRedMatches) : null,
    },
    referees,
  })
})

app.get('/api/referees/:name', async (req, res) => {
  const referee = typeof req.params.name === 'string' ? req.params.name.trim() : ''
  if (!referee) {
    res.status(400).json({ error: 'A referee name is required' })
    return
  }

  const requestedLimit = req.query.limit === undefined ? 25 : Number(req.query.limit)
  const offset = req.query.offset === undefined ? 0 : Number(req.query.offset)
  if (
    !Number.isInteger(requestedLimit) ||
    requestedLimit < 1 ||
    requestedLimit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    res.status(400).json({ error: 'Limit must be 1–100 and offset must be a non-negative integer' })
    return
  }

  const where = { referee, status: 'FINISHED' }
  const limit = requestedLimit
  const [matchCount, matches, externalMatches] = await Promise.all([
    prisma.match.count({ where }),
    prisma.match.findMany({
      where,
      orderBy: { matchDate: 'desc' },
      skip: offset,
      take: limit,
      select: {
        id: true,
        externalId: true,
        season: true,
        matchDate: true,
        homeGoals: true,
        awayGoals: true,
        homeYellow: true,
        awayYellow: true,
        homeRed: true,
        awayRed: true,
        competition: { select: { name: true, country: true } },
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    }),
    prisma.match.findMany({
      where: { ...where, externalId: { not: null } },
      select: { externalId: true },
    }),
  ])
  const externalIds = externalMatches.flatMap((match) =>
    match.externalId === null ? [] : [match.externalId],
  )
  const varIncidents = externalIds.length
    ? await prisma.varIncident.findMany({
        where: { fixture: { externalId: { in: externalIds } } },
        orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'asc' }],
        take: 100,
        select: {
          id: true,
          minute: true,
          extra: true,
          teamName: true,
          detail: true,
          fixture: {
            select: {
              kickoffAt: true,
              homeTeam: true,
              awayTeam: true,
            },
          },
        },
      })
    : []

  res.json({
    referee,
    refereeCountry: null,
    matchCount,
    penaltyAwards: null,
    penaltyDataAvailable: false,
    matches: matches.map((match) => ({
      ...match,
      competition: match.competition ?? { name: 'Premier League', country: 'England' },
    })),
    varIncidents,
    limit,
    offset,
  })
})

const port = Number(process.env.PORT ?? 4000)
app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`)
  startAutoSync()
})