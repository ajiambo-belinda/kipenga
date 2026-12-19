import 'dotenv/config'
import { prisma } from '../db.js'

const KEY = process.env.API_FOOTBALL_KEY
if (!KEY) throw new Error('API_FOOTBALL_KEY is missing in server/.env')

const BASE = 'https://v3.football.api-sports.io'
const RESERVE = 10 
const DELAY = Number(process.env.VAR_DELAY_MS ?? 6500) // pause between requests, in milliseconds
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let remaining: number | null = null

async function call(
  endpoint: string,
  params: Record<string, string | number>,
  attempt = 1,
): Promise<any> {
  if (remaining !== null && remaining <= RESERVE) {
    throw new Error(`Only ${remaining} provider requests left today. Stopping to protect the daily limit.`)
  }
  const url = new URL(`${BASE}/${endpoint}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
  const res = await fetch(url, { headers: { 'x-apisports-key': KEY! } })
  const left = res.headers.get('x-ratelimit-requests-remaining')
  if (left !== null) remaining = Number(left)

  if (res.status === 429) {
    if (attempt >= 3) throw new Error('Rate limit reached (HTTP 429) after 3 tries. Try again later.')
    console.log('  Rate limit reached. Waiting 65 seconds, then trying again...')
    await sleep(65_000)
    return call(endpoint, params, attempt + 1)
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.pathname}`)

  const body = await res.json()
  const errors = body.errors
  const has = Array.isArray(errors) ? errors.length > 0 : errors && Object.keys(errors).length > 0
  if (has) throw new Error(`Provider message: ${JSON.stringify(errors)}`)
  await sleep(DELAY)
  return body
}
const args = process.argv.slice(2)
const mode = args[0]
const num = (name: string, fallback: number) => {
  const a = args.find((x) => x.startsWith(`--${name}=`))
  return a ? Number(a.split('=')[1]) : fallback
}

// plan: queue every finished match of one season (1 provider request)
async function plan() {
  const league = num('league', 39)
  const season = num('season', 2024)
  const body = await call('fixtures', { league, season })
  const finished: any[] = (body.response ?? []).filter((f: any) => f.fixture.status.short === 'FT')
  let added = 0
  for (const f of finished) {
    const exists = await prisma.varFixture.findUnique({
      where: { externalId: f.fixture.id },
      select: { id: true },
    })
    if (exists) continue
    await prisma.varFixture.create({
      data: {
        externalId: f.fixture.id,
        leagueExternalId: league,
        season,
        kickoffAt: new Date(f.fixture.date),
        homeTeam: f.teams.home.name,
        awayTeam: f.teams.away.name,
        homeGoals: f.goals.home ?? null,
        awayGoals: f.goals.away ?? null,
      },
    })
    added++
  }
  console.log(`League ${league}, season ${season}: ${finished.length} finished matches, ${added} newly queued`)
}

async function planLocal() {
  const league = num('league', 39)
  const season = num('season', new Date().getUTCFullYear())
  const label = `${season}/${String((season + 1) % 100).padStart(2, '0')}`
  const matches = await prisma.match.findMany({
    where: {
      season: label,
      status: 'FINISHED',
      externalId: { not: null },
      kickoffAt: { not: null },
      competition: { externalId: league },
    },
    orderBy: { kickoffAt: 'desc' },
    select: {
      externalId: true,
      kickoffAt: true,
      homeGoals: true,
      awayGoals: true,
      homeTeam: { select: { name: true } },
      awayTeam: { select: { name: true } },
    },
  })

  let added = 0
  for (const match of matches) {
    if (match.externalId === null || match.kickoffAt === null) continue
    const exists = await prisma.varFixture.findUnique({
      where: { externalId: match.externalId },
      select: { id: true },
    })
    if (exists) continue
    await prisma.varFixture.create({
      data: {
        externalId: match.externalId,
        leagueExternalId: league,
        season,
        kickoffAt: match.kickoffAt,
        homeTeam: match.homeTeam.name,
        awayTeam: match.awayTeam.name,
        homeGoals: match.homeGoals,
        awayGoals: match.awayGoals,
      },
    })
    added++
  }
  console.log(`Local league ${league}, season ${label}: ${matches.length} finished matches, ${added} newly queued`)
}

// run: fetch events for queued matches, one request each, and keep only the VAR events
async function run() {
  const limit = num('limit', 40)
  const pending = await prisma.varFixture.findMany({
    where: { eventsFetchedAt: null },
    orderBy: [{ season: 'desc' }, { kickoffAt: 'desc' }],
    take: limit,
  })
  console.log(`Fetching events for ${pending.length} matches...`)
  let done = 0
  let found = 0
  try {
    for (const fx of pending) {
      const body = await call('fixtures/events', { fixture: fx.externalId })
      const events: any[] = body.response ?? []
      const vars = events.filter((e) => String(e.type).toLowerCase() === 'var')
      await prisma.$transaction([
        prisma.varIncident.deleteMany({ where: { fixtureId: fx.id } }),
        prisma.varIncident.createMany({
          data: vars.map((e) => ({
            fixtureId: fx.id,
            minute: e.time?.elapsed ?? 0,
            extra: e.time?.extra ?? null,
            teamName: e.team?.name ?? null,
            detail: String(e.detail ?? 'Unknown'),
          })),
        }),
        prisma.varFixture.update({ where: { id: fx.id }, data: { eventsFetchedAt: new Date() } }),
      ])
      done++
      found += vars.length
    }
  } finally {
    console.log(`Finished ${done} matches, found ${found} VAR events. Requests left today: ${remaining ?? 'unknown'}`)
  }
}

async function status() {
  const total = await prisma.varFixture.count()
  const fetched = await prisma.varFixture.count({ where: { eventsFetchedAt: { not: null } } })
  const incidents = await prisma.varIncident.count()
  console.log(`Matches queued: ${total}. Events fetched for: ${fetched}. Still to fetch: ${total - fetched}.`)
  console.log(`VAR events saved: ${incidents}`)
  const rows = await prisma.$queryRaw<{ detail: string; n: bigint }[]>`
    SELECT detail, COUNT(*) AS n FROM "VarIncident" GROUP BY detail ORDER BY n DESC
  `
  for (const r of rows) console.log(`  ${r.detail}: ${Number(r.n)}`)
}

async function main() {
  if (mode === 'plan') await plan()
  else if (mode === 'plan-local') await planLocal()
  else if (mode === 'run') await run()
  else if (mode === 'status') await status()
  else console.log('Usage: tsx src/scripts/varImport.ts plan|plan-local|run|status [--season=2024] [--league=39] [--limit=40]')
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())