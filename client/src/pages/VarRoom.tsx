import { useEffect, useState } from 'react'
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

function insightFor(detail: string): string {
  const d = detail.toLowerCase()
  if (d.includes('offside')) {
    return 'Offside is penalised when a player in an offside position becomes involved in active play. VAR checks player positions when a teammate plays the ball. The provider does not include the frame, players involved or the exact reason for this call.'
  }
  if (d.includes('penalty') && d.includes('confirm')) {
    return 'The penalty award stood after review. VAR checks whether a punishable offence occurred inside the penalty area. The provider does not state which contact or action was reviewed.'
  }
  if (d.includes('penalty') && (d.includes('cancel') || d.includes('disallow') || d.includes('overturn'))) {
    return 'The penalty award was overturned after review. The feed does not say whether the reason was no offence, contact outside the area or another error.'
  }
  if (d.includes('goal') && (d.includes('cancel') || d.includes('disallow') || d.includes('overturn'))) {
    return 'The goal was ruled out after review. Checks can include offside, an attacking offence or the ball going out of play in the attacking move. The provider does not identify which issue led to this decision.'
  }
  if (d.includes('goal') && d.includes('confirm')) {
    return 'The goal stood after review. The provider records the outcome but does not say which part of the scoring move was checked.'
  }
  if (d.includes('card')) return 'A card decision was changed or reviewed by VAR. The provider does not include the specific incident or reasoning.'
  return 'The provider recorded the incident type and minute, but did not include the referee’s specific explanation.'
}

function decisionStatus(detail: string) {
  const d = detail.toLowerCase()
  if (d.includes('confirm')) return { label: 'Confirmed', tone: 'bg-live text-sidebar' }
  if (d.includes('cancel') || d.includes('disallow') || d.includes('overturn'))
    return { label: 'Overturned', tone: 'bg-accent text-sidebar' }
  if (d.includes('card') || d.includes('offside') || d.includes('review') || d.includes('check'))
    return { label: 'Reviewed', tone: 'bg-purple text-white' }
  return { label: 'Decision recorded', tone: 'bg-line text-ink' }
}

function minuteLabel(minute: number, extra: number | null) {
  return `${minute}${extra ? `+${extra}` : ''}'`
}

export default function VarRoom() {
  const [season, setSeason] = useState<string | null>(null)
  const [detail, setDetail] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [replayPlaying, setReplayPlaying] = useState(false)

  const summary = useQuery({
    queryKey: ['var', 'summary'],
    queryFn: () => getJson<Summary>('/api/var/summary'),
  })

  const currentSeason =
    new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1
  const currentSeasonAvailable = summary.data?.seasons.some((item) => item.season === currentSeason)
  const latestSavedSeason = summary.data?.seasons[0]?.season
  const selectedSeason = season === null ? String(currentSeason) : season
  const params = new URLSearchParams({ limit: '50' })
  if (selectedSeason) params.set('season', selectedSeason)
  if (detail) params.set('detail', detail)

  const incidents = useQuery({
    queryKey: ['var', 'incidents', selectedSeason, detail],
    queryFn: () => getJson<Incident[]>(`/api/var/incidents?${params.toString()}`),
  })

  const s = summary.data
  const incidentList = incidents.data ?? []
  const selected =
    incidentList.find((incident) => incident.id === selectedId) ?? incidentList[0] ?? null

  useEffect(() => {
    if (incidentList.length === 0) {
      setSelectedId(null)
      return
    }
    if (!incidentList.some((incident) => incident.id === selectedId)) {
      setSelectedId(incidentList[0].id)
    }
  }, [incidentList, selectedId])

  useEffect(() => {
    setReplayPlaying(false)
  }, [selectedId])

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-var">Decision centre</p>
          <h1 className="mb-1">VAR Room</h1>
          <p className="m-0 text-sm text-muted">
            Current-season VAR incidents by default, with older seasons available in the archive.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-card px-3 py-2 text-sm font-semibold">
          <span className="h-2.5 w-2.5 rounded-full bg-var" />
          {summary.isLoading ? 'Loading incidents' : `${s?.incidents ?? 0} incidents in archive`}
        </div>
      </header>

      {s && s.incidents > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-card p-3">
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide">
            Season
            <select value={selectedSeason} onChange={(e) => setSeason(e.target.value)} className="min-w-44 normal-case">
              <option value="">All seasons</option>
              {!s.seasons.some((x) => x.season === currentSeason) && (
                <option value={currentSeason}>{seasonLabel(currentSeason)} (current season)</option>
              )}
              {s.seasons.map((x) => (
                <option key={x.season} value={x.season}>{seasonLabel(x.season)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide">
            Incident
            <select value={detail} onChange={(e) => setDetail(e.target.value)} className="min-w-60 normal-case">
              <option value="">All incident types</option>
              {s.types.map((t) => (
                <option key={t.detail} value={t.detail}>{t.detail} ({t.count})</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {summary.error && (
        <p className="rounded-xl border border-line bg-card p-4 text-sm">Could not load VAR data. Is the server running?</p>
      )}
      {summary.data && !currentSeasonAvailable && (
        <p className="rounded-xl border border-accent bg-card p-4 text-sm">
          No {seasonLabel(currentSeason)} VAR data is available yet. The newest season in the archive is{' '}
          {latestSavedSeason === undefined ? 'not available' : seasonLabel(latestSavedSeason)}.
        </p>
      )}
      {incidents.isLoading && <p>Loading VAR incidents...</p>}
      {incidents.error && <p>Something went wrong. Is the server running?</p>}
      {!incidents.isLoading && !incidents.error && incidentList.length === 0 && (
        <p className="rounded-2xl border border-line bg-card p-6 text-muted">
          No VAR incidents saved for {selectedSeason ? seasonLabel(Number(selectedSeason)) : 'all seasons'} and this incident type.
        </p>
      )}

      {selected && (
        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1.65fr)_280px]">
          <section className="overflow-hidden rounded-2xl border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="m-0 text-sm">Incident feed</h2>
              <span className="rounded-full bg-page px-2 py-1 text-xs font-bold">{incidentList.length}</span>
            </div>
            <ul className="m-0 max-h-[520px] list-none overflow-y-auto p-2">
              {incidentList.map((incident) => {
                const active = selected.id === incident.id
                const status = decisionStatus(incident.detail)
                return (
                  <li key={incident.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(incident.id)}
                      className={`mb-1 w-full rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-sidebar bg-sidebar text-on-dark'
                          : 'border-transparent hover:border-line hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{minuteLabel(incident.minute, incident.extra)}</span>
                        <span className={`h-2 w-2 shrink-0 rounded-full ${active ? 'bg-live' : 'bg-var'}`} />
                      </div>
                      <p className="m-0 mt-1 truncate text-sm font-semibold">{incident.detail}</p>
                      <p className={`m-0 mt-1 truncate text-xs ${active ? 'text-on-dark/65' : 'text-muted'}`}>
                        {incident.fixture.homeTeam} v {incident.fixture.awayTeam}
                      </p>
                      <span className={`mt-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${status.tone}`}>
                        {status.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="overflow-hidden rounded-2xl bg-night text-white">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-live">Replay monitor</p>
                <p className="m-0 mt-1 text-sm font-semibold">
                  {selected.fixture.homeTeam} v {selected.fixture.awayTeam}
                </p>
              </div>
              <span className="rounded-full border border-white/15 px-2 py-1 text-xs font-bold">
                {minuteLabel(selected.minute, selected.extra)}
              </span>
            </div>

            <div className="relative mx-4 mt-4 aspect-[16/9] overflow-hidden rounded-xl border border-white/10 bg-[#155c43]">
              <div className="absolute inset-0 opacity-30"
                style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent 0, transparent 12.5%, rgba(255,255,255,.12) 12.5%, rgba(255,255,255,.12) 25%)' }} />
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/70" />
              <div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70" />
              <div className="absolute left-0 top-1/3 h-1/3 w-[10%] border-y border-r border-white/70" />
              <div className="absolute right-0 top-1/3 h-1/3 w-[10%] border-y border-l border-white/70" />
              <div className={`absolute left-[58%] top-[46%] h-3 w-3 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,.8)] ${replayPlaying ? 'animate-pulse' : ''}`} />
              {selected.teamName && (
                <span className="absolute bottom-3 left-3 rounded bg-night/80 px-2 py-1 text-xs font-bold">
                  {selected.teamName}
                </span>
              )}
              <button
                type="button"
                onClick={() => setReplayPlaying((playing) => !playing)}
                className="absolute bottom-3 right-3 grid h-10 w-10 place-items-center rounded-full bg-white text-lg font-bold text-night"
                aria-label={replayPlaying ? 'Pause replay monitor' : 'Play replay monitor'}
              >
                {replayPlaying ? 'Ⅱ' : '▶'}
              </button>
            </div>

            <div className="px-4 pb-4 pt-3">
              <div className="flex items-center gap-3">
                <span className="text-xs text-white/60">−10s</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                  <div className={`h-full rounded-full bg-live ${replayPlaying ? 'w-full transition-[width] duration-[8s]' : 'w-2/3'}`} />
                </div>
                <span className="text-xs text-white/60">LIVE</span>
              </div>
              <p className="m-0 mt-3 text-xs text-white/55">
                Tactical incident view · Broadcast footage is not included by the data provider
              </p>
            </div>
          </section>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-line bg-card p-4">
              <p className="m-0 text-xs font-bold uppercase tracking-[0.12em] text-muted">Decision status</p>
              {(() => {
                const status = decisionStatus(selected.detail)
                return (
                  <div className={`mt-3 inline-flex rounded-full px-3 py-1.5 text-sm font-bold ${status.tone}`}>
                    {status.label}
                  </div>
                )
              })()}
              <p className="m-0 mt-4 text-xl font-bold">{selected.detail}</p>
              <p className="m-0 mt-1 text-sm text-muted">
                {formatDate(selected.fixture.kickoffAt)} · {seasonLabel(selected.fixture.season)}
              </p>
            </section>

            <section className="rounded-2xl border border-line bg-card p-4">
              <p className="m-0 text-xs font-bold uppercase tracking-[0.12em] text-muted">Match position</p>
              <p className="m-0 mt-3 font-display text-lg font-bold">
                {selected.fixture.homeTeam} {selected.fixture.homeGoals ?? '-'}
                <span className="mx-2 text-muted">–</span>
                {selected.fixture.awayGoals ?? '-'} {selected.fixture.awayTeam}
              </p>
              {selected.teamName && (
                <p className="m-0 mt-3 text-sm"><b>Team involved:</b> {selected.teamName}</p>
              )}
            </section>

            <section className="rounded-2xl border border-line bg-card p-4">
              <p className="m-0 text-xs font-bold uppercase tracking-[0.12em] text-muted">VAR insight</p>
              <p className="m-0 mt-3 text-sm">{insightFor(selected.detail)}</p>
              <p className="m-0 mt-3 text-xs text-muted">
                General law context, not an official explanation of this specific decision.
              </p>
            </section>
          </aside>
        </div>
      )}

      <ChartCard title="VAR Insights" subtitle="Why these decisions can be controversial">
        <div className="grid gap-3 md:grid-cols-3">
          <section className="rounded-xl border border-line bg-page p-4">
            <h3 className="m-0 text-base">Penalties</h3>
            <p className="m-0 mt-2 text-sm text-muted">
              Reviewers check whether a punishable handball or foul occurred inside the penalty area.
              A close call can turn on the location of contact, the nature of the challenge or whether
              the contact was enough to be an offence.
            </p>
          </section>
          <section className="rounded-xl border border-line bg-page p-4">
            <h3 className="m-0 text-base">Offside</h3>
            <p className="m-0 mt-2 text-sm text-muted">
              Being in an offside position alone is not an offence; the player must become involved
              in active play. VAR checks positions at the moment a teammate plays the ball, which can
              make close, frame-dependent calls controversial.
            </p>
          </section>
          <section className="rounded-xl border border-line bg-page p-4">
            <h3 className="m-0 text-base">Disallowed goals</h3>
            <p className="m-0 mt-2 text-sm text-muted">
              A goal may be ruled out for offside, an attacking foul or handball, or the ball going
              out during the attacking move. A “goal cancelled” label gives the outcome, not which
              reason applied.
            </p>
          </section>
        </div>
        <p className="m-0 mt-3 text-xs text-muted">
          These are general explanations of the laws and review process. The saved feed does not
          provide detailed referee audio or the evidence used for each historical decision.
        </p>
      </ChartCard>

      {s && (
        <ChartCard title="About this VAR feed" subtitle="How to interpret the current archive">
          <p className="m-0 text-sm">
            <b>{s.checked}</b> of <b>{s.fixtures}</b> queued matches have been checked, with{' '}
            <b>{s.incidents}</b> incidents saved.
          </p>
          <p className="m-0 mt-2 text-xs text-muted">
            This is a recorded archive, not a live officiating feed. The replay monitor recreates the
            incident position visually; it does not replace broadcast footage.
          </p>
        </ChartCard>
      )}
    </div>
  )
}