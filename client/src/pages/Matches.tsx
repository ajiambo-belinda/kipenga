import { useState } from 'react'
import { getJson } from '../lib/api'
import { useQuery } from '@tanstack/react-query'
import { localDate, hoursAheadOfUtc } from '../lib/dates'
import ChartCard from '../components/ChartCard'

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

function StatusBadge({ f }: { f: Fixture }) {
  if (f.status === 'LIVE') {
    const label = f.statusShort === 'HT' ? 'HT' : f.minute ? `${f.minute}'` : 'LIVE'
    return <span className="rounded bg-live px-2 py-0.5 text-xs font-bold text-sidebar">{label}</span>
  }
  if (f.status === 'FINISHED') {
    return <span className="text-xs font-semibold text-muted">FT</span>
  }
  if (f.status === 'POSTPONED') {
    return <span className="rounded bg-accent px-2 py-0.5 text-xs font-bold text-sidebar">PST</span>
  }
  if (f.status === 'CANCELLED') {
    return <span className="text-xs font-semibold text-muted">CANC</span>
  }
  return <span className="text-sm font-semibold text-ink">{formatTime(f.kickoffAt)}</span>
}

export default function Matches() {
  const [date, setDate] = useState(() => localDate(0))
  const [competitionId, setCompetitionId] = useState('all')
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null)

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

  const groups = groupByCompetition(data ?? [])
  const selectedFixture =
    data?.find((fixture) => fixture.id === selectedMatchId) ??
    data?.find((fixture) => fixture.status === 'LIVE') ??
    data?.[0] ??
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
  const liveCount = (data ?? []).filter((fixture) => fixture.status === 'LIVE').length

  return (
    <div className="space-y-4">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-sidebar p-5 text-on-dark sm:flex-row sm:items-center">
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

      <nav aria-label="Match Centre sections" className="flex gap-5 overflow-x-auto border-b border-line px-2 text-sm font-semibold">
        {[
          ['Matches', '#match-list'],
          ['Overview', '#selected-match'],
          ['Table', '#league-table'],
          ['Stats', '#match-statistics'],
          ['Commentary', '#match-commentary'],
          ['Players', '#player-insights'],
        ].map(([label, target]) => (
          <a key={target} href={target} className="shrink-0 border-b-2 border-transparent py-3 text-muted hover:border-sidebar hover:text-ink">
            {label}
          </a>
        ))}
      </nav>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-card p-3">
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
            }}
            className={
              date === tab.date
                ? 'rounded-lg bg-chocolate px-4 py-2 text-sm font-bold text-page'
                : 'rounded-lg border border-line bg-card px-4 py-2 text-sm font-semibold text-ink hover:bg-white'
            }
          >
            {tab.label}
          </button>
        ))}

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Choose date
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="rounded-lg border border-line bg-card px-3 py-2 font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Competition
          <select
            value={competitionId}
            onChange={(event) => setCompetitionId(event.target.value)}
            disabled={competitionsLoading || Boolean(competitionsError)}
            className="min-w-52 rounded-lg border border-line bg-card px-3 py-2 font-normal"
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

      {competitionsError && (
        <p className="mt-4 text-sm text-red-700">Could not load competitions. Please try again later.</p>
      )}
      {isLoading && <p className="mt-6">Loading matches...</p>}
      {error && <p className="mt-6">Something went wrong. Is the server running?</p>}
      {!isLoading && !error && groups.length === 0 && (
        <p className="mt-6 text-muted">
          {competitionId === 'all'
            ? 'No matches found for this date in the competitions we track.'
            : 'No matches found for this competition on this date.'}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(240px,0.85fr)_minmax(340px,1.3fr)_minmax(280px,1fr)]">
        <section id="match-list" className="overflow-hidden rounded-2xl border border-line bg-card">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="m-0 text-base">Matchday fixtures</h2>
            <span className="rounded-full bg-page px-2 py-1 text-xs font-bold">{data?.length ?? 0}</span>
          </header>
          <div className="max-h-[42rem] overflow-y-auto">
            {groups.map((group) => (
              <section key={group.title}>
                <h3 className="m-0 border-b border-line bg-page/70 px-4 py-2 text-xs font-bold uppercase tracking-wide">
                  {group.title}
                </h3>
                <ul className="m-0 list-none p-0">
                  {group.items.map((fixture) => (
                    <li key={fixture.id} className="border-b border-line last:border-b-0">
                      <button
                        type="button"
                        aria-pressed={selectedFixture?.id === fixture.id}
                        onClick={() => setSelectedMatchId(fixture.id)}
                        className={`grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3 text-left ${
                          selectedFixture?.id === fixture.id ? 'bg-sidebar text-on-dark' : 'hover:bg-page'
                        }`}
                      >
                        <StatusBadge f={fixture} />
                        <span className="truncate text-right text-sm font-semibold">{fixture.homeTeam.name}</span>
                        <span className="font-display text-sm font-bold tabular-nums">
                          {fixture.status === 'LIVE' || fixture.status === 'FINISHED'
                            ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}`
                            : 'v'}
                        </span>
                        <span className="truncate text-sm font-semibold">{fixture.awayTeam.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {groups.length === 0 && !isLoading && (
              <p className="m-0 p-4 text-sm text-muted">No fixtures for this date and competition.</p>
            )}
          </div>
        </section>

        <div className="space-y-4">
          {selectedFixture ? (
            <>
              <section id="selected-match" className="rounded-2xl bg-sidebar p-5 text-on-dark">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-live">
                      {selectedFixture.competition?.name ?? 'Selected fixture'}
                    </p>
                    <p className="m-0 mt-1 text-xs text-on-dark/65">
                      {selectedFixture.competition?.country ?? 'Competition'} · {selectedFixture.season}
                    </p>
                  </div>
                  <StatusBadge f={selectedFixture} />
                </div>
                <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                  <span className="truncate text-right font-semibold">{selectedFixture.homeTeam.name}</span>
                  <span className="font-display text-3xl font-bold tabular-nums">
                    {selectedFixture.status === 'LIVE' || selectedFixture.status === 'FINISHED'
                      ? `${selectedFixture.homeGoals ?? 0}–${selectedFixture.awayGoals ?? 0}`
                      : 'v'}
                  </span>
                  <span className="truncate font-semibold">{selectedFixture.awayTeam.name}</span>
                </div>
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
                <ChartCard title="Match statistics" subtitle="Home and away provider stats">
                  {matchCentre.isLoading && <p className="m-0 text-sm text-muted">Loading statistics…</p>}
                  {matchCentre.error && (
                    <p role="alert" className="m-0 text-sm text-red-700">
                      Could not load match details. {matchCentre.error.message}
                    </p>
                  )}
                  {matchCentre.data?.message && (
                    <p className="m-0 text-sm text-muted">{matchCentre.data.message}</p>
                  )}
                  {matchCentre.data?.errors.statistics && (
                    <p role="alert" className="m-0 text-sm text-red-700">
                      Statistics unavailable: {matchCentre.data.errors.statistics}
                    </p>
                  )}
                  {matchCentre.data?.statistics ? (
                    <div className="space-y-1">
                      <div className="grid grid-cols-[1fr_minmax(5rem,1.3fr)_1fr] gap-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-muted">
                        <span className="truncate text-right">{selectedFixture.homeTeam.name}</span>
                        <span className="text-center">Stat</span>
                        <span className="truncate">{selectedFixture.awayTeam.name}</span>
                      </div>
                      {matchCentre.data.statistics.home.map((stat, index) => {
                        const awayStat = matchCentre.data?.statistics?.away.find(
                          (item) => item.name === stat.name,
                        )
                        return (
                          <div
                            key={`${stat.name}-${index}`}
                            className="grid grid-cols-[1fr_minmax(5rem,1.3fr)_1fr] items-center gap-2 border-b border-line py-1.5 last:border-b-0"
                          >
                            <span className="text-right text-xs font-bold">{stat.value ?? '—'}</span>
                            <span className="text-center text-[11px] text-muted">{stat.name}</span>
                            <span className="text-xs font-bold">{awayStat?.value ?? '—'}</span>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    !matchCentre.isLoading &&
                    !matchCentre.error &&
                    !matchCentre.data?.errors.statistics &&
                    !matchCentre.data?.message && (
                      <p className="m-0 text-sm text-muted">
                        No statistics are available for this fixture from the provider.
                      </p>
                    )
                  )}
                </ChartCard>
              </div>
            </>
          ) : (
            <div id="selected-match" className="rounded-2xl border border-line bg-card p-5 text-sm text-muted">
              Select a fixture to see its score, commentary and statistics.
            </div>
          )}
        </div>

        <section id="league-table" className="overflow-hidden rounded-2xl border border-line bg-card">
          <header className="border-b border-line px-4 py-3">
            <h2 className="m-0 text-base">{selectedCompetition?.name ?? 'League table'}</h2>
            <p className="m-0 mt-1 text-xs text-muted">
              {tableSeason} · calculated from saved finished matches
            </p>
          </header>
          {table.isLoading && <p className="m-0 p-4 text-sm text-muted">Loading table…</p>}
          {table.error && (
            <p role="alert" className="m-0 p-4 text-sm text-red-700">
              Could not load the competition table.
            </p>
          )}
          {table.data && table.data.length === 0 && (
            <p className="m-0 p-4 text-sm text-muted">No finished results are saved for this season yet.</p>
          )}
          {table.data && table.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="m-0 w-full border-0 text-xs">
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
                  {table.data.map((row, index) => (
                    <tr key={row.teamId}>
                      <td className="font-bold">{index + 1}</td>
                      <td className="min-w-28">
                        <span className="font-semibold">{row.team}</span>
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
            </div>
          )}
        </section>

        <div id="match-commentary" className="xl:col-span-2">
          <ChartCard
            title="Commentary & key events"
            subtitle="Goals, cards, substitutions and VAR events reported by the provider"
          >
            {matchCentre.isLoading && <p className="m-0 text-sm text-muted">Loading match events…</p>}
            {matchCentre.error && (
              <p role="alert" className="m-0 text-sm text-red-700">
                Could not load match events. {matchCentre.error.message}
              </p>
            )}
            {matchCentre.data?.message && (
              <p className="m-0 text-sm text-muted">{matchCentre.data.message}</p>
            )}
            {matchCentre.data?.errors.events && (
              <p role="alert" className="m-0 text-sm text-red-700">
                Match events unavailable: {matchCentre.data.errors.events}
              </p>
            )}
            {matchCentre.data?.events && matchCentre.data.events.length > 0 && (
              <ol className="m-0 grid list-none gap-x-6 p-0 sm:grid-cols-2">
                {matchCentre.data.events.map((event, index) => (
                  <li key={`${event.minute}-${event.type}-${index}`} className="flex gap-3 border-b border-line py-3">
                    <span className="w-12 shrink-0 pt-0.5 text-sm font-bold">{eventMinute(event)}</span>
                    <div>
                      <p className="m-0 text-sm font-bold">
                        {event.detail}
                        {event.type !== 'Event' && (
                          <span className="ml-2 text-xs font-medium text-muted">{event.type}</span>
                        )}
                      </p>
                      {(event.playerName || event.assistName || event.teamName) && (
                        <p className="m-0 mt-1 text-xs text-muted">
                          {[event.playerName, event.assistName && `Assist: ${event.assistName}`, event.teamName]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {event.comments && <p className="m-0 mt-1 text-sm">{event.comments}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {matchCentre.data?.events?.length === 0 && (
              <p className="m-0 text-sm text-muted">
                No key events were returned for this fixture. Commentary is limited to provider event data.
              </p>
            )}
            {matchCentre.data?.events === null && !matchCentre.data.message && (
              <p className="m-0 text-sm text-muted">Event commentary is not available for this fixture.</p>
            )}
          </ChartCard>
        </div>

        <div id="player-insights" className="xl:col-span-1">
          <ChartCard title="Player insights" subtitle="Scorers · assists · team of the week">
            <p className="m-0 text-sm text-muted">
              Season-wide player rankings and line-ups are not available in the saved data yet. Player
              names appear in this match’s event timeline when the provider supplies them.
            </p>
          </ChartCard>
        </div>
      </div>
    </div>
  )
}