import 'dotenv/config'

const KEY = process.env.API_FOOTBALL_KEY
if (!KEY) throw new Error('API_FOOTBALL_KEY is missing in server/.env')

const BASE = 'https://v3.football.api-sports.io'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function call(endpoint: string, params: Record<string, string | number> = {}) {
  const url = new URL(`${BASE}/${endpoint}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
  const res = await fetch(url, { headers: { 'x-apisports-key': KEY! } })
  if (res.status === 429) throw new Error('Rate limit reached (HTTP 429). Wait and try again.')
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.pathname}`)
  const body = await res.json()
  const remaining = res.headers.get('x-ratelimit-requests-remaining') ?? 'unknown'
  await sleep(3000)
  return { body, remaining }
}

function showErrors(errors: unknown) {
  const has = Array.isArray(errors) ? errors.length > 0 : errors && Object.keys(errors).length > 0
  if (has) console.log('  PROVIDER MESSAGE:', JSON.stringify(errors))
}

async function main() {
  const season = 2024
  const list = await call('fixtures', { league: 39, season })
  showErrors(list.body.errors)
  const finished: any[] = (list.body.response ?? []).filter((f: any) => f.fixture.status.short === 'FT')
  console.log(`Premier League ${season}: ${finished.length} finished matches`)

  const sample = finished.slice(0, 40)
  const details: Record<string, number> = {}
  const examples: string[] = []
  let withEvents = 0
  let varCount = 0
  let remaining = list.remaining

  for (let i = 0; i < sample.length; i += 20) {
    const ids = sample
      .slice(i, i + 20)
      .map((f) => f.fixture.id)
      .join('-')
    const r = await call('fixtures', { ids })
    remaining = r.remaining
    showErrors(r.body.errors)
    for (const f of r.body.response ?? []) {
      if (Array.isArray(f.events)) withEvents++
      for (const e of f.events ?? []) {
        if (String(e.type).toLowerCase() === 'var') {
          varCount++
          details[e.detail] = (details[e.detail] ?? 0) + 1
          if (examples.length < 10) {
            examples.push(
              `${f.fixture.date?.slice(0, 10)} | ${f.teams.home.name} v ${f.teams.away.name} | ${e.time?.elapsed}' | ${e.team?.name} | ${e.detail}`,
            )
          }
        }
      }
    }
  }

  console.log(`\nMatches that came back with an events list: ${withEvents} of ${sample.length}`)
  console.log(`VAR events found in those matches: ${varCount}`)
  console.log('VAR event types (detail) and how often they occur:')
  console.log(JSON.stringify(details, null, 2))
  console.log('\nExamples:')
  for (const e of examples) console.log('  ' + e)
  console.log(`\nProvider requests left today: ${remaining}`)
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})