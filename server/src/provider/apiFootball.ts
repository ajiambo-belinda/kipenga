import 'dotenv/config'

const BASE = 'https://v3.football.api-sports.io'
const RESERVE = 10 // stop calling the provider when this few requests are left today

export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'FINISHED' | 'POSTPONED' | 'CANCELLED'

export type ProviderMatch = {
  externalId: number
  kickoffAt: Date
  status: MatchStatus
  statusShort: string
  minute: number | null
  homeGoals: number | null
  awayGoals: number | null
  seasonYear: number
  competition: { externalId: number; name: string; country: string }
  homeTeam: { externalId: number; name: string }
  awayTeam: { externalId: number; name: string }
}

export type FixtureEvent = {
  minute: number | null
  extra: number | null
  type: string
  detail: string
  teamExternalId: number | null
  teamName: string | null
  playerName: string | null
  assistName: string | null
  comments: string | null
}

export type FixtureTeamStatistics = {
  teamExternalId: number | null
  teamName: string
  statistics: { name: string; value: string | number | null }[]
}

export type FixtureLineupPlayer = {
  id: number | null
  name: string
  number: number | null
  position: string | null
  grid: string | null
}

export type FixtureTeamLineup = {
  teamExternalId: number | null
  teamName: string
  formation: string | null
  coach: string | null
  starting: FixtureLineupPlayer[]
  substitutes: FixtureLineupPlayer[]
}

export type SquadPlayer = {
  id: number
  name: string
  age: number | null
  number: number | null
  position: string | null
  photo: string | null
}

export type TeamSquad = {
  teamExternalId: number
  teamName: string
  logo: string | null
  players: SquadPlayer[]
}

let remainingToday: number | null = null
let pendingRequests = 0

export function getRemainingRequests() {
  return remainingToday
}

async function request(endpoint: string, params: Record<string, string | number> = {}) {
  const key = process.env.API_FOOTBALL_KEY
  if (!key) throw new Error('API_FOOTBALL_KEY is missing in server/.env')
  if (remainingToday !== null && remainingToday - pendingRequests <= RESERVE) {
    throw new Error(`Only ${remainingToday} provider requests left today. Stopping to protect the daily limit.`)
  }

  const url = new URL(`${BASE}/${endpoint}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))

  pendingRequests += 1
  let pendingReleased = false
  try {
    const res = await fetch(url, { headers: { 'x-apisports-key': key } })

    const left = res.headers.get('x-ratelimit-requests-remaining')
    pendingRequests -= 1
    pendingReleased = true
    if (left !== null) remainingToday = Number(left)

    if (res.status === 429) throw new Error('Provider rate limit reached (HTTP 429). Try again later.')
    if (!res.ok) throw new Error(`Provider error: HTTP ${res.status} for ${url.pathname}`)

    const body = await res.json()
    const errors = body.errors
    const hasErrors = Array.isArray(errors) ? errors.length > 0 : errors && Object.keys(errors).length > 0
    if (hasErrors) throw new Error(`Provider message: ${JSON.stringify(errors)}`)
    return body
  } finally {
    if (!pendingReleased) pendingRequests -= 1
  }
}

function mapStatus(short: string): MatchStatus {
  switch (short) {
    case 'TBD':
    case 'NS':
      return 'SCHEDULED'
    case '1H':
    case 'HT':
    case '2H':
    case 'ET':
    case 'BT':
    case 'P':
    case 'SUSP':
    case 'INT':
    case 'LIVE':
      return 'LIVE'
    case 'FT':
    case 'AET':
    case 'PEN':
    case 'AWD':
    case 'WO':
      return 'FINISHED'
    case 'PST':
      return 'POSTPONED'
    case 'CANC':
    case 'ABD':
      return 'CANCELLED'
    default:
      return 'SCHEDULED'
  }
}

function normalize(f: any): ProviderMatch {
  const short: string = f.fixture.status.short
  return {
    externalId: f.fixture.id,
    kickoffAt: new Date(f.fixture.date),
    status: mapStatus(short),
    statusShort: short,
    minute: f.fixture.status.elapsed ?? null,
    homeGoals: f.goals.home ?? null,
    awayGoals: f.goals.away ?? null,
    seasonYear: f.league.season,
    competition: { externalId: f.league.id, name: f.league.name, country: f.league.country },
    homeTeam: { externalId: f.teams.home.id, name: f.teams.home.name },
    awayTeam: { externalId: f.teams.away.id, name: f.teams.away.name },
  }
}

export async function getFixturesByDate(date: string): Promise<ProviderMatch[]> {
  const body = await request('fixtures', { date })
  return (body.response ?? []).map(normalize)
}

export async function getLiveFixtures(): Promise<ProviderMatch[]> {
  const body = await request('fixtures', { live: 'all' })
  return (body.response ?? []).map(normalize)
}

export async function getFixtureEvents(fixtureId: number): Promise<FixtureEvent[]> {
  const body = await request('fixtures/events', { fixture: fixtureId })
  return (body.response ?? []).map((event: any) => ({
    minute: event.time?.elapsed ?? null,
    extra: event.time?.extra ?? null,
    type: String(event.type ?? 'Event'),
    detail: String(event.detail ?? 'Event recorded'),
    teamExternalId: event.team?.id ?? null,
    teamName: event.team?.name ?? null,
    playerName: event.player?.name ?? null,
    assistName: event.assist?.name ?? null,
    comments: event.comments ?? null,
  }))
}

export async function getFixtureStatistics(fixtureId: number): Promise<FixtureTeamStatistics[]> {
  const body = await request('fixtures/statistics', { fixture: fixtureId })
  return (body.response ?? []).map((team: any) => ({
    teamExternalId: team.team?.id ?? null,
    teamName: String(team.team?.name ?? 'Unknown team'),
    statistics: (team.statistics ?? []).map((stat: any) => ({
      name: String(stat.type ?? 'Other'),
      value:
        typeof stat.value === 'number' || typeof stat.value === 'string'
          ? stat.value
          : null,
    })),
  }))
}

export async function getFixtureLineups(fixtureId: number): Promise<FixtureTeamLineup[]> {
  const body = await request('fixtures/lineups', { fixture: fixtureId })
  return (body.response ?? []).map((lineup: any) => {
    const mapPlayers = (players: any[] | undefined): FixtureLineupPlayer[] =>
      (players ?? []).map((entry) => {
        const player = entry.player ?? {}
        return {
          id: typeof player.id === 'number' ? player.id : null,
          name: String(player.name ?? 'Unknown player'),
          number: typeof player.number === 'number' ? player.number : null,
          position: typeof player.pos === 'string' ? player.pos : null,
          grid: typeof player.grid === 'string' ? player.grid : null,
        }
      })

    return {
      teamExternalId: typeof lineup.team?.id === 'number' ? lineup.team.id : null,
      teamName: String(lineup.team?.name ?? 'Unknown team'),
      formation: typeof lineup.formation === 'string' ? lineup.formation : null,
      coach: typeof lineup.coach?.name === 'string' ? lineup.coach.name : null,
      starting: mapPlayers(lineup.startXI),
      substitutes: mapPlayers(lineup.substitutes),
    }
  })
}

export async function getTeamSquad(teamId: number): Promise<TeamSquad | null> {
  const body = await request('players/squads', { team: teamId })
  const squad = body.response?.[0]
  if (!squad) return null

  const players: SquadPlayer[] = (squad.players ?? [])
    .filter((player: unknown) => typeof player === 'object' && player !== null)
    .map((player: Record<string, unknown>) => ({
      id: typeof player.id === 'number' ? player.id : 0,
      name: typeof player.name === 'string' ? player.name : 'Unknown player',
      age: typeof player.age === 'number' ? player.age : null,
      number: typeof player.number === 'number' ? player.number : null,
      position: typeof player.position === 'string' ? player.position : null,
      photo: typeof player.photo === 'string' ? player.photo : null,
    }))
    .filter((player: SquadPlayer) => player.id > 0)

  return {
    teamExternalId: typeof squad.team?.id === 'number' ? squad.team.id : teamId,
    teamName: typeof squad.team?.name === 'string' ? squad.team.name : 'Unknown team',
    logo: typeof squad.team?.logo === 'string' ? squad.team.logo : null,
    players,
  }
}