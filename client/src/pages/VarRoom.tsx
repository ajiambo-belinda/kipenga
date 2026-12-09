import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import { getJson } from '../lib/api'

type Summary = {
  fixtures: number
  checked: number
  incidents: number
  types: { detail: string; count: number }[]
  seasons: { season: number; checked: number }[]
}

type Incident = {
  id: number
  minute: number
  extra: number | null
  teamName: string | null
  detail: string
  fixture: {
    externalId: number
    season: number
    kickoffAt: string
    homeTeam: string
    awayTeam: string
    homeGoals: number | null
    awayGoals: number | null
  }
}

function seasonLabel(s: number) {
  return `${s}/${String((s + 1) % 100).padStart(2, '0')}`
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// A plain-language reading of the provider's wording. Unknown wording shows no explanation.
function explain(detail: string): string | null {
  const d = detail.toLowerCase()
  if (d.includes('goal') && (d.includes('cancel') || d.includes('disallow')))
    return 'A goal was cancelled after a VAR review.'
  if (d.includes('goal') && d.includes('confirm')) return 'A goal was confirmed after a VAR review.'
  if (d.includes('penalty') && d.includes('confirm')) return 'A penalty was confirmed after a VAR review.'
  if (d.includes('penalty') && (d.includes('cancel') || d.includes('disallow')))
    return 'A penalty was cancelled after a VAR review.'
  if (d.includes('card')) return 'A card decision was changed or reviewed by VAR.'
  return null
}

export default function VarRoom() {
  const [season, setSeason] = useState('')
  const [detail, setDetail] = useState('')

  const summary = useQuery({
    queryKey: ['var', 'summary'],
    queryFn: () => getJson<Summary>('/api/var/summary'),
  })

  const params = new URLSearchParams({ limit: '50' })
  if (season) params.set('season', season)
  if (detail) params.set('detail', detail)

  const incidents = useQuery({
    queryKey: ['var', 'incidents', season, detail],
    queryFn: () => getJson<Incident[]>(`/api/var/incidents?${params.toString()}`),
  })

  const s = summary.data

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-0">VAR Room</h1>
        <p className="text-sm text-muted">
          Historical VAR decisions from past Premier League seasons, shown in the data provider&apos;s
          wording.
        </p>
      </div>

      <ChartCard title="What this data covers" subtitle="Collected a little each day while we use the free data plan">
        {summary.isLoading && <p className="text-sm">Loading...</p>}
        {summary.error && <p className="text-sm">Could not load VAR data. Is the server running?</p>}
        {s && (
          <>
            <p className="m-0">
              <b>{s.checked}</b> of <b>{s.fixtures}</b> queued matches checked so far, with{' '}
              <b>{s.incidents}</b> VAR events saved.
            </p>
            <ul className="mb-0 mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
              <li>This is history, not a live feed. Live VAR needs a paid data plan.</li>
              <li>
                The provider gives the minute, the team and a short label. We show a reason or a Law
                only when the data states one.
              </li>
              <li>The data shows what happened, and makes no judgement about any official.</li>
            </ul>
          </>
        )}
      </ChartCard>

      {s && s.incidents > 0 && (
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1">
            Season
            <select value={season} onChange={(e) => setSeason(e.target.value)} className="min-w-44">
              <option value="">All seasons</option>
              {s.seasons.map((x) => (
                <option key={x.season} value={x.season}>
                  {seasonLabel(x.season)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Type of VAR event
            <select value={detail} onChange={(e) => setDetail(e.target.value)} className="min-w-60">
              <option value="">All types</option>
              {s.types.map((t) => (
                <option key={t.detail} value={t.detail}>
                  {t.detail} ({t.count})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {incidents.isLoading && <p>Loading VAR events...</p>}
      {incidents.error && <p>Something went wrong. Is the server running?</p>}
      {incidents.data && incidents.data.length === 0 && (
        <p className="text-muted">No VAR events saved yet for this selection.</p>
      )}

      <ul className="m-0 grid list-none gap-3 p-0">
        {(incidents.data ?? []).map((i) => {
          const note = explain(i.detail)
          const f = i.fixture
          return (
            <li key={i.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded bg-var px-2 py-1 text-xs font-bold text-sidebar">
                  {i.detail}
                </span>
                <span className="text-sm font-semibold">
                  {i.minute}
                  {i.extra ? `+${i.extra}` : ''}&apos;
                </span>
                {i.teamName && <span className="text-sm text-muted">Team: {i.teamName}</span>}
              </div>
              <p className="m-0 mt-2 font-display text-lg font-bold">
                {f.homeTeam} {f.homeGoals ?? '-'} - {f.awayGoals ?? '-'} {f.awayTeam}
              </p>
              <p className="m-0 text-sm text-muted">
                {formatDate(f.kickoffAt)} · {seasonLabel(f.season)} Premier League
              </p>
              {note && <p className="m-0 mt-2 text-sm">{note}</p>}
            </li>
          )
        })}
      </ul>
      {incidents.data && incidents.data.length === 50 && (
        <p className="text-sm text-muted">Showing the 50 most recent events for this selection.</p>
      )}
    </div>
  )
}