import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getJson, postJson } from '../lib/api'

type Incident = {
  id: number
  minute: number
  extra: number | null
  teamName: string | null
  detail: string
  fixture: {
    season: number
    kickoffAt: string
    homeTeam: string
    awayTeam: string
    homeGoals: number | null
    awayGoals: number | null
  }
  counts: { agree: number; disagree: number }
  myVote: 'agree' | 'disagree' | null
}

function getVoterKey() {
  const existing = localStorage.getItem('kipenga-voter-key')
  if (existing) return existing
  const created = globalThis.crypto?.randomUUID?.() ?? `kipenga-${Date.now()}-${Math.random().toString(36).slice(2)}`
  localStorage.setItem('kipenga-voter-key', created)
  return created
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function seasonLabel(season: number) {
  return `${season}/${String((season + 1) % 100).padStart(2, '0')}`
}

export default function FanJury() {
  const voterKey = getVoterKey()
  const [submittingId, setSubmittingId] = useState<number | null>(null)
  const [voteErrors, setVoteErrors] = useState<Record<number, string>>({})

  const incidents = useQuery({
    queryKey: ['fan-jury', 'incidents', voterKey],
    queryFn: () =>
      getJson<Incident[]>(`/api/fan-jury/incidents?voterKey=${encodeURIComponent(voterKey)}&limit=30`),
  })

  async function vote(incidentId: number, choice: 'agree' | 'disagree') {
    setSubmittingId(incidentId)
    setVoteErrors((current) => ({ ...current, [incidentId]: '' }))
    try {
      await postJson('/api/fan-jury/vote', { incidentId, choice, voterKey })
      await incidents.refetch()
    } catch (error) {
      setVoteErrors((current) => ({
        ...current,
        [incidentId]: error instanceof Error ? error.message : 'Could not save your vote',
      }))
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-0">Fan Jury</h1>
        <p className="text-sm text-muted">
          Judge the recorded VAR decision and compare your view with the Kipenga crowd.
          Each browser can vote once per decision.
        </p>
      </div>

      {incidents.isLoading && <p>Loading VAR decisions...</p>}
      {incidents.error && <p>Could not load Fan Jury decisions. Is the server running?</p>}
      {incidents.data?.length === 0 && (
        <p className="text-muted">No VAR decisions are available for the jury yet.</p>
      )}

      <ul className="m-0 grid list-none gap-4 p-0">
        {(incidents.data ?? []).map((incident) => {
          const total = incident.counts.agree + incident.counts.disagree
          const agreePercent = total ? Math.round((incident.counts.agree / total) * 100) : 0
          const disagreePercent = total ? 100 - agreePercent : 0
          const isSubmitting = submittingId === incident.id

          return (
            <li key={incident.id} className="rounded-2xl border border-line bg-card p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded bg-var px-2 py-1 text-xs font-bold text-sidebar">
                  {incident.detail}
                </span>
                <span className="text-sm font-semibold">
                  {incident.minute}{incident.extra ? `+${incident.extra}` : ''}&apos;
                </span>
              </div>

              <p className="m-0 mt-3 font-display text-lg font-bold">
                {incident.fixture.homeTeam} {incident.fixture.homeGoals ?? '-'} -{' '}
                {incident.fixture.awayGoals ?? '-'} {incident.fixture.awayTeam}
              </p>
              <p className="m-0 text-sm text-muted">
                {formatDate(incident.fixture.kickoffAt)} · {seasonLabel(incident.fixture.season)} Premier League
              </p>

              <h2 className="mt-5 text-base">Was the VAR decision correct?</h2>
              <div className="mt-3 flex flex-wrap gap-3">
                {(['agree', 'disagree'] as const).map((choice) => {
                  const selected = incident.myVote === choice
                  return (
                    <button
                      key={choice}
                      type="button"
                      disabled={Boolean(incident.myVote) || isSubmitting}
                      onClick={() => vote(incident.id, choice)}
                      aria-pressed={selected}
                      className={
                        selected
                          ? 'rounded-lg bg-chocolate px-4 py-2 text-sm font-bold text-page'
                          : 'rounded-lg border border-line bg-white px-4 py-2 text-sm font-bold text-ink disabled:cursor-not-allowed disabled:opacity-60'
                      }
                    >
                      {choice === 'agree' ? 'Correct decision' : 'Incorrect decision'}
                    </button>
                  )
                })}
              </div>

              {voteErrors[incident.id] && (
                <p className="mb-0 mt-3 text-sm text-red-700">{voteErrors[incident.id]}</p>
              )}

              {incident.myVote && (
                <div className="mt-5 border-t border-line pt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span>Correct</span>
                    <span className="font-bold">{agreePercent}% ({incident.counts.agree})</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-chocolate" style={{ width: `${agreePercent}%` }} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <span>Incorrect</span>
                    <span className="font-bold">{disagreePercent}% ({incident.counts.disagree})</span>
                  </div>
                  <p className="mb-0 mt-3 text-sm text-muted">
                    Your verdict: {incident.myVote === 'agree' ? 'correct' : 'incorrect'}
                  </p>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
