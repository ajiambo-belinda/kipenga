import { Link } from 'react-router-dom'
import { getJson } from '../lib/api'
import { useQuery } from '@tanstack/react-query'
import StatTile from '../components/StatTile'
import ChartCard from '../components/ChartCard'
import ResultsChart from '../components/ResultsChart'
import GoalsChart from '../components/GoalsChart'
import StatusRing from '../components/StatusRing'
import { localDate, hoursAheadOfUtc } from '../lib/dates'

type Fixture = {
  id: number
  kickoffAt: string
  status: 'SCHEDULED' | 'LIVE' | 'FINISHED' | 'POSTPONED' | 'CANCELLED'
  statusShort: string | null
  minute: number | null
  homeGoals: number | null
  awayGoals: number | null
  competition: { name: string; country: string } | null
  homeTeam: { name: string }
  awayTeam: { name: string }
}

type SeasonStat = {
  season: string
  home: number
  draw: number
  away: number
  played: number
  goalsPerMatch: number
}

async function fetchToday(date: string): Promise<Fixture[]> {
  const params = new URLSearchParams({ date, offset: String(hoursAheadOfUtc) })
  return getJson<Fixture[]>(`/api/fixtures?${params}`)
}

async function fetchSeasons(): Promise<SeasonStat[]> {
  return getJson<SeasonStat[]>('/api/stats/seasons')
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function FixtureStatus({ fixture }: { fixture: Fixture }) {
  const styleByStatus = {
    LIVE: 'bg-live text-sidebar',
    FINISHED: 'bg-line text-ink',
    SCHEDULED: 'bg-accent text-sidebar',
    POSTPONED: 'bg-muted text-sidebar',
    CANCELLED: 'bg-muted text-sidebar',
  }
  const labelByStatus = {
    LIVE: fixture.statusShort === 'HT' ? 'Half-time' : fixture.minute ? `${fixture.minute}′` : 'Live',
    FINISHED: 'Full time',
    SCHEDULED: formatTime(fixture.kickoffAt),
    POSTPONED: 'Postponed',
    CANCELLED: 'Cancelled',
  }

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${styleByStatus[fixture.status]}`}>
      {labelByStatus[fixture.status]}
    </span>
  )
}

function MatchdayList({ fixtures }: { fixtures: Fixture[] }) {
  const statusPriority: Record<Fixture['status'], number> = {
    LIVE: 0,
    SCHEDULED: 1,
    FINISHED: 2,
    POSTPONED: 3,
    CANCELLED: 4,
  }
  const sortedFixtures = [...fixtures].sort((a, b) => {
    const priority = statusPriority[a.status] - statusPriority[b.status]
    if (priority !== 0) return priority
    const timeDifference = new Date(a.kickoffAt).getTime() - new Date(b.kickoffAt).getTime()
    return a.status === 'FINISHED' ? -timeDifference : timeDifference
  })

  if (sortedFixtures.length === 0) {
    return (
      <p className="m-0 py-6 text-center text-sm text-muted">
        No fixtures are recorded for tracked competitions today.
      </p>
    )
  }

  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {sortedFixtures.slice(0, 5).map((fixture) => (
        <li key={fixture.id} className="py-3 first:pt-0 last:pb-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="m-0 truncate text-xs text-muted">
              {fixture.competition
                ? `${fixture.competition.country} · ${fixture.competition.name}`
                : 'Competition not listed'}
            </p>
            <FixtureStatus fixture={fixture} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <span className="truncate font-semibold">{fixture.homeTeam.name}</span>
            <span className="font-display text-lg font-bold tabular-nums">
              {fixture.status === 'LIVE' || fixture.status === 'FINISHED'
                ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}`
                : 'v'}
            </span>
            <span className="truncate text-right font-semibold">{fixture.awayTeam.name}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function Overview() {
  const date = localDate(0)
  const today = useQuery({
    queryKey: ['fixtures', date],
    queryFn: () => fetchToday(date),
    refetchInterval: 60_000,
  })
  const seasons = useQuery({ queryKey: ['stats', 'seasons'], queryFn: fetchSeasons })

  const dateLabel = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  if (today.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true">
        <h1 className="mb-0">Overview</h1>
        <p className="text-sm text-muted">Loading today’s match data…</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-28 animate-pulse rounded-2xl border border-line bg-card" />
          ))}
        </div>
      </div>
    )
  }

  if (today.error || !today.data) {
    return (
      <div role="alert" className="rounded-2xl border border-line bg-card p-6">
        <h1 className="mb-2">Overview</h1>
        <p className="m-0 text-muted">Today’s fixture data could not be loaded. Check that the Kipenga API is running.</p>
      </div>
    )
  }

  const fixtures = today.data
  const counts = {
    live: fixtures.filter((fixture) => fixture.status === 'LIVE').length,
    finished: fixtures.filter((fixture) => fixture.status === 'FINISHED').length,
    scheduled: fixtures.filter((fixture) => fixture.status === 'SCHEDULED').length,
    other: fixtures.filter(
      (fixture) => fixture.status === 'POSTPONED' || fixture.status === 'CANCELLED',
    ).length,
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-sidebar">
            Kipenga match centre
          </p>
          <h1 className="mb-1">Overview</h1>
          <p className="m-0 text-sm text-muted">{dateLabel}</p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-card px-3 py-2 text-sm font-semibold">
          <span
            className={`h-2.5 w-2.5 rounded-full ${counts.live > 0 ? 'animate-pulse bg-live' : 'bg-muted'}`}
          />
          {counts.live > 0 ? `${counts.live} live now` : 'Matchday dashboard'}
        </div>
      </header>

      <section aria-label="Today's match statistics">
        <h2 className="mb-3 text-lg">Today at a glance</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            icon="live"
            label="Live matches"
            value={counts.live}
            hint="In play now"
            colour="bg-live"
          />
          <StatTile
            icon="matches"
            label="Matches today"
            value={fixtures.length}
            hint="In competitions we track"
            colour="bg-accent"
          />
          <StatTile
            icon="finished"
            label="Finished"
            value={counts.finished}
            hint="Full-time results"
            colour="bg-purple"
          />
          <StatTile
            icon="upcoming"
            label="Upcoming"
            value={counts.scheduled}
            hint="Not kicked off"
            colour="bg-var"
          />
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <ChartCard title="Matchday fixtures" subtitle="Live scores, results and kick-off times in your local time">
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3 text-xs text-muted">
            <span>
              {fixtures.length === 1 ? '1 fixture' : `${fixtures.length} fixtures`} recorded today
            </span>
            <Link to="/app/matches" className="shrink-0 font-semibold text-sidebar hover:underline">
              All matches →
            </Link>
          </div>
          <MatchdayList fixtures={fixtures} />
        </ChartCard>

        <ChartCard title="Today's match status" subtitle="Breakdown across tracked competitions">
          <StatusRing counts={counts} />
        </ChartCard>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="mb-1 text-lg">Premier League history</h2>
          <p className="m-0 text-sm text-muted">Season-by-season results from finished matches in the database.</p>
          <p className="m-0 mt-1 text-xs text-muted">
            The current season is ongoing, so its figures reflect only matches played so far.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Results by season" subtitle="Share of home wins, draws and away wins">
            {seasons.isLoading && <p className="text-sm text-muted">Loading season statistics…</p>}
            {seasons.error && <p className="text-sm text-muted">Season statistics could not be loaded.</p>}
            {seasons.data?.length === 0 && (
              <p className="text-sm text-muted">No finished Premier League matches are available yet.</p>
            )}
            {seasons.data && seasons.data.length > 0 && <ResultsChart data={seasons.data} />}
          </ChartCard>

          <ChartCard title="Goals per match" subtitle="Average goals in finished matches, by season">
            {seasons.isLoading && <p className="text-sm text-muted">Loading season statistics…</p>}
            {seasons.error && <p className="text-sm text-muted">Season statistics could not be loaded.</p>}
            {seasons.data?.length === 0 && (
              <p className="text-sm text-muted">No finished Premier League matches are available yet.</p>
            )}
            {seasons.data && seasons.data.length > 0 && <GoalsChart data={seasons.data} />}
          </ChartCard>
        </div>
      </section>

      <p className="m-0 text-xs text-muted">
        The dashboard checks for score updates every minute. Displayed scores depend on the latest data synced by the server.
      </p>
    </div>
  )
}
