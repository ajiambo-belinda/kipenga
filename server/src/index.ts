import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { prisma } from './db.js'
import { getHeadToHead } from './analysis/headToHead.js'
import { getTeamForm, getSeasonSummaries } from './analysis/teamForm.js'
import { startAutoSync } from './jobs/autoSync.js'

const app = express()

app.use(helmet())
app.use(cors({ origin: 'http://localhost:5173' }))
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

app.get('/api/fixtures', async (req, res) => {
  const dateParam = typeof req.query.date === 'string' ? req.query.date : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : new Date().toISOString().slice(0, 10)
  const offset = Math.max(-12, Math.min(14, Number(req.query.offset) || 0)) // hours ahead of UTC

  const [y, m, d] = date.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, d) - offset * 3600000)
  const end = new Date(start.getTime() + 24 * 3600000)

  const fixtures = await prisma.match.findMany({
    where: { kickoffAt: { gte: start, lt: end } },
    orderBy: { kickoffAt: 'asc' },
    select: {
      id: true,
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

const port = Number(process.env.PORT ?? 4000)
app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`)
  startAutoSync()
})