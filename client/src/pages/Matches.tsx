import { useState } from 'react'
import { getJson } from '../lib/api'
import { useQuery } from '@tanstack/react-query'
import { localDate, hoursAheadOfUtc } from '../lib/dates'

type Fixture = {
  id: number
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

async function fetchFixtures(date: string, competitionId: string): Promise<Fixture[]> {
  const params = new URLSearchParams({ date, offset: String(hoursAheadOfUtc) })
  if (competitionId !== 'all') params.set('competitionId', competitionId)
  return getJson<Fixture[]>(`/api/fixtures?${params}`)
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

  return (
    <div>
      <h1>Matches</h1>
      <p className="text-muted">Kick-off times are shown in your local time.</p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        {[
          { label: 'Yesterday', date: localDate(-1) },
          { label: 'Today', date: localDate(0) },
          { label: 'Tomorrow', date: localDate(1) },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            aria-pressed={date === tab.date}
            onClick={() => setDate(tab.date)}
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

      <div className="mt-6 space-y-6">
        {groups.map((g) => (
          <section key={g.title} className="overflow-hidden rounded-2xl border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-white/60 px-4 py-2 text-sm font-bold">
              {g.title}
            </h2>
            <ul>
              {g.items.map((f) => (
                <li
                  key={f.id}
                  className="grid grid-cols-[4rem_1fr_4.5rem_1fr] items-center gap-2 border-b border-line px-4 py-3 last:border-b-0"
                >
                  <StatusBadge f={f} />
                  <span className="text-right font-semibold">{f.homeTeam.name}</span>
                  <span className="text-center font-display text-lg font-bold">
                    {f.status === 'LIVE' || f.status === 'FINISHED'
                      ? `${f.homeGoals ?? 0} - ${f.awayGoals ?? 0}`
                      : 'v'}
                  </span>
                  <span className="font-semibold">{f.awayTeam.name}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}