import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import TeamBadge from '../components/TeamBadge'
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

type IncidentCategory = 'goal' | 'penalty' | 'red-card' | 'mistaken-identity' | 'offside' | 'other'
type CategoryFilter = IncidentCategory | 'all'
type ReviewStage = 'selected' | 'evidence' | 'analysis' | 'comparison' | 'completed'

type ReviewRecord = {
  incidentId: number
  season: number
  kickoffAt: string
  homeTeam: string
  awayTeam: string
  homeGoals: number | null
  awayGoals: number | null
  minute: number
  extra: number | null
  category: IncidentCategory
  detail: string
  assessment: string
  completedAt: string
}

type Workflow = { incidentId: number; stage: ReviewStage; assessment: string }

const REVIEW_HISTORY_KEY = 'kipenga-var-review-history-v1'
const VAR_PROTOCOL_URL = 'https://www.theifab.com/laws/latest/video-assistant-referee-var-protocol/'

const categories: { id: IncidentCategory; label: string; law: string; guidance: string }[] = [
  {
    id: 'goal',
    label: 'Goal or no goal',
    law: 'Laws 10, 11 and 12',
    guidance: 'A review can examine whether a goal was scored, or a reviewable attacking offence occurred in the build-up.',
  },
  {
    id: 'penalty',
    label: 'Penalty or no penalty',
    law: 'Laws 12 and 14',
    guidance: 'A review can examine a penalty award or a missed penalty offence, including where the offence took place.',
  },
  {
    id: 'red-card',
    label: 'Direct red card',
    law: 'Law 12',
    guidance: 'VAR may review a potential direct-red-card offence. A clearly incorrect second caution is a separate protocol exception.',
  },
  {
    id: 'mistaken-identity',
    label: 'Mistaken identity',
    law: 'Law 5 and the VAR Protocol',
    guidance: 'A review may correct which player was cautioned or sent off; it does not automatically reopen the underlying offence.',
  },
  {
    id: 'offside',
    label: 'Offside',
    law: 'Law 11',
    guidance: 'Offside is assessed at the moment a teammate plays or touches the ball, including whether the player becomes involved in active play.',
  },
  {
    id: 'other',
    label: 'Other / unclassified',
    law: 'VAR Protocol',
    guidance: 'The provider event does not clearly map to one of the selected incident categories.',
  },
]

const workflowSteps: { id: ReviewStage; label: string }[] = [
  { id: 'selected', label: 'Incident selected' },
  { id: 'evidence', label: 'Evidence reviewed' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'comparison', label: 'Decision comparison' },
  { id: 'completed', label: 'Review completed' },
]

function isIncidentCategory(value: unknown): value is IncidentCategory {
  return categories.some((category) => category.id === value)
}

function isReviewRecord(value: unknown): value is ReviewRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.incidentId === 'number' &&
    typeof record.season === 'number' &&
    typeof record.kickoffAt === 'string' &&
    typeof record.homeTeam === 'string' &&
    typeof record.awayTeam === 'string' &&
    (typeof record.homeGoals === 'number' || record.homeGoals === null) &&
    (typeof record.awayGoals === 'number' || record.awayGoals === null) &&
    typeof record.minute === 'number' &&
    (typeof record.extra === 'number' || record.extra === null) &&
    isIncidentCategory(record.category) &&
    typeof record.detail === 'string' &&
    typeof record.assessment === 'string' &&
    typeof record.completedAt === 'string'
  )
}

function readReviewHistory(): { records: ReviewRecord[]; error: string | null } {
  if (typeof window === 'undefined') return { records: [], error: null }
  try {
    const stored = window.localStorage.getItem(REVIEW_HISTORY_KEY)
    if (stored === null) return { records: [], error: null }
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed) || !parsed.every(isReviewRecord)) {
      return { records: [], error: 'Saved review history has an invalid format and could not be loaded.' }
    }
    return { records: parsed, error: null }
  } catch (error) {
    return {
      records: [],
      error: `Could not load saved review history: ${error instanceof Error ? error.message : 'browser storage is unavailable'}`,
    }
  }
}

function seasonLabel(season: number) {
  return `${season}/${String((season + 1) % 100).padStart(2, '0')}`
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function minuteLabel(minute: number, extra: number | null) {
  return `${minute}${extra ? `+${extra}` : ''}'`
}

function categoryFor(detail: string): IncidentCategory {
  const value = detail.toLowerCase()
  if (value.includes('mistaken') || value.includes('identity')) return 'mistaken-identity'
  if (value.includes('offside')) return 'offside'
  if (value.includes('penalty')) return 'penalty'
  if (value.includes('red card') || value.includes('sent off') || value.includes('sending off')) {
    return 'red-card'
  }
  if (value.includes('goal')) return 'goal'
  return 'other'
}

function categoryLabel(category: CategoryFilter) {
  if (category === 'all') return 'All incidents'
  return categories.find((item) => item.id === category)?.label ?? 'Other / unclassified'
}

function insightFor(detail: string): string {
  const value = detail.toLowerCase()
  if (value.includes('offside')) {
    return 'Law 11 distinguishes an offside position from an offside offence: the player must become involved in active play. This feed gives no video frame, player positions or explanation of involvement, so this incident cannot be judged from the event label alone.'
  }
  if (value.includes('penalty')) {
    return 'For a penalty incident, the review would consider whether a punishable offence occurred inside the penalty area and whether the original call was a clear and obvious error. The feed does not identify the contact, location evidence or referee’s reasoning.'
  }
  if (value.includes('red card') || value.includes('sent off') || value.includes('sending off')) {
    return 'A direct-red review concerns the sending-off offence and whether the original decision involved a clear and obvious error or a serious missed incident. The feed does not include the challenge, player action or referee explanation.'
  }
  if (value.includes('mistaken') || value.includes('identity')) {
    return 'A mistaken-identity review is limited to identifying the player who should receive the card. The feed does not show the players or provide evidence to verify an identity correction.'
  }
  if (value.includes('goal')) {
    return 'A goal/no-goal review may examine the scoring decision and reviewable offences in the attacking possession phase. This event label does not say which incident was checked or provide footage to assess it.'
  }
  return 'The provider recorded a VAR event but did not include enough incident detail, evidence or referee reasoning for a case-specific assessment.'
}

export default function VarRoom() {
  const [searchParams] = useSearchParams()
  const requestedSeason = searchParams.get('season')
  const requestedIncidentId = Number(searchParams.get('incidentId'))
  const [season, setSeason] = useState<string | null>(() =>
    requestedSeason && /^\d{4}$/.test(requestedSeason) ? requestedSeason : null,
  )
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [selectedId, setSelectedId] = useState<number | null>(() =>
    Number.isSafeInteger(requestedIncidentId) && requestedIncidentId > 0 ? requestedIncidentId : null,
  )
  const [workflowState, setWorkflowState] = useState<Workflow | null>(null)
  const [initialHistory] = useState(readReviewHistory)
  const [history, setHistory] = useState(initialHistory.records)
  const [historyError, setHistoryError] = useState<string | null>(initialHistory.error)
  const [reviewError, setReviewError] = useState<string | null>(null)

  const summary = useQuery({
    queryKey: ['var', 'summary'],
    queryFn: () => getJson<Summary>('/api/var/summary'),
  })

  const currentSeason =
    new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1
  const selectedSeason = season ?? String(currentSeason)
  const params = new URLSearchParams({ limit: '200' })
  if (selectedSeason) params.set('season', selectedSeason)

  const incidents = useQuery({
    queryKey: ['var', 'incidents', selectedSeason],
    queryFn: () => getJson<Incident[]>(`/api/var/incidents?${params.toString()}`),
  })

  const incidentList = incidents.data ?? []
  const filteredIncidents = incidentList.filter(
    (incident) => category === 'all' || categoryFor(incident.detail) === category,
  )
  const selected =
    filteredIncidents.find((incident) => incident.id === selectedId) ?? filteredIncidents[0] ?? null
  const workflow: Workflow | null =
    selected && workflowState?.incidentId === selected.id
      ? workflowState
      : selected
        ? { incidentId: selected.id, stage: 'selected', assessment: '' }
        : null
  const selectedCategory = selected ? categoryFor(selected.detail) : null
  const law = selectedCategory ? categories.find((item) => item.id === selectedCategory) : null
  const currentStepIndex = workflow
    ? workflowSteps.findIndex((step) => step.id === workflow.stage)
    : -1
  const s = summary.data
  const currentSeasonAvailable = s?.seasons.some((item) => item.season === currentSeason)
  const latestSavedSeason = s?.seasons[0]?.season

  function selectIncident(incident: Incident) {
    setSelectedId(incident.id)
    setWorkflowState({ incidentId: incident.id, stage: 'selected', assessment: '' })
    setReviewError(null)
  }

  function changeCategory(value: CategoryFilter) {
    setCategory(value)
    setSelectedId(null)
    setWorkflowState(null)
    setReviewError(null)
  }

  function buildAnalysis() {
    if (!selected) return
    setWorkflowState({
      incidentId: selected.id,
      stage: 'analysis',
      assessment: insightFor(selected.detail),
    })
    setReviewError(null)
  }

  function completeReview() {
    if (!selected || !workflow || workflow.stage !== 'comparison') return
    const record: ReviewRecord = {
      incidentId: selected.id,
      season: selected.fixture.season,
      kickoffAt: selected.fixture.kickoffAt,
      homeTeam: selected.fixture.homeTeam,
      awayTeam: selected.fixture.awayTeam,
      homeGoals: selected.fixture.homeGoals,
      awayGoals: selected.fixture.awayGoals,
      minute: selected.minute,
      extra: selected.extra,
      category: categoryFor(selected.detail),
      detail: selected.detail,
      assessment: workflow.assessment,
      completedAt: new Date().toISOString(),
    }
    const nextHistory = [record, ...history].slice(0, 50)
    try {
      window.localStorage.setItem(REVIEW_HISTORY_KEY, JSON.stringify(nextHistory))
      setHistory(nextHistory)
      setWorkflowState({ ...workflow, stage: 'completed' })
      setHistoryError(null)
      setReviewError(null)
    } catch (error) {
      setReviewError(
        `Could not save this review to browser storage: ${error instanceof Error ? error.message : 'storage is unavailable'}`,
      )
    }
  }

  function reopenReview(record: ReviewRecord) {
    setSeason(String(record.season))
    setCategory('all')
    setSelectedId(record.incidentId)
    setWorkflowState({ incidentId: record.incidentId, stage: 'selected', assessment: '' })
    setReviewError(null)
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-night p-5 text-on-dark sm:flex-row sm:items-end sm:p-6">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-var">Kipenga · Video review centre</p>
          <h1 className="mb-1">VAR Room</h1>
          <p className="m-0 max-w-2xl text-sm text-on-dark/75">
            Explore recorded incidents and walk through an educational review. This is a simulation, not an official VAR service.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-accent/50 bg-accent/10 px-3 py-2 text-xs font-extrabold uppercase tracking-wide text-accent">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Simulation
        </span>
      </header>

      <section className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-card p-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="m-0 text-base">Incident library</h2>
          <p className="m-0 mt-1 text-xs text-muted">
            {summary.isLoading ? 'Loading the recorded incident archive…' : `${s?.incidents ?? 0} incidents in the archive`}
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide">
          Archive season
          <select
            value={selectedSeason}
            onChange={(event) => {
              setSeason(event.target.value)
              setSelectedId(null)
              setWorkflowState(null)
              setReviewError(null)
            }}
            className="min-w-48 normal-case"
          >
            <option value="">All seasons</option>
            {!s?.seasons.some((item) => item.season === currentSeason) && (
              <option value={currentSeason}>{seasonLabel(currentSeason)} (current season)</option>
            )}
            {(s?.seasons ?? []).map((item) => (
              <option key={item.season} value={item.season}>{seasonLabel(item.season)}</option>
            ))}
          </select>
        </label>
      </section>

      {summary.error && (
        <p role="alert" className="rounded-xl border border-line bg-card p-4 text-sm">
          Could not load the VAR archive. {summary.error instanceof Error ? summary.error.message : 'Is the server running?'}
        </p>
      )}
      {s && !currentSeasonAvailable && !season && (
        <p className="rounded-xl border border-accent bg-card p-4 text-sm">
          No {seasonLabel(currentSeason)} VAR data is available yet. The newest season in the archive is{' '}
          {latestSavedSeason === undefined ? 'not available' : seasonLabel(latestSavedSeason)}.
        </p>
      )}
      {incidents.error && (
        <p role="alert" className="rounded-xl border border-line bg-card p-4 text-sm">
          Could not load incidents. {incidents.error instanceof Error ? incidents.error.message : 'Please try again.'}
        </p>
      )}

      <section aria-labelledby="incident-categories">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="incident-categories" className="m-0 text-base">Incident categories</h2>
            <p className="m-0 mt-1 text-xs text-muted">Choose a reviewable incident type to filter the library.</p>
            <p className="m-0 mt-1 text-xs text-muted">Counts reflect incidents loaded for the selected season.</p>
          </div>
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => changeCategory('all')}
            className={`rounded-lg border px-3 py-2 text-sm font-bold ${
              category === 'all' ? 'border-sidebar bg-sidebar text-on-dark' : 'border-line bg-card text-ink'
            }`}
          >
            All incidents <span className="ml-1 opacity-70">{incidentList.length}</span>
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {categories.filter((item) => item.id !== 'other').map((item) => {
            const count = incidentList.filter((incident) => categoryFor(incident.detail) === item.id).length
            const active = category === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => changeCategory(item.id)}
                className={`flex min-h-20 items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                  active ? 'border-var bg-var/10 ring-1 ring-var' : 'border-line bg-card hover:border-var'
                }`}
              >
                <span className="text-sm font-bold">{item.label}</span>
                <span className="rounded-full bg-page px-2 py-1 text-xs font-extrabold">{count}</span>
              </button>
            )
          })}
        </div>
        <p className="m-0 mt-2 text-xs text-muted">
          Offside is listed separately here for learning; under the IFAB protocol it is reviewed as part of a goal/no-goal or penalty incident.
        </p>
      </section>

      {incidents.isLoading && <p className="text-sm text-muted">Loading incidents…</p>}

      {!incidents.isLoading && !incidents.error && (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(260px,0.82fr)_minmax(0,1.8fr)]">
          <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="m-0 text-base">Incident library</h2>
                <p className="m-0 mt-1 text-xs text-muted">
                  {category === 'all' ? 'All recorded event labels' : categoryLabel(category)}
                </p>
              </div>
              <span className="rounded-full bg-page px-2.5 py-1 text-xs font-bold">{filteredIncidents.length}</span>
            </div>
            {filteredIncidents.length === 0 ? (
              <p className="m-0 p-5 text-sm text-muted">
                {incidentList.length === 0
                  ? `No incidents are saved for ${selectedSeason ? seasonLabel(Number(selectedSeason)) : 'the selected archive'}.`
                  : 'No matching incidents are listed for this season.'}
              </p>
            ) : (
              <ul className="m-0 max-h-[620px] list-none space-y-1 overflow-y-auto p-2">
                {filteredIncidents.map((incident) => {
                  const active = selected?.id === incident.id
                  return (
                    <li key={incident.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectIncident(incident)}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-sidebar bg-sidebar text-on-dark'
                            : 'border-transparent hover:border-line hover:bg-page'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold">{minuteLabel(incident.minute, incident.extra)}</span>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            active ? 'bg-white/10 text-on-dark' : 'bg-page text-muted'
                          }`}>
                            {categoryLabel(categoryFor(incident.detail))}
                          </span>
                        </div>
                        <p className="m-0 mt-2 text-sm font-bold">{incident.detail}</p>
                        <span className={`mt-2 flex min-w-0 items-center gap-1 truncate text-xs ${
                          active ? 'text-on-dark/70' : 'text-muted'
                        }`}>
                          <TeamBadge teamName={incident.fixture.homeTeam} size="sm" />
                          <span className="truncate">{incident.fixture.homeTeam} v {incident.fixture.awayTeam}</span>
                          <TeamBadge teamName={incident.fixture.awayTeam} size="sm" />
                        </span>
                        <span className={`mt-2 block text-[11px] ${active ? 'text-on-dark/60' : 'text-muted'}`}>
                          {formatDate(incident.fixture.kickoffAt)} · {seasonLabel(incident.fixture.season)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {selected && workflow && law && (
            <section className="min-w-0 space-y-4" aria-labelledby="review-workspace">
              <div className="overflow-hidden rounded-2xl border border-line bg-card">
                <div className="bg-night p-4 text-on-dark sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-var">Incident review workspace</p>
                      <h2 id="review-workspace" className="mb-0 mt-1 text-xl">{selected.detail}</h2>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <TeamBadge teamName={selected.fixture.homeTeam} size="sm" />
                          {selected.fixture.homeTeam}
                        </span>
                        <span className="font-display text-lg font-bold">
                          {selected.fixture.homeGoals ?? '–'} : {selected.fixture.awayGoals ?? '–'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {selected.fixture.awayTeam}
                          <TeamBadge teamName={selected.fixture.awayTeam} size="sm" />
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-xs text-on-dark/65">
                        {formatDate(selected.fixture.kickoffAt)} · {seasonLabel(selected.fixture.season)} · {minuteLabel(selected.minute, selected.extra)}
                        {selected.teamName ? ` · ${selected.teamName}` : ''}
                      </p>
                    </div>
                    <span className="rounded-full border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs font-extrabold uppercase text-accent">
                      {workflow.stage === 'completed' ? 'Completed simulation' : 'In progress'}
                    </span>
                  </div>
                  <ol className="m-0 mt-5 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-5">
                    {workflowSteps.map((step, index) => {
                      const done = index < currentStepIndex
                      const active = index === currentStepIndex
                      return (
                        <li
                          key={step.id}
                          aria-current={active ? 'step' : undefined}
                          className={`rounded-lg border px-2 py-2 text-xs font-bold ${
                            active
                              ? 'border-live bg-live/10 text-live'
                              : done
                                ? 'border-white/20 bg-white/10 text-on-dark'
                                : 'border-white/10 text-on-dark/45'
                          }`}
                        >
                          <span className="mr-1">{done ? '✓' : `${index + 1}.`}</span>{step.label}
                        </li>
                      )
                    })}
                  </ol>
                </div>

                <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)] sm:p-5">
                  <div className="space-y-4">
                    <section>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="m-0 text-base">Video and image evidence</h3>
                        <span className="rounded-full bg-page px-2 py-1 text-[10px] font-bold uppercase text-muted">Evidence desk</span>
                      </div>
                      <div className="grid aspect-video place-items-center rounded-xl border border-white/10 bg-night p-5 text-center text-on-dark">
                        <div>
                          <p className="m-0 text-xs font-extrabold uppercase tracking-[0.16em] text-var">No media attached</p>
                          <p className="mx-auto mb-0 mt-2 max-w-md text-sm text-on-dark/75">
                            This archive entry contains a provider event label only. No licensed match clip, still image, referee audio, or tracking data is available for this incident.
                          </p>
                        </div>
                      </div>
                      <p className="m-0 mt-2 text-xs text-muted">
                        Incident description from the feed: <b className="text-ink">{selected.detail}</b>
                      </p>
                    </section>

                    <section className="rounded-xl border border-line bg-page p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="m-0 text-base">Relevant law of the game</h3>
                          <p className="m-0 mt-1 text-sm font-bold">{law.law} · {law.label}</p>
                        </div>
                        <a
                          href={VAR_PROTOCOL_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-bold text-sidebar underline"
                        >
                          IFAB VAR Protocol
                        </a>
                      </div>
                      <p className="m-0 mt-2 text-sm text-muted">{law.guidance}</p>
                      {selectedCategory === 'offside' && (
                        <p className="m-0 mt-2 text-xs text-muted">
                          Being in an offside position alone is not an offence; involvement in active play is also assessed.
                        </p>
                      )}
                    </section>

                    <section className="rounded-xl border border-line bg-card p-4">
                      <h3 className="m-0 text-base">Recorded outcome</h3>
                      <p className="m-0 mt-2 text-sm">
                        Provider event label: <b>{selected.detail}</b>
                      </p>
                      <p className="m-0 mt-2 text-xs text-muted">
                        The feed does not provide an official match report or referee explanation. This label is not independently verified as the final official outcome.
                      </p>
                    </section>

                    <div className="flex flex-wrap items-center gap-3">
                      {workflow.stage === 'selected' && (
                        <button
                          type="button"
                          onClick={() => setWorkflowState({ ...workflow, stage: 'evidence' })}
                          className="rounded-lg bg-chocolate px-4 py-2.5 text-sm font-bold text-page"
                        >
                          Evidence reviewed
                        </button>
                      )}
                      {workflow.stage === 'completed' && (
                        <button
                          type="button"
                          onClick={() => setWorkflowState({ incidentId: selected.id, stage: 'selected', assessment: '' })}
                          className="rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-bold"
                        >
                          Run this simulation again
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <section className="rounded-xl border border-line bg-card p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="m-0 text-base">AI-assisted analysis</h3>
                          <p className="m-0 mt-1 text-xs text-muted">Educational interpretation · not an official ruling</p>
                        </div>
                        <span className="rounded-full bg-accent/15 px-2 py-1 text-[10px] font-extrabold uppercase text-chocolate">
                          AI service not connected
                        </span>
                      </div>
                      <p className="m-0 mt-3 text-sm text-muted">
                        The current demo creates rule-guided guidance from the event label only. It does not call an AI model or analyse video.
                      </p>
                      {workflow.assessment && (
                        <div className="mt-3 rounded-lg bg-page p-3 text-sm">
                          <p className="m-0 font-bold">Kipenga educational analysis</p>
                          <p className="m-0 mt-2">{workflow.assessment}</p>
                        </div>
                      )}
                      {workflow.stage === 'evidence' && (
                        <button
                          type="button"
                          onClick={buildAnalysis}
                          className="mt-4 rounded-lg bg-chocolate px-4 py-2.5 text-sm font-bold text-page"
                        >
                          Generate educational analysis
                        </button>
                      )}
                      {workflow.stage === 'analysis' && (
                        <button
                          type="button"
                          onClick={() => setWorkflowState({ ...workflow, stage: 'comparison' })}
                          className="mt-4 rounded-lg bg-chocolate px-4 py-2.5 text-sm font-bold text-page"
                        >
                          Compare with feed label
                        </button>
                      )}
                    </section>

                    {(workflow.stage === 'comparison' || workflow.stage === 'completed') && (
                      <section className="rounded-xl border border-line bg-page p-4">
                        <h3 className="m-0 text-base">Decision comparison</h3>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <div className="rounded-lg border border-line bg-card p-3">
                            <p className="m-0 text-[10px] font-extrabold uppercase tracking-wide text-muted">Recorded feed label</p>
                            <p className="m-0 mt-2 text-sm font-bold">{selected.detail}</p>
                            <p className="m-0 mt-1 text-xs text-muted">Not independently verified</p>
                          </div>
                          <div className="rounded-lg border border-line bg-card p-3">
                            <p className="m-0 text-[10px] font-extrabold uppercase tracking-wide text-muted">Kipenga interpretation</p>
                            <p className="m-0 mt-2 text-sm">Rule-guided context only; missing footage prevents a case-specific verdict.</p>
                            <p className="m-0 mt-1 text-xs text-muted">Educational simulation</p>
                          </div>
                        </div>
                        {workflow.stage === 'comparison' && (
                          <button
                            type="button"
                            onClick={completeReview}
                            className="mt-4 rounded-lg bg-chocolate px-4 py-2.5 text-sm font-bold text-page"
                          >
                            Complete simulated review
                          </button>
                        )}
                        {workflow.stage === 'completed' && (
                          <p role="status" className="mb-0 mt-4 text-sm font-bold text-mark-green">
                            Review saved to this browser’s history.
                          </p>
                        )}
                      </section>
                    )}
                  </div>
                </div>
              </div>

              {reviewError && <p role="alert" className="rounded-xl border border-accent bg-card p-3 text-sm">{reviewError}</p>}
            </section>
          )}
        </div>
      )}

      {historyError && <p role="alert" className="rounded-xl border border-accent bg-card p-3 text-sm">{historyError}</p>}

      <ChartCard
        title="Review history"
        subtitle="Completed educational simulations saved in this browser (up to 50)."
      >
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">Completed reviews will appear here after you finish a simulated review.</p>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {history.map((record) => (
              <li key={`${record.incidentId}-${record.completedAt}`} className="rounded-xl border border-line bg-page p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-live/20 px-2.5 py-1 text-xs font-bold text-ink">Simulation completed</span>
                  <span className="text-xs text-muted">{formatDate(record.completedAt)}</span>
                </div>
                <p className="m-0 mt-3 text-sm font-bold">{record.detail} · {minuteLabel(record.minute, record.extra)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <TeamBadge teamName={record.homeTeam} size="sm" />
                  <span>{record.homeTeam}</span>
                  <span>{record.homeGoals ?? '–'} : {record.awayGoals ?? '–'}</span>
                  <span>{record.awayTeam}</span>
                  <TeamBadge teamName={record.awayTeam} size="sm" />
                </div>
                <p className="m-0 mt-1 text-xs text-muted">
                  {formatDate(record.kickoffAt)} · {seasonLabel(record.season)} · {categoryLabel(record.category)}
                </p>
                <button
                  type="button"
                  onClick={() => reopenReview(record)}
                  className="mt-3 rounded-lg border border-line bg-card px-3 py-2 text-xs font-bold"
                >
                  Reopen incident
                </button>
              </li>
            ))}
          </ul>
        )}
      </ChartCard>

      {s && (
        <p className="m-0 text-xs text-muted">
          Archive coverage: {s.checked} of {s.fixtures} queued matches checked · {s.incidents} recorded VAR events.
          Event labels are provider data; review explanations are educational and cannot replace match footage or an official ruling.
        </p>
      )}
    </div>
  )
}
