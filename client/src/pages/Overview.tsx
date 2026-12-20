import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getJson } from '../lib/api'
import { useQuery } from '@tanstack/react-query'
import TeamBadge from '../components/TeamBadge'
import StatTile from '../components/StatTile'
import ChartCard from '../components/ChartCard'
import ResultsChart from '../components/ResultsChart'
import GoalsChart from '../components/GoalsChart'
import StatusRing from '../components/StatusRing'
import { localDate, hoursAheadOfUtc } from '../lib/dates'

type Fixture = {
  id: number
  season: string
  matchDate: string
  kickoffAt: string | null
  status: 'SCHEDULED' | 'LIVE' | 'FINISHED' | 'POSTPONED' | 'CANCELLED'
  statusShort: string | null
  minute: number | null
  homeGoals: number | null
  awayGoals: number | null
  competition: { id: number; name: string; country: string } | null
  homeTeam: { id: number; name: string }
  awayTeam: { id: number; name: string }
}

type OverviewMatches = {
  today: Fixture[]
  upcoming: Fixture[]
  finished: Fixture[]
}

type SeasonStat = {
  season: string
  home: number
  draw: number
  away: number
  played: number
  goalsPerMatch: number
}

type MatchEvent = {
  minute: number | null
  extra: number | null
  type: string
  detail: string
  teamName: string | null
  playerName: string | null
  assistName: string | null
  comments: string | null
}

type MatchStatistic = { name: string; value: string | number | null }
type LineupPlayer = {
  id: number | null
  name: string
  number: number | null
  position: string | null
  grid: string | null
}
type TeamLineup = {
  teamExternalId: number | null
  teamName: string
  formation: string | null
  coach: string | null
  starting: LineupPlayer[]
  substitutes: LineupPlayer[]
}
type MatchCentreData = {
  events: MatchEvent[] | null
  statistics: { home: MatchStatistic[]; away: MatchStatistic[] } | null
  lineups: { home: TeamLineup; away: TeamLineup } | null
  errors: { events?: string; statistics?: string; lineups?: string }
  updatedAt: string | null
  message: string | null
}

type MatchTab = 'Summary' | 'Statistics' | 'Events' | 'Players'

async function fetchOverviewMatches(date: string): Promise<OverviewMatches> {
  const params = new URLSearchParams({ date, offset: String(hoursAheadOfUtc) })
  return getJson<OverviewMatches>(`/api/overview/matches?${params}`)
}

async function fetchSeasons(): Promise<SeasonStat[]> {
  return getJson<SeasonStat[]>('/api/stats/seasons')
}

async function fetchMatchCentre(id: number): Promise<MatchCentreData> {
  return getJson<MatchCentreData>(`/api/matches/${id}/live-centre`)
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatKickoffDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function eventMinute(event: MatchEvent) {
  if (event.minute === null) return '—'
  return `${event.minute}${event.extra ? `+${event.extra}` : ''}′`
}

function numericValue(value: string | number | null) {
  if (value === null) return null
  const parsed = Number(String(value).replace(/[% ,]/g, ''))
  return Number.isFinite(parsed) ? parsed : null
}

function MatchEvents({ events, emptyMessage }: { events: MatchEvent[] | null; emptyMessage: string }) {
  if (!events?.length) {
    return <p className="m-0 text-sm text-on-dark/60">{emptyMessage}</p>
  }

  return (
    <ol className="m-0 list-none divide-y divide-white/10 p-0">
      {events.map((event, index) => (
        <li key={`${event.minute}-${event.type}-${index}`} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="w-12 shrink-0 text-sm font-bold text-live">{eventMinute(event)}</span>
          <div className="min-w-0">
            <p className="m-0 text-sm font-semibold">
              {event.detail}
              {event.type !== 'Event' && <span className="ml-2 text-xs font-normal text-on-dark/55">{event.type}</span>}
            </p>
            {(event.playerName || event.assistName || event.teamName) && (
              <div className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-dark/60">
                {event.playerName && <span>{event.playerName}</span>}
                {event.assistName && <span>Assist: {event.assistName}</span>}
                {event.teamName && (
                  <span className="inline-flex items-center gap-1">
                    <TeamBadge teamName={event.teamName} size="sm" />
                    {event.teamName}
                  </span>
                )}
              </div>
            )}
            {event.comments && <p className="m-0 mt-1 text-xs text-on-dark/60">{event.comments}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}

function MatchStatistics({
  fixture,
  statistics,
  message,
  error,
  isLoading = false,
}: {
  fixture: Fixture | null
  statistics: MatchCentreData['statistics']
  message: string | null | undefined
  error: string | undefined
  isLoading?: boolean
}) {
  if (isLoading) return <p className="m-0 text-sm text-on-dark/60">Loading match statistics…</p>
  if (error) return <p role="alert" className="m-0 text-sm text-red-300">Statistics unavailable: {error}</p>
  if (message) return <p className="m-0 text-sm text-on-dark/60">{message}</p>
  if (!statistics) {
    return <p className="m-0 text-sm text-on-dark/60">No match statistics are available from the provider.</p>
  }

  const rows = statistics.home
    .map((home) => ({ home, away: statistics.away.find((stat) => stat.name === home.name) }))
    .filter((row) => row.away)
    .slice(0, 6)

  if (rows.length === 0) {
    return <p className="m-0 text-sm text-on-dark/60">No comparable statistics were returned for this match.</p>
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_auto_1fr] gap-3 text-[10px] font-bold uppercase tracking-wide text-on-dark/55">
        <span className="flex min-w-0 items-center gap-1">
          {fixture?.homeTeam.name && (
            <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
          )}
          <span className="truncate">{fixture?.homeTeam.name ?? 'Home'}</span>
        </span>
        <span>Match stat</span>
        <span className="flex min-w-0 items-center justify-end gap-1">
          {fixture?.awayTeam.name && (
            <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
          )}
          <span className="truncate text-right">{fixture?.awayTeam.name ?? 'Away'}</span>
        </span>
      </div>
      {rows.map(({ home, away }) => {
        const homeValue = numericValue(home.value)
        const awayValue = numericValue(away?.value ?? null)
        const total = (homeValue ?? 0) + (awayValue ?? 0)
        const homeShare = total > 0 ? ((homeValue ?? 0) / total) * 100 : 50
        return (
          <div key={home.name}>
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold">{home.value ?? '—'}</span>
              <span className="text-center text-on-dark/65">{home.name}</span>
              <span className="font-bold">{away?.value ?? '—'}</span>
            </div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
              <span className="bg-live" style={{ width: `${homeShare}%` }} />
              <span className="flex-1 bg-accent" />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TeamLineup({ team }: { team: TeamLineup }) {
  function playerList(title: string, players: LineupPlayer[]) {
    return (
      <div>
        <h3 className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-on-dark/55">{title}</h3>
        {players.length ? (
          <ul className="m-0 list-none divide-y divide-white/10 p-0">
            {players.map((player, index) => (
              <li
                key={`${player.id ?? player.number ?? player.name}-${index}`}
                className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/10 text-xs font-bold text-live">
                  {player.number ?? '—'}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{player.name}</span>
                {player.position && (
                  <span className="shrink-0 text-xs text-on-dark/55">{player.position}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-on-dark/55">No players listed.</p>
        )}
      </div>
    )
  }

  return (
    <section className="rounded-xl bg-white/5 p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="m-0 flex items-center gap-2 text-sm font-bold">
            <TeamBadge externalId={team.teamExternalId} teamName={team.teamName} size="sm" />
            {team.teamName}
          </h3>
          {team.coach && <p className="m-0 mt-1 text-xs text-on-dark/55">Coach: {team.coach}</p>}
        </div>
        {team.formation && (
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-live">
            {team.formation}
          </span>
        )}
      </header>
      {playerList('Starting lineup', team.starting)}
      {playerList('Substitutes', team.substitutes)}
    </section>
  )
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
    SCHEDULED: formatTime(fixture.kickoffAt ?? fixture.matchDate),
    POSTPONED: 'Postponed',
    CANCELLED: 'Cancelled',
  }

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${styleByStatus[fixture.status]}`}>
      {labelByStatus[fixture.status]}
    </span>
  )
}

function MatchdaySection({
  title,
  fixtures,
  emptyMessage,
  newestFirst = false,
}: {
  title: string
  fixtures: Fixture[]
  emptyMessage: string
  newestFirst?: boolean
}) {
  const sortedFixtures = [...fixtures].sort((a, b) => {
    const timeDifference =
      new Date(a.kickoffAt ?? a.matchDate).getTime() -
      new Date(b.kickoffAt ?? b.matchDate).getTime()
    return newestFirst ? -timeDifference : timeDifference
  })
  const visibleFixtures = sortedFixtures.slice(0, 5)

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-sm font-bold">{title}</h3>
        <span className="text-xs text-muted">{fixtures.length}</span>
      </div>
      {visibleFixtures.length === 0 ? (
        <p className="m-0 py-2 text-sm text-muted">{emptyMessage}</p>
      ) : (
        <>
          <ul className="m-0 list-none divide-y divide-line p-0">
            {visibleFixtures.map((fixture) => (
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
                  <span className="flex min-w-0 items-center gap-1">
                    <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
                    <span className="truncate font-semibold">{fixture.homeTeam.name}</span>
                  </span>
                  <span className="font-display text-lg font-bold tabular-nums">
                    {fixture.status === 'LIVE' || fixture.status === 'FINISHED'
                      ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}`
                      : 'v'}
                  </span>
                  <span className="flex min-w-0 items-center justify-end gap-1">
                    <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
                    <span className="truncate text-right font-semibold">{fixture.awayTeam.name}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {sortedFixtures.length > visibleFixtures.length && (
            <p className="mb-0 mt-2 text-xs text-muted">
              Showing {visibleFixtures.length} of {sortedFixtures.length}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function MatchdayList({ fixtures }: { fixtures: Fixture[] }) {
  const live = fixtures.filter((fixture) => fixture.status === 'LIVE')
  const scheduled = fixtures.filter((fixture) => fixture.status === 'SCHEDULED')
  const finished = fixtures.filter((fixture) => fixture.status === 'FINISHED')
  const other = fixtures.filter(
    (fixture) => fixture.status === 'POSTPONED' || fixture.status === 'CANCELLED',
  )

  return (
    <div className="space-y-5">
      <MatchdaySection title="Live now" fixtures={live} emptyMessage="No games are in play right now." />
      <MatchdaySection
        title="Upcoming today"
        fixtures={scheduled}
        emptyMessage="No upcoming games today."
      />
      <MatchdaySection
        title="Played today"
        fixtures={finished}
        emptyMessage="No games have finished today."
        newestFirst
      />
      {other.length > 0 && (
        <MatchdaySection title="Postponed or cancelled" fixtures={other} emptyMessage="" />
      )}
    </div>
  )
}

function UpcomingList({ fixtures }: { fixtures: Fixture[] }) {
  if (fixtures.length === 0) {
    return <p className="m-0 py-4 text-sm text-muted">No upcoming fixtures are saved for tomorrow.</p>
  }

  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {fixtures.map((fixture) => (
        <li key={fixture.id} className="py-3 first:pt-0 last:pb-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="m-0 truncate text-xs text-muted">
              {fixture.competition
                ? `${fixture.competition.country} · ${fixture.competition.name}`
                : fixture.season}
            </p>
            <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-sidebar">
              {fixture.kickoffAt ? formatKickoffDate(fixture.kickoffAt) : formatDate(fixture.matchDate)}
              {fixture.kickoffAt && ` · ${formatTime(fixture.kickoffAt)}`}
            </span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <span className="flex min-w-0 items-center gap-1">
              <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
              <span className="truncate font-semibold">{fixture.homeTeam.name}</span>
            </span>
            <span className="font-display font-bold">v</span>
            <span className="flex min-w-0 items-center justify-end gap-1">
              <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
              <span className="truncate text-right font-semibold">{fixture.awayTeam.name}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

function FinishedList({ fixtures }: { fixtures: Fixture[] }) {
  if (fixtures.length === 0) {
    return <p className="m-0 py-4 text-sm text-muted">No finished results are saved yet.</p>
  }

  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {fixtures.map((fixture) => (
        <li key={fixture.id} className="py-3 first:pt-0 last:pb-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="m-0 truncate text-xs text-muted">
              {fixture.competition
                ? `${fixture.competition.country} · ${fixture.competition.name}`
                : `${fixture.season} season`}
            </p>
            <span className="shrink-0 text-xs text-muted">{formatDate(fixture.matchDate)}</span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <span className="flex min-w-0 items-center gap-1">
              <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
              <span className="truncate font-semibold">{fixture.homeTeam.name}</span>
            </span>
            <span className="font-display text-lg font-bold tabular-nums">
              {fixture.homeGoals}–{fixture.awayGoals}
            </span>
            <span className="flex min-w-0 items-center justify-end gap-1">
              <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
              <span className="truncate text-right font-semibold">{fixture.awayTeam.name}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function Overview() {
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null)
  const [activeTab, setActiveTab] = useState<MatchTab>('Summary')
  const date = localDate(0)
  const today = useQuery({
    queryKey: ['overview-matches', date],
    queryFn: () => fetchOverviewMatches(date),
    refetchInterval: 60_000,
  })
  const seasons = useQuery({ queryKey: ['stats', 'seasons'], queryFn: fetchSeasons })
  const fixtures = today.data?.today ?? []
  const allFixtures = [
    ...fixtures,
    ...(today.data?.finished ?? []),
    ...(today.data?.upcoming ?? []),
  ].filter((fixture, index, list) => list.findIndex((item) => item.id === fixture.id) === index)
  const suggestedFixture =
    fixtures.find((fixture) => fixture.status === 'LIVE') ??
    fixtures.find((fixture) => fixture.status === 'FINISHED') ??
    today.data?.finished[0] ??
    fixtures.find((fixture) => fixture.status === 'SCHEDULED') ??
    today.data?.upcoming[0] ??
    null
  const selectedFixture =
    allFixtures.find((fixture) => fixture.id === selectedMatchId) ?? suggestedFixture
  const matchCentre = useQuery({
    queryKey: ['match-centre', selectedFixture?.id],
    queryFn: () => {
      if (!selectedFixture) throw new Error('No match selected')
      return fetchMatchCentre(selectedFixture.id)
    },
    enabled: selectedFixture !== null,
    refetchInterval: selectedFixture?.status === 'LIVE' ? 5 * 60_000 : false,
  })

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

  const counts = {
    live: fixtures.filter((fixture) => fixture.status === 'LIVE').length,
    finished: fixtures.filter((fixture) => fixture.status === 'FINISHED').length,
    scheduled: fixtures.filter((fixture) => fixture.status === 'SCHEDULED').length,
    other: fixtures.filter(
      (fixture) => fixture.status === 'POSTPONED' || fixture.status === 'CANCELLED',
    ).length,
  }
  const matchdayFixtures = fixtures.length > 0 ? fixtures : today.data.finished
  const goalContributors = (matchCentre.data?.events ?? []).filter(
    (event) =>
      /goal/i.test(`${event.type} ${event.detail}`) &&
      (event.playerName || event.assistName),
  )

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-sidebar">
            Kipenga · Matchday
          </p>
          <h1 className="mb-1">Overview</h1>
          <p className="m-0 text-sm text-muted">{dateLabel}</p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-card px-3 py-2 text-sm font-semibold">
          <span
            className={`h-2.5 w-2.5 rounded-full ${counts.live > 0 ? 'animate-pulse bg-live' : 'bg-muted'}`}
          />
          {counts.live > 0 ? `${counts.live} live now` : 'No games live right now'}
        </div>
      </header>

      <section
        aria-label="Featured match dashboard"
        className="grid items-start gap-4 xl:grid-cols-[minmax(230px,0.85fr)_minmax(390px,1.35fr)_minmax(260px,0.9fr)]"
      >
        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl bg-night text-on-dark">
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <h2 className="m-0 text-base">Matchday</h2>
                <p className="m-0 mt-1 text-xs text-on-dark/55">
                  {fixtures.length ? 'Today’s fixtures' : 'Latest finished matches'}
                </p>
              </div>
              <Link to="/app/matches" className="text-xs font-semibold text-live hover:underline">
                All matches
              </Link>
            </header>
            {matchdayFixtures.length === 0 ? (
              <p className="m-0 p-4 text-sm text-on-dark/60">No fixtures or recent results are available.</p>
            ) : (
              <ul className="m-0 max-h-[26rem] list-none overflow-y-auto p-0">
                {matchdayFixtures.slice(0, 8).map((fixture) => {
                  const isSelected = selectedFixture?.id === fixture.id
                  return (
                    <li key={fixture.id} className="border-b border-white/10 last:border-b-0">
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setSelectedMatchId(fixture.id)
                          setActiveTab('Summary')
                        }}
                        className={`w-full px-4 py-3 text-left transition-colors ${
                          isSelected ? 'bg-white/10' : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="truncate text-[10px] uppercase tracking-wide text-on-dark/55">
                            {fixture.competition?.name ?? fixture.season}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-live">
                            {fixture.status === 'LIVE'
                              ? fixture.minute
                                ? `${fixture.minute}′`
                                : 'LIVE'
                              : fixture.status === 'FINISHED'
                                ? 'FT'
                                : fixture.status === 'SCHEDULED'
                                  ? formatTime(fixture.kickoffAt ?? fixture.matchDate)
                                  : fixture.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs">
                          <span className="flex min-w-0 items-center gap-1">
                            <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
                            <span className="truncate font-semibold">{fixture.homeTeam.name}</span>
                          </span>
                          <span className="font-display font-bold tabular-nums">
                            {fixture.status === 'LIVE' || fixture.status === 'FINISHED'
                              ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}`
                              : 'v'}
                          </span>
                          <span className="flex min-w-0 items-center justify-end gap-1">
                            <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
                            <span className="truncate text-right font-semibold">{fixture.awayTeam.name}</span>
                          </span>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-sidebar p-4 text-on-dark">
            <h2 className="m-0 text-base">Match timeline</h2>
            <p className="mb-4 mt-1 text-xs text-on-dark/55">
              Provider-reported events · no broadcast footage
            </p>
            {matchCentre.isLoading && <p className="m-0 text-sm text-on-dark/60">Loading events…</p>}
            {matchCentre.error && (
              <p role="alert" className="m-0 text-sm text-red-300">
                Could not load match events. {matchCentre.error.message}
              </p>
            )}
            {matchCentre.data?.errors.events && (
              <p role="alert" className="m-0 text-sm text-red-300">
                Events unavailable: {matchCentre.data.errors.events}
              </p>
            )}
            {!matchCentre.isLoading && !matchCentre.error && !matchCentre.data?.errors.events && (
              <MatchEvents
                events={matchCentre.data?.events?.slice(0, 4) ?? null}
                emptyMessage={
                  matchCentre.data?.message ??
                  'No event timeline is available for this match from the provider.'
                }
              />
            )}
          </section>
        </div>

        <section className="overflow-hidden rounded-2xl bg-sidebar text-on-dark">
          {selectedFixture ? (
            <>
              <div className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-live">
                      {selectedFixture.competition?.name ?? 'Featured match'}
                    </p>
                    <p className="m-0 mt-1 text-xs text-on-dark/55">
                      {selectedFixture.competition?.country ?? 'Competition'} · {selectedFixture.season}
                    </p>
                  </div>
                  <FixtureStatus fixture={selectedFixture} />
                </div>

                <div className="mt-7 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div className="min-w-0 text-center">
                    <span className="flex justify-center">
                      <TeamBadge teamId={selectedFixture.homeTeam.id} teamName={selectedFixture.homeTeam.name} size="lg" />
                    </span>
                    <p className="mb-0 mt-2 truncate text-sm font-semibold">{selectedFixture.homeTeam.name}</p>
                  </div>
                  <div className="text-center">
                    <p className="m-0 font-display text-3xl font-bold tabular-nums sm:text-5xl">
                      {selectedFixture.status === 'LIVE' || selectedFixture.status === 'FINISHED'
                        ? `${selectedFixture.homeGoals ?? 0}–${selectedFixture.awayGoals ?? 0}`
                        : 'VS'}
                    </p>
                    <p className="m-0 mt-2 text-[10px] font-bold uppercase tracking-wide text-on-dark/55">
                      {selectedFixture.status === 'FINISHED'
                        ? 'Full time'
                        : selectedFixture.status === 'LIVE'
                          ? selectedFixture.statusShort === 'HT'
                            ? 'Half time'
                            : 'In play'
                          : 'Kick-off'}
                    </p>
                  </div>
                  <div className="min-w-0 text-center">
                    <span className="flex justify-center">
                      <TeamBadge teamId={selectedFixture.awayTeam.id} teamName={selectedFixture.awayTeam.name} size="lg" />
                    </span>
                    <p className="mb-0 mt-2 truncate text-sm font-semibold">{selectedFixture.awayTeam.name}</p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-white/10 pt-4 text-xs text-on-dark/55">
                  <span>{formatKickoffDate(selectedFixture.kickoffAt ?? selectedFixture.matchDate)}</span>
                  <span>{formatTime(selectedFixture.kickoffAt ?? selectedFixture.matchDate)}</span>
                  <span>{selectedFixture.competition?.country ?? selectedFixture.season}</span>
                </div>
              </div>

              <div className="flex gap-1 overflow-x-auto border-y border-white/10 px-3">
                {(['Summary', 'Statistics', 'Events', 'Players'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`shrink-0 border-b-2 px-3 py-3 text-xs font-bold ${
                      activeTab === tab
                        ? 'border-live text-live'
                        : 'border-transparent text-on-dark/55 hover:text-on-dark'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <div className="min-h-44 p-5">
                {activeTab === 'Summary' && (
                  <div>
                    <h2 className="m-0 text-base">Match overview</h2>
                    <p className="mb-0 mt-2 text-sm text-on-dark/65">
                      {selectedFixture.status === 'SCHEDULED'
                        ? 'Match events and statistics may become available after kick-off, depending on provider coverage.'
                        : matchCentre.data?.message ??
                          'Match details are limited to the information currently supplied by the data provider.'}
                    </p>
                    {matchCentre.data?.updatedAt && (
                      <p className="mb-0 mt-4 text-[10px] text-on-dark/45">
                        Match data checked {new Date(matchCentre.data.updatedAt).toLocaleTimeString('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                  </div>
                )}
                {activeTab === 'Statistics' && (
                  <MatchStatistics
                    fixture={selectedFixture}
                    statistics={matchCentre.data?.statistics ?? null}
                    message={matchCentre.data?.message}
                    error={matchCentre.data?.errors.statistics}
                    isLoading={matchCentre.isLoading}
                  />
                )}
                {activeTab === 'Events' && (
                  <div>
                    <h2 className="mb-4 mt-0 text-base">Commentary & key events</h2>
                    {matchCentre.data?.errors.events ? (
                      <p role="alert" className="m-0 text-sm text-red-300">
                        Events unavailable: {matchCentre.data.errors.events}
                      </p>
                    ) : (
                      <MatchEvents
                        events={matchCentre.data?.events ?? null}
                        emptyMessage={
                          matchCentre.data?.message ??
                          'No key events are available for this match from the provider.'
                        }
                      />
                    )}
                  </div>
                )}
                {activeTab === 'Players' && (
                  <div>
                    <h2 className="mb-4 mt-0 text-base">Players & substitutes</h2>
                    {matchCentre.isLoading && (
                      <p className="m-0 text-sm text-on-dark/60">Loading lineups…</p>
                    )}
                    {matchCentre.error && (
                      <p role="alert" className="m-0 text-sm text-red-300">
                        Could not load player lineups. {matchCentre.error.message}
                      </p>
                    )}
                    {!matchCentre.isLoading && !matchCentre.error && matchCentre.data?.errors.lineups && (
                      <p role="alert" className="m-0 text-sm text-red-300">
                        Lineups unavailable: {matchCentre.data.errors.lineups}
                      </p>
                    )}
                    {!matchCentre.isLoading &&
                      !matchCentre.error &&
                      !matchCentre.data?.errors.lineups &&
                      (matchCentre.data?.lineups ? (
                        <div className="grid gap-4 lg:grid-cols-2">
                          <TeamLineup team={matchCentre.data.lineups.home} />
                          <TeamLineup team={matchCentre.data.lineups.away} />
                        </div>
                      ) : (
                        <p className="m-0 text-sm text-on-dark/65">
                          {matchCentre.data?.message ??
                            'Lineups and substitutes are not available for this fixture from the provider.'}
                        </p>
                      ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-6">
              <h2 className="m-0 text-lg">No featured match</h2>
              <p className="mb-0 mt-2 text-sm text-on-dark/60">
                Match details will appear here when fixtures or results are available.
              </p>
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="rounded-2xl bg-sidebar p-4 text-on-dark">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-base">Match statistics</h2>
                <p className="m-0 mt-1 text-xs text-on-dark/55">Home vs away · provider data</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('Statistics')}
                className="text-xs font-semibold text-live hover:underline"
              >
                Details
              </button>
            </div>
            <div className="mt-4">
              {matchCentre.isLoading ? (
                <p className="m-0 text-sm text-on-dark/60">Loading statistics…</p>
              ) : (
                <MatchStatistics
                  fixture={selectedFixture}
                  statistics={matchCentre.data?.statistics ?? null}
                  message={matchCentre.data?.message}
                  error={matchCentre.data?.errors.statistics}
                />
              )}
            </div>
          </section>

          <section className="rounded-2xl bg-night p-4 text-on-dark">
            <h2 className="m-0 text-base">Goal contributors</h2>
            <p className="m-0 mt-1 text-xs text-on-dark/55">Players named in reported goal events</p>
            <div className="mt-4">
              {matchCentre.isLoading ? (
                <p className="m-0 text-sm text-on-dark/60">Loading goal events…</p>
              ) : matchCentre.error ? (
                <p role="alert" className="m-0 text-sm text-red-300">
                  Could not load goal events. {matchCentre.error.message}
                </p>
              ) : goalContributors.length ? (
                <ul className="m-0 list-none divide-y divide-white/10 p-0">
                  {goalContributors.map((event, index) => (
                      <li key={`${event.minute}-${event.playerName}-${index}`} className="py-2 first:pt-0 last:pb-0">
                        <p className="m-0 text-sm font-semibold">{event.playerName ?? 'Goal recorded'}</p>
                        <div className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-dark/55">
                          <span>{eventMinute(event)}</span>
                          {event.assistName && <span>Assist: {event.assistName}</span>}
                          {event.teamName && (
                            <span className="inline-flex items-center gap-1">
                              <TeamBadge teamName={event.teamName} size="sm" />
                              {event.teamName}
                            </span>
                          )}
                        </div>
                      </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-sm text-on-dark/60">
                  No provider-reported goal contributors are available. Player ratings are not part of this feed.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-card p-4">
            <h2 className="m-0 text-base">Today at a glance</h2>
            <p className="m-0 mt-1 text-xs text-muted">Across competitions Kipenga tracks</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              {[
                ['Live', counts.live],
                ['Finished', counts.finished],
                ['Upcoming', counts.scheduled],
                ['Total', fixtures.length],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-page p-3">
                  <p className="m-0 font-display text-xl font-bold">{value}</p>
                  <p className="m-0 text-xs text-muted">{label}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </section>

      <section aria-label="Today's match statistics">
        <h2 className="mb-3 text-lg">Matchday statistics</h2>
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

      <section className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Today's match status" subtitle="Breakdown across tracked competitions">
          <StatusRing counts={counts} />
        </ChartCard>
        <ChartCard title="Today's fixtures" subtitle="Live scores, upcoming fixtures and today's results">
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
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Upcoming matches" subtitle="Tomorrow's available fixtures">
          <UpcomingList fixtures={today.data.upcoming} />
        </ChartCard>
        <ChartCard title="Recently finished" subtitle="Latest 5 completed results in Kipenga">
          <FinishedList fixtures={today.data.finished} />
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
