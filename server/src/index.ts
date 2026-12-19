import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { prisma } from './db.js'
import { getHeadToHead } from './analysis/headToHead.js'
import { getTeamForm, getSeasonSummaries } from './analysis/teamForm.js'
import { answerQuestion } from './analysis/ask.js'
import { getOverviewMatches } from './analysis/overviewMatches.js'
import { startAutoSync } from './jobs/autoSync.js'
import {
  getFixtureEvents,
  getFixtureStatistics,
  type FixtureTeamStatistics,
} from './provider/apiFootball.js'

const app = express()
type MatchCentreResponse = {
  events: Awaited<ReturnType<typeof getFixtureEvents>> | null
  statistics: {
    home: FixtureTeamStatistics['statistics']
    away: FixtureTeamStatistics['statistics']
  } | null
  errors: { events?: string; statistics?: string }
  updatedAt: string
  message: string | null
}
const matchCentreCache = new Map<number, { expiresAt: number; value: MatchCentreResponse }>()

app.use(helmet())
app.use(
  cors({
    origin: (origin, callback) => {
      const isLocalDevOrigin = origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      const isConfiguredClientOrigin = origin && origin === process.env.CLIENT_ORIGIN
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

app.get('/api/teams/:id/form', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid team id' })
    return
  }
  const limit = Math.min(Number(req.query.limit) || 5, 20)
  res.json(await getTeamForm(id, limit))
})

app.post('/api/ask', async (req, res) => {
  const question = req.body?.question
  if (typeof question !== 'string' || question.trim().length === 0 || question.length > 500) {
    res.status(400).json({ error: 'Provide a question between 1 and 500 characters' })
    return
  }
  res.json(await answerQuestion(question.trim()))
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
      errors: {},
      updatedAt: null,
      message: 'Provider event and statistics data is unavailable for this match.',
    })
    return
  }
  if (match.status === 'SCHEDULED') {
    res.json({
      events: null,
      statistics: null,
      errors: {},
      updatedAt: null,
      message: 'Commentary and statistics will be available after kick-off, if covered by the provider.',
    })
    return
  }

  const cached = matchCentreCache.get(match.externalId)
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.value)
    return
  }

  const [eventResult, statsResult] = await Promise.allSettled([
    getFixtureEvents(match.externalId),
    getFixtureStatistics(match.externalId),
  ])
  const errors: { events?: string; statistics?: string } = {}
  const events = eventResult.status === 'fulfilled' ? eventResult.value : null
  const providerStats = statsResult.status === 'fulfilled' ? statsResult.value : null

  if (eventResult.status === 'rejected') {
    errors.events = eventResult.reason instanceof Error ? eventResult.reason.message : 'Event request failed'
    console.error(`[match-centre] events failed for fixture ${match.externalId}:`, eventResult.reason)
  }
  if (statsResult.status === 'rejected') {
    errors.statistics = statsResult.reason instanceof Error ? statsResult.reason.message : 'Statistics request failed'
    console.error(`[match-centre] statistics failed for fixture ${match.externalId}:`, statsResult.reason)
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

  const value = {
    events,
    statistics: homeStats && awayStats ? { home: homeStats.statistics, away: awayStats.statistics } : null,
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
    { id: number; name: string; country: string | null; played: bigint }[]
  >`
    SELECT t.id, t.name, t.country,
      (SELECT COUNT(*) FROM "Match" m
        WHERE m.status = 'FINISHED'
          AND (m."homeTeamId" = t.id OR m."awayTeamId" = t.id)) AS played
    FROM "Team" t
    ORDER BY t.name
  `
  res.json(rows.map((r) => ({ ...r, played: Number(r.played) })))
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
        where: voterKey ? { voterKey } : {},
        select: { choice: true },
      },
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

  const incidentIds = incidents.map((incident) => incident.id)
  const groupedVotes = await prisma.fanVote.groupBy({
    by: ['incidentId', 'choice'],
    where: { incidentId: { in: incidentIds } },
    _count: { _all: true },
  })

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
      counts: counts.get(incident.id) ?? { agree: 0, disagree: 0 },
      myVote: voterKey ? incident.votes[0]?.choice ?? null : null,
    })),
  )
})

app.post('/api/fan-jury/vote', async (req, res) => {
  const incidentId = Number(req.body?.incidentId)
  const choice = req.body?.choice
  const voterKey = typeof req.body?.voterKey === 'string' ? req.body.voterKey.trim() : ''

  if (!Number.isInteger(incidentId) || !['agree', 'disagree'].includes(choice)) {
    res.status(400).json({ error: 'A valid incident and vote choice are required' })
    return
  }
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(voterKey)) {
    res.status(400).json({ error: 'A valid voter key is required' })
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
    { referee: string; matches: bigint; yellows: bigint; reds: bigint; first_season: string; last_season: string }[]
  >`
    SELECT referee,
      COUNT(*) AS matches,
      SUM("homeYellow" + "awayYellow") AS yellows,
      SUM("homeRed" + "awayRed") AS reds,
      MIN(season) AS first_season,
      MAX(season) AS last_season
    FROM "Match"
    WHERE referee IS NOT NULL
      AND status = 'FINISHED'
      AND "homeYellow" IS NOT NULL AND "awayYellow" IS NOT NULL
      AND "homeRed" IS NOT NULL AND "awayRed" IS NOT NULL
    GROUP BY referee
    ORDER BY COUNT(*) DESC, referee
  `
  const round = (n: number) => Math.round(n * 100) / 100
  const referees = rows.map((r) => {
    const matches = Number(r.matches)
    return {
      referee: r.referee,
      matches,
      yellowsPerMatch: round(Number(r.yellows) / matches),
      redsPerMatch: round(Number(r.reds) / matches),
      firstSeason: r.first_season,
      lastSeason: r.last_season,
    }
  })
  const totalMatches = rows.reduce((s, r) => s + Number(r.matches), 0)
  const totalYellows = rows.reduce((s, r) => s + Number(r.yellows), 0)
  const totalReds = rows.reduce((s, r) => s + Number(r.reds), 0)
  res.json({
    average: {
      matches: totalMatches,
      yellowsPerMatch: totalMatches ? round(totalYellows / totalMatches) : 0,
      redsPerMatch: totalMatches ? round(totalReds / totalMatches) : 0,
    },
    referees,
  })
})

const port = Number(process.env.PORT ?? 4000)
app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`)
  startAutoSync()
})