import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getJson } from '../lib/api'
import { useQuery } from '@tanstack/react-query'
import TeamBadge from '../components/TeamBadge'
import { localDate, hoursAheadOfUtc } from '../lib/dates'

type Fixture = {
  id: number
  season: string
  kickoffAt: string
  status: 'SCHEDULED' | 'LIVE' | 'FINISHED' | 'POSTPONED' | 'CANCELLED'
  statusShort: string | null
  minute: number | null
  homeGoals: number | null
  awayGoals: number | null
  competition: { id: number; name: string; country: string; tier: number } | null
  homeTeam: { id: number; name: string }
  awayTeam: { id: number; name: string }
}

type Competition = {
  id: number
  name: string
  country: string
  tier: number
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
type MatchCentreData = {
  events: MatchEvent[] | null
  statistics: { home: MatchStatistic[]; away: MatchStatistic[] } | null
  errors: { events?: string; statistics?: string }
  updatedAt: string | null
  message: string | null
}

type Standing = {
  teamId: number
  team: string
  played: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  goalDifference: number
  points: number
  form: ('W' | 'D' | 'L')[]
}

type MatchFilter = 'all' | 'live' | 'results' | 'upcoming'

async function fetchFixtures(date: string, competitionId: string): Promise<Fixture[]> {
  const params = new URLSearchParams({ date, offset: String(hoursAheadOfUtc) })
  if (competitionId !== 'all') params.set('competitionId', competitionId)
  return getJson<Fixture[]>(`/api/fixtures?${params}`)
}

function currentSeasonLabel() {
  const now = new Date()
  const start = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`
}

function eventMinute(event: MatchEvent) {
  if (event.minute === null) return '—'
  return `${event.minute}${event.extra ? `+${event.extra}` : ''}′`
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function groupByCompetition(fixtures: Fixture[]) {
  const groups = new Map<string, { title: string; tier: number; items: Fixture[] }>()
  for (const f of fixtures) {
    const key = f.competition ? String(f.competition.id) : 'other'
    const title = f.competition
      ? `${f.competition.country.replace('-', ' ')} · ${f.competition.name}`
      : 'Other'
    if (!groups.has(key)) {
      groups.set(key, { title, tier: f.competition?.tier ?? 9, items: [] })
    }
    groups.get(key)!.items.push(f)
  }
  return [...groups.values()].sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title))
}

function StatusBadge({ f, dark = false }: { f: Fixture; dark?: boolean }) {
  if (f.status === 'LIVE') {
    const label = f.statusShort === 'HT' ? 'HT' : f.minute ? `${f.minute}'` : 'LIVE'
    return <span className="rounded bg-live px-2 py-0.5 text-xs font-bold text-sidebar">{label}</span>
  }
  if (f.status === 'FINISHED') {
    return <span className={`text-xs font-semibold ${dark ? 'text-on-dark/55' : 'text-muted'}`}>FT</span>
  }
  if (f.status === 'POSTPONED') {
    return <span className="rounded bg-accent px-2 py-0.5 text-xs font-bold text-sidebar">PST</span>
  }
  if (f.status === 'CANCELLED') {
    return <span className={`text-xs font-semibold ${dark ? 'text-on-dark/45' : 'text-muted'}`}>CANC</span>
  }
  return (
    <span className={`text-xs font-semibold ${dark ? 'text-on-dark/70' : 'text-ink'}`}>
      {formatTime(f.kickoffAt)}
    </span>
  )
}

type PlayerContribution = { name: string; team: string; goals: number; assists: number }

function getPlayerContributions(events: MatchEvent[] | null | undefined) {
  const players = new Map<string, PlayerContribution>()
  for (const event of events ?? []) {
    const detail = `${event.type} ${event.detail}`
    if (!/goal/i.test(detail) || /cancel|disallow|overturn/i.test(detail)) continue

    for (const [name, contribution] of [
      [event.playerName, 'goals'],
      [event.assistName, 'assists'],
    ] as const) {
      if (!name) continue
      const key = `${name}|${event.teamName ?? ''}`
      const player = players.get(key) ?? {
        name,
        team: event.teamName ?? '',
        goals: 0,
        assists: 0,
      }
      player[contribution] += 1
      players.set(key, player)
    }
  }
  return [...players.values()].sort(
    (a, b) => b.goals + b.assists - (a.goals + a.assists) || b.goals - a.goals || a.name.localeCompare(b.name),
  )
}

export default function Matches() {
  const [searchParams] = useSearchParams()
  const requestedDate = searchParams.get('date')
  const requestedMatchId = Number(searchParams.get('matchId'))
  const [date, setDate] = useState(() =>
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : localDate(0),
  )
  const [competitionId, setCompetitionId] = useState('all')
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(() =>
    Number.isSafeInteger(requestedMatchId) && requestedMatchId > 0 ? requestedMatchId : null,
  )
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all')

  const {
    data: competitions = [],
    isLoading: competitionsLoading,
    error: competitionsError,
  } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => getJson<Competition[]>('/api/competitions'),
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['fixtures', date, competitionId],
    queryFn: () => fetchFixtures(date, competitionId),
    refetchInterval: 60_000,
  })

  const allFixtures = data ?? []
  const visibleFixtures = allFixtures.filter((fixture) => {
    if (matchFilter === 'live') return fixture.status === 'LIVE'
    if (matchFilter === 'results') return fixture.status === 'FINISHED'
    if (matchFilter === 'upcoming') return fixture.status === 'SCHEDULED'
    return true
  })
  const groups = groupByCompetition(visibleFixtures)
  const selectedFixture =
    visibleFixtures.find((fixture) => fixture.id === selectedMatchId) ??
    visibleFixtures.find((fixture) => fixture.status === 'LIVE') ??
    visibleFixtures[0] ??
    null

  const matchCentre = useQuery({
    queryKey: ['match-centre', selectedFixture?.id],
    queryFn: () => {
      if (!selectedFixture) throw new Error('Choose a match to open its Match Centre')
      return getJson<MatchCentreData>(`/api/matches/${selectedFixture.id}/live-centre`)
    },
    enabled: selectedFixture !== null,
    refetchInterval: selectedFixture?.status === 'LIVE' ? 5 * 60_000 : false,
  })
  const tableCompetitionId =
    competitionId !== 'all' ? competitionId : String(selectedFixture?.competition?.id ?? '')
  const tableSeason = selectedFixture?.season ?? currentSeasonLabel()
  const table = useQuery({
    queryKey: ['competition-table', tableCompetitionId, tableSeason],
    queryFn: () => getJson<Standing[]>(`/api/competitions/${tableCompetitionId}/table?season=${encodeURIComponent(tableSeason)}`),
    enabled: tableCompetitionId !== '',
  })

  const selectedCompetition =
    competitions.find((competition) => String(competition.id) === tableCompetitionId) ??
    selectedFixture?.competition
  const liveCount = allFixtures.filter((fixture) => fixture.status === 'LIVE').length
  const resultCount = allFixtures.filter((fixture) => fixture.status === 'FINISHED').length
  const upcomingCount = allFixtures.filter((fixture) => fixture.status === 'SCHEDULED').length
  const playerContributions = getPlayerContributions(matchCentre.data?.events)
  const playerPanels = [
    { title: 'Top scorers', value: (player: PlayerContribution) => player.goals, label: 'goals' },
    { title: 'Assists', value: (player: PlayerContribution) => player.assists, label: 'assists' },
    {
      title: 'Goals + assists',
      value: (player: PlayerContribution) => player.goals + player.assists,
      label: 'contributions',
    },
  ]

  return (
    <div className="space-y-4">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-night p-5 text-on-dark sm:flex-row sm:items-center">
        <div>
          <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-live">
            Kipenga · Match Centre
          </p>
          <h1 className="mb-1 mt-2 text-on-dark">
            {selectedFixture?.competition?.name ?? 'Football matches'}
          </h1>
          <p className="m-0 text-sm text-on-dark/70">
            {selectedFixture
              ? `${selectedFixture.competition?.country ?? 'Competition'} · ${selectedFixture.season}`
              : 'Scores, fixtures, provider events and statistics'}
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold">
          <span className={`h-2.5 w-2.5 rounded-full ${liveCount > 0 ? 'animate-pulse bg-live' : 'bg-white/40'}`} />
          {liveCount > 0 ? `${liveCount} live now` : 'Matchday centre'}
        </div>
      </header>

      <nav aria-label="Match Centre sections" className="flex gap-5 overflow-x-auto rounded-t-xl bg-sidebar px-4 text-sm font-semibold">
        {[
          ['Matches', '#match-list'],
          ['Overview', '#selected-match'],
          ['Table', '#league-table'],
          ['Stats', '#match-statistics'],
          ['Commentary', '#match-commentary'],
          ['Players', '#player-insights'],
        ].map(([label, target]) => (
          <a key={target} href={target} className="shrink-0 border-b-2 border-transparent py-3 text-on-dark/55 hover:border-live hover:text-on-dark">
            {label}
          </a>
        ))}
      </nav>

      <div className="flex flex-wrap items-end gap-3 rounded-b-2xl bg-sidebar p-4 text-on-dark">
        {[
          { label: 'Yesterday', date: localDate(-1) },
          { label: 'Today', date: localDate(0) },
          { label: 'Tomorrow', date: localDate(1) },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            aria-pressed={date === tab.date}
            onClick={() => {
              setDate(tab.date)
              setCompetitionId('all')
              setMatchFilter('all')
              setSelectedMatchId(null)
            }}
            className={
              date === tab.date
                ? 'rounded-lg bg-live px-4 py-2 text-sm font-bold text-sidebar'
                : 'rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-on-dark hover:bg-white/10'
            }
          >
            {tab.label}
          </button>
        ))}

        <label className="flex flex-col gap-1 text-sm font-semibold text-on-dark/70">
          Choose date
          <input
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value)
              setSelectedMatchId(null)
            }}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 font-normal text-on-dark [color-scheme:dark]"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-semibold text-on-dark/70">
          Competition
          <select
            value={competitionId}
            onChange={(event) => {
              setCompetitionId(event.target.value)
              setSelectedMatchId(null)
            }}
            disabled={competitionsLoading || Boolean(competitionsError)}
            className="min-w-52 rounded-lg border border-white/10 bg-white/5 px-3 py-2 font-normal text-on-dark"
          >
            <option value="all">All competitions</option>
            {competitions.map((competition) => (
              <option key={competition.id} value={competition.id}>
                {`${competition.country.replace('-', ' ')} · ${competition.name}`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div aria-label="Filter matches by status" className="flex gap-2 overflow-x-auto rounded-xl bg-night p-2">
        {([
          { key: 'all', label: 'All', count: allFixtures.length },
          { key: 'live', label: 'Live', count: liveCount },
          { key: 'results', label: 'Results', count: resultCount },
          { key: 'upcoming', label: 'Upcoming', count: upcomingCount },
        ] as const).map((filter) => (
          <button
            key={filter.key}
            type="button"
            aria-pressed={matchFilter === filter.key}
            onClick={() => {
              setMatchFilter(filter.key)
              setSelectedMatchId(null)
            }}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              matchFilter === filter.key
                ? 'bg-live text-sidebar'
                : 'text-on-dark/65 hover:bg-white/10 hover:text-on-dark'
            }`}
          >
            {filter.label} <span className="ml-1 opacity-70">{filter.count}</span>
          </button>
        ))}
      </div>

      {competitionsError && (
        <p role="alert" className="mt-4 text-sm text-red-700">Could not load competitions. Please try again later.</p>
      )}
      {isLoading && <p className="mt-6 text-sm text-muted">Loading matches…</p>}
      {error && (
        <p role="alert" className="mt-6 text-sm text-red-700">
          Could not load matches. {error instanceof Error ? error.message : 'Please try again.'}
        </p>
      )}
      {!isLoading && !error && groups.length === 0 && (
        <p className="mt-6 text-muted">
          {competitionId === 'all'
            ? 'No matches found for this date in the competitions we track.'
            : 'No matches found for this competition on this date.'}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(240px,0.85fr)_minmax(340px,1.3fr)_minmax(280px,1fr)]">
        <section id="match-list" className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-night text-on-dark">
          <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h2 className="m-0 text-base">Matchday fixtures</h2>
            <span className="rounded-full bg-white/10 px-2 py-1 text-xs font-bold">{visibleFixtures.length}</span>
          </header>
          <div className="max-h-[42rem] overflow-y-auto">
            {groups.map((group) => (
              <section key={group.title}>
                <h3 className="m-0 border-b border-white/10 bg-white/5 px-4 py-2 text-xs font-bold uppercase tracking-wide text-on-dark/55">
                  {group.title}
                </h3>
                <ul className="m-0 list-none p-0">
                  {group.items.map((fixture) => (
                    <li key={fixture.id} className="border-b border-white/10 last:border-b-0">
                      <button
                        type="button"
                        aria-pressed={selectedFixture?.id === fixture.id}
                        onClick={() => setSelectedMatchId(fixture.id)}
                        className={`grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3 text-left ${
                          selectedFixture?.id === fixture.id
                            ? 'bg-white/10 text-on-dark'
                            : 'text-on-dark/80 hover:bg-white/5'
                        }`}
                      >
                        <StatusBadge f={fixture} dark />
                        <span className="flex min-w-0 items-center justify-end gap-1">
                          <TeamBadge teamId={fixture.homeTeam.id} teamName={fixture.homeTeam.name} size="sm" />
                          <span className="truncate text-sm font-semibold">{fixture.homeTeam.name}</span>
                        </span>
                        <span className="font-display text-sm font-bold tabular-nums">
                          {fixture.status === 'LIVE' || fixture.status === 'FINISHED'
                            ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}`
                            : 'v'}
                        </span>
                        <span className="flex min-w-0 items-center gap-1">
                          <TeamBadge teamId={fixture.awayTeam.id} teamName={fixture.awayTeam.name} size="sm" />
                          <span className="truncate text-sm font-semibold">{fixture.awayTeam.name}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {isLoading && <p className="m-0 p-4 text-sm text-on-dark/60">Loading fixtures…</p>}
            {groups.length === 0 && !isLoading && !error && (
              <p className="m-0 p-4 text-sm text-on-dark/60">
                No fixtures match these date, competition and status filters.
              </p>
            )}
          </div>
        </section>

        <div className="space-y-4">
          {selectedFixture ? (
            <>
              <section id="selected-match" className="rounded-2xl bg-night p-5 text-on-dark">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-live">
                      {selectedFixture.competition?.name ?? 'Selected fixture'}
                    </p>
                    <p className="m-0 mt-1 text-xs text-on-dark/65">
                      {selectedFixture.competition?.country ?? 'Competition'} · {selectedFixture.season}
                    </p>
                  </div>
                  <StatusBadge f={selectedFixture} dark />
                </div>
                <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div className="min-w-0 text-center">
                    <span className="flex justify-center">
                      <TeamBadge teamId={selectedFixture.homeTeam.id} teamName={selectedFixture.homeTeam.name} size="lg" />
                    </span>
                    <p className="mb-0 mt-2 truncate text-sm font-semibold">{selectedFixture.homeTeam.name}</p>
                  </div>
                  <span className="font-display text-3xl font-bold tabular-nums">
                    {selectedFixture.status === 'LIVE' || selectedFixture.status === 'FINISHED'
                      ? `${selectedFixture.homeGoals ?? 0}–${selectedFixture.awayGoals ?? 0}`
                      : 'v'}
                  </span>
                  <div className="min-w-0 text-center">
                    <span className="flex justify-center">
                      <TeamBadge teamId={selectedFixture.awayTeam.id} teamName={selectedFixture.awayTeam.name} size="lg" />
                    </span>
                    <p className="mb-0 mt-2 truncate text-sm font-semibold">{selectedFixture.awayTeam.name}</p>
                  </div>
                </div>
                <p className="m-0 mt-4 text-center text-xs text-on-dark/55">
                  {new Date(selectedFixture.kickoffAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })} · {formatTime(selectedFixture.kickoffAt)}
                </p>
                {matchCentre.data?.updatedAt && (
                  <p className="m-0 mt-4 text-xs text-on-dark/60">
                    Events and stats checked{' '}
                    {new Date(matchCentre.data.updatedAt).toLocaleTimeString('en-GB', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    . Live details are cached for five minutes.
                  </p>
                )}
              </section>

              <div id="match-statistics">
                <section className="rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
                  <header className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="m-0 text-base">Match statistics</h2>
                      <p className="m-0 mt-1 text-xs text-on-dark/55">Home vs away · provider data</p>
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wide text-live">Stats</span>
                  </header>
                  {matchCentre.isLoading && <p className="m-0 text-sm text-on-dark/60">Loading statistics…</p>}
                  {matchCentre.error && (
                    <p role="alert" className="m-0 text-sm text-red-300">
                      Could not load match details. {matchCentre.error.message}
                    </p>
                  )}
                  {matchCentre.data?.message && (
                    <p className="m-0 text-sm text-on-dark/60">{matchCentre.data.message}</p>
                  )}
                  {matchCentre.data?.errors.statistics && (
                    <p role="alert" className="m-0 text-sm text-red-300">
                      Statistics unavailable: {matchCentre.data.errors.statistics}
                    </p>
                  )}
                  {matchCentre.data?.statistics ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 text-[10px] font-bold uppercase tracking-wide text-on-dark/45">
                        <span className="flex min-w-0 items-center gap-1">
                          <TeamBadge teamId={selectedFixture.homeTeam.id} teamName={selectedFixture.homeTeam.name} size="sm" />
                          <span className="truncate">{selectedFixture.homeTeam.name}</span>
                        </span>
                        <span>Match stat</span>
                        <span className="flex min-w-0 items-center justify-end gap-1">
                          <span className="truncate text-right">{selectedFixture.awayTeam.name}</span>
                          <TeamBadge teamId={selectedFixture.awayTeam.id} teamName={selectedFixture.awayTeam.name} size="sm" />
                        </span>
                      </div>
                      {matchCentre.data.statistics.home.slice(0, 8).map((stat, index) => {
                        const awayStat = matchCentre.data?.statistics?.away.find(
                          (item) => item.name === stat.name,
                        )
                        const homeValue = Number(String(stat.value ?? '').replace(/[% ,]/g, ''))
                        const awayValue = Number(String(awayStat?.value ?? '').replace(/[% ,]/g, ''))
                        const total = (Number.isFinite(homeValue) ? homeValue : 0) +
                          (Number.isFinite(awayValue) ? awayValue : 0)
                        const homeWidth = total > 0
                          ? ((Number.isFinite(homeValue) ? homeValue : 0) / total) * 100
                          : 50
                        return (
                          <div key={`${stat.name}-${index}`}>
                            <div className="mb-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                              <span className="font-bold">{stat.value ?? '—'}</span>
                              <span className="text-center text-on-dark/65">{stat.name}</span>
                              <span className="text-right font-bold">{awayStat?.value ?? '—'}</span>
                            </div>
                            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
                              <span className="bg-live" style={{ width: `${homeWidth}%` }} />
                              <span className="flex-1 bg-accent" />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    !matchCentre.isLoading &&
                    !matchCentre.error &&
                    !matchCentre.data?.errors.statistics &&
                    !matchCentre.data?.message && (
                      <p className="m-0 text-sm text-on-dark/60">
                        No statistics are available for this fixture from the provider.
                      </p>
                    )
                  )}
                </section>
              </div>
            </>
          ) : (
            <div id="selected-match" className="rounded-2xl border border-white/10 bg-night p-5 text-sm text-on-dark/60">
              {isLoading
                ? 'Loading the selected fixture…'
                : error
                  ? 'Match details are unavailable because the fixture list could not be loaded.'
                  : 'Select a fixture to see its score, commentary and statistics.'}
            </div>
          )}
        </div>

        <section id="league-table" className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-night text-on-dark">
          <header className="border-b border-white/10 px-4 py-3">
            <h2 className="m-0 text-base">{selectedCompetition?.name ?? 'League table'}</h2>
            <p className="m-0 mt-1 text-xs text-on-dark/55">
              {tableSeason} · calculated from saved finished matches
            </p>
          </header>
          {table.isLoading && <p className="m-0 p-4 text-sm text-on-dark/60">Loading table…</p>}
          {!selectedFixture && isLoading && (
            <p className="m-0 p-4 text-sm text-on-dark/60">League table will load with the selected match.</p>
          )}
          {!selectedFixture && !isLoading && !error && (
            <p className="m-0 p-4 text-sm text-on-dark/60">Select a match to see its competition table.</p>
          )}
          {table.error && (
            <p role="alert" className="m-0 p-4 text-sm text-red-300">
              Could not load the competition table.
            </p>
          )}
          {table.data && table.data.length === 0 && (
            <p className="m-0 p-4 text-sm text-on-dark/60">No finished results are saved for this season yet.</p>
          )}
          {table.data && table.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="m-0 w-full border-0 !bg-transparent text-xs text-on-dark [&_td]:border-white/10 [&_td]:text-on-dark [&_th]:border-white/10 [&_th]:text-on-dark/45">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Club</th>
                    <th>P</th>
                    <th>GD</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {table.data.slice(0, 10).map((row, index) => (
                    <tr key={row.teamId}>
                      <td className="font-bold">{index + 1}</td>
                      <td className="min-w-28">
                        <span className="flex items-center gap-1 font-semibold">
                          <TeamBadge teamId={row.teamId} teamName={row.team} size="sm" />
                          <span>{row.team}</span>
                        </span>
                        <span className="mt-1 flex gap-1">
                          {row.form.map((result, formIndex) => (
                            <span
                              key={`${row.teamId}-${formIndex}`}
                              className={`grid h-4 w-4 place-items-center rounded text-[9px] font-bold ${
                                result === 'W'
                                  ? 'bg-live text-sidebar'
                                  : result === 'D'
                                    ? 'bg-line text-ink'
                                    : 'bg-accent text-sidebar'
                              }`}
                            >
                              {result}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>{row.played}</td>
                      <td>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                      <td className="font-bold">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {table.data.length > 10 && (
                <p className="m-0 border-t border-white/10 px-4 py-3 text-xs text-on-dark/55">
                  Showing the top 10 of {table.data.length} teams.
                </p>
              )}
            </div>
          )}
        </section>

        <section id="match-commentary" className="xl:col-span-3 rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
          <header className="mb-3">
            <h2 className="m-0 text-base">Commentary & key events</h2>
            <p className="m-0 mt-1 text-xs text-on-dark/55">
              Goals, cards, substitutions and VAR events reported by the provider
            </p>
          </header>
            {matchCentre.isLoading && <p className="m-0 text-sm text-on-dark/60">Loading match events…</p>}
            {!selectedFixture && isLoading && (
              <p className="m-0 text-sm text-on-dark/60">Loading a fixture before requesting its events…</p>
            )}
            {!selectedFixture && !isLoading && !error && (
              <p className="m-0 text-sm text-on-dark/60">Select a fixture to see its event timeline.</p>
            )}
            {matchCentre.error && (
              <p role="alert" className="m-0 text-sm text-red-300">
                Could not load match events. {matchCentre.error.message}
              </p>
            )}
            {matchCentre.data?.message && (
              <p className="m-0 text-sm text-on-dark/60">{matchCentre.data.message}</p>
            )}
            {matchCentre.data?.errors.events && (
              <p role="alert" className="m-0 text-sm text-red-300">
                Match events unavailable: {matchCentre.data.errors.events}
              </p>
            )}
            {matchCentre.data?.events && matchCentre.data.events.length > 0 && (
              <ol className="m-0 grid list-none gap-x-6 p-0 md:grid-cols-2">
                {matchCentre.data.events.map((event, index) => (
                  <li key={`${event.minute}-${event.type}-${index}`} className="flex gap-3 border-b border-white/10 py-3">
                    <span className="w-12 shrink-0 pt-0.5 text-sm font-bold text-live">{eventMinute(event)}</span>
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold">
                        {event.detail}
                        {event.type !== 'Event' && (
                          <span className="ml-2 text-xs font-medium text-on-dark/50">{event.type}</span>
                        )}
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
                      {event.comments && <p className="m-0 mt-1 text-sm text-on-dark/70">{event.comments}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {matchCentre.data?.events?.length === 0 && (
              <p className="m-0 text-sm text-on-dark/60">
                No key events were returned for this fixture. Commentary is limited to provider event data.
              </p>
            )}
            {matchCentre.data?.events === null && !matchCentre.data.message && (
              <p className="m-0 text-sm text-on-dark/60">Event commentary is not available for this fixture.</p>
            )}
        </section>

        <section id="player-insights" className="xl:col-span-3 rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
          <header className="mb-4">
            <h2 className="m-0 text-base">Player contributions</h2>
            <p className="m-0 mt-1 text-xs text-on-dark/55">Selected match · provider-reported goal events</p>
          </header>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {playerPanels.map((panel) => {
              const ranked = playerContributions
                .filter((player) => panel.value(player) > 0)
                .sort((a, b) => panel.value(b) - panel.value(a) || a.name.localeCompare(b.name))
                .slice(0, 3)
              return (
                <section key={panel.title} className="rounded-xl bg-white/5 p-3">
                  <h3 className="m-0 text-sm font-bold">{panel.title}</h3>
                  {isLoading || matchCentre.isLoading ? (
                    <p className="m-0 mt-3 text-xs text-on-dark/55">Loading player events…</p>
                  ) : error ? (
                    <p className="m-0 mt-3 text-xs text-on-dark/55">Player events are unavailable until matches load.</p>
                  ) : !selectedFixture ? (
                    <p className="m-0 mt-3 text-xs text-on-dark/55">Select a match to see player events.</p>
                  ) : matchCentre.error ? (
                    <p role="alert" className="m-0 mt-3 text-xs text-red-300">
                      Could not load player events. {matchCentre.error.message}
                    </p>
                  ) : matchCentre.data?.errors.events ? (
                    <p role="alert" className="m-0 mt-3 text-xs text-red-300">
                      Goal events unavailable: {matchCentre.data.errors.events}
                    </p>
                  ) : ranked.length ? (
                    <ol className="m-0 mt-3 list-none space-y-3 p-0">
                      {ranked.map((player, index) => (
                        <li key={`${player.name}-${player.team}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">
                              <span className="mr-2 text-xs text-live">{index + 1}</span>
                              {player.name}
                            </span>
                            <span className="shrink-0 rounded bg-live px-2 py-0.5 text-xs font-bold text-sidebar">
                              {panel.value(player)}
                            </span>
                          </div>
                          {player.team && (
                            <p className="m-0 mt-1 flex items-center gap-1 pl-5 text-xs text-on-dark/55">
                              <TeamBadge teamName={player.team} size="sm" />
                              {player.team}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="m-0 mt-3 text-xs text-on-dark/55">
                      No {panel.label} reported for this match.
                    </p>
                  )}
                </section>
              )
            })}
            <section className="rounded-xl bg-white/5 p-3">
              <h3 className="m-0 text-sm font-bold">Team of the week</h3>
              <p className="m-0 mt-3 text-xs text-on-dark/55">
                Season-wide player ratings and team-of-the-week selections are not available from the current data feed.
              </p>
            </section>
          </div>
        </section>
      </div>
    </div>
  )
}