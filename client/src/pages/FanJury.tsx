import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import TeamBadge from '../components/TeamBadge'
import { getJson, postJson } from '../lib/api'

type VoteChoice = 'agree' | 'disagree'

type Incident = {
  id: number
  minute: number
  extra: number | null
  teamName: string | null
  detail: string
  openedAt: string
  closesAt: string
  status: 'open' | 'closed'
  totalVotes: number | null
  fixture: {
    season: number
    kickoffAt: string
    homeTeam: string
    awayTeam: string
    homeGoals: number | null
    awayGoals: number | null
  }
  counts: { agree: number; disagree: number } | null
  myVote: VoteChoice | null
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

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function seasonLabel(season: number) {
  return `${season}/${String((season + 1) % 100).padStart(2, '0')}`
}

function minuteLabel(incident: Incident) {
  return `${incident.minute}${incident.extra ? `+${incident.extra}` : ''}'`
}

function communityResults(incident: Incident) {
  const counts = incident.counts ?? { agree: 0, disagree: 0 }
  const total = incident.totalVotes ?? counts.agree + counts.disagree
  const agreePercent = total ? Math.round((counts.agree / total) * 100) : 0
  return {
    agree: counts.agree,
    disagree: counts.disagree,
    total,
    agreePercent,
    disagreePercent: 100 - agreePercent,
  }
}

function ResultSummary({ incident }: { incident: Incident }) {
  const results = communityResults(incident)
  return (
    <div className="mt-4 rounded-xl border border-line bg-page p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-base">Final community results</h3>
        <span className="rounded-full bg-sidebar px-3 py-1 text-xs font-bold text-on-dark">
          Total votes: {results.total}
        </span>
      </div>
      {results.total === 0 ? (
        <p className="m-0 mt-3 text-sm text-muted">No votes were cast before this case closed.</p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-card p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Correct decision</p>
              <p className="m-0 mt-1 font-display text-3xl font-bold text-mark-green">{results.agreePercent}%</p>
              <p className="m-0 text-xs text-muted">{results.agree} votes</p>
            </div>
            <div className="rounded-lg border border-line bg-card p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Incorrect decision</p>
              <p className="m-0 mt-1 font-display text-3xl font-bold text-mark-orange">{results.disagreePercent}%</p>
              <p className="m-0 text-xs text-muted">{results.disagree} votes</p>
            </div>
          </div>
          <div
            className="mt-3 flex h-3 overflow-hidden rounded-full bg-line"
            role="img"
            aria-label={`${results.agreePercent}% correct decision, ${results.disagreePercent}% incorrect decision`}
          >
            <div className="bg-mark-green transition-[width]" style={{ width: `${results.agreePercent}%` }} />
            <div className="bg-mark-orange transition-[width]" style={{ width: `${results.disagreePercent}%` }} />
          </div>
        </>
      )}
      <p className="m-0 mt-3 text-xs text-muted">
        These are actual recorded votes for this case. No illustrative or estimated percentages are shown.
      </p>
    </div>
  )
}

export default function FanJury() {
  const voterKey = getVoterKey()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [submittingId, setSubmittingId] = useState<number | null>(null)
  const [voteErrors, setVoteErrors] = useState<Record<number, string>>({})

  const incidents = useQuery({
    queryKey: ['fan-jury', 'incidents', voterKey],
    queryFn: () =>
      getJson<Incident[]>(`/api/fan-jury/incidents?voterKey=${encodeURIComponent(voterKey)}&limit=100`),
    refetchInterval: 30_000,
  })

  const openIncidents = (incidents.data ?? []).filter((incident) => incident.status === 'open')
  const closedIncidents = (incidents.data ?? []).filter((incident) => incident.status === 'closed')
  const selected =
    incidents.data?.find((incident) => incident.id === selectedId) ??
    openIncidents[0] ??
    closedIncidents[0] ??
    null

  async function vote(incidentId: number, choice: VoteChoice) {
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
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-lime p-5 text-ink sm:flex-row sm:items-end sm:p-6">
        <div>
          <p className="m-0 text-xs font-extrabold uppercase tracking-[0.16em]">Kipenga · Community review</p>
          <h1 className="mb-1 mt-2">Fan Jury</h1>
          <p className="m-0 max-w-2xl text-sm">
            Cast one vote on a recorded VAR case. Community results stay sealed until the 72-hour voting window closes.
          </p>
        </div>
        <span className="w-fit rounded-full border border-ink/20 bg-white/40 px-3 py-2 text-xs font-extrabold uppercase">
          Community simulation
        </span>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        <aside className="space-y-5">
          <section className="overflow-hidden rounded-2xl border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="m-0 text-base">Open voting cases</h2>
                <p className="m-0 mt-1 text-xs text-muted">Votes are private until each case closes.</p>
              </div>
              <span className="rounded-full bg-live/25 px-2.5 py-1 text-xs font-extrabold">{openIncidents.length}</span>
            </div>
            {incidents.isLoading && <p className="m-0 p-4 text-sm text-muted">Loading open cases…</p>}
            {incidents.error && (
              <p role="alert" className="m-0 p-4 text-sm text-red-700">
                Could not load voting cases. {incidents.error instanceof Error ? incidents.error.message : 'Please try again.'}
              </p>
            )}
            {!incidents.isLoading && !incidents.error && openIncidents.length === 0 && (
              <p className="m-0 p-4 text-sm text-muted">There are no open voting cases right now.</p>
            )}
            <ul className="m-0 max-h-[440px] list-none space-y-1 overflow-y-auto p-2">
              {openIncidents.map((incident) => {
                const active = selected?.id === incident.id
                return (
                  <li key={incident.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(incident.id)}
                      className={`w-full rounded-xl border p-3 text-left ${
                        active ? 'border-sidebar bg-sidebar text-on-dark' : 'border-transparent hover:border-line hover:bg-page'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{minuteLabel(incident)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active ? 'bg-live/20 text-live' : 'bg-live/25 text-ink'
                        }`}>OPEN</span>
                      </div>
                      <p className="m-0 mt-2 text-sm font-bold">{incident.detail}</p>
                      <p className={`m-0 mt-1 flex items-center gap-1 text-xs ${
                        active ? 'text-on-dark/70' : 'text-muted'
                      }`}>
                        <TeamBadge teamName={incident.fixture.homeTeam} size="sm" />
                        <span className="truncate">{incident.fixture.homeTeam} v {incident.fixture.awayTeam}</span>
                        <TeamBadge teamName={incident.fixture.awayTeam} size="sm" />
                      </p>
                      <p className={`m-0 mt-2 text-[11px] ${active ? 'text-on-dark/55' : 'text-muted'}`}>
                        Closes {formatDateTime(incident.closesAt)}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="overflow-hidden rounded-2xl border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="m-0 text-base">Voting history & closed cases</h2>
                <p className="m-0 mt-1 text-xs text-muted">Final community totals appear after closure.</p>
              </div>
              <span className="rounded-full bg-page px-2.5 py-1 text-xs font-bold">{closedIncidents.length}</span>
            </div>
            {closedIncidents.length === 0 && !incidents.isLoading && (
              <p className="m-0 p-4 text-sm text-muted">Closed cases and their final results will appear here.</p>
            )}
            <ul className="m-0 max-h-[380px] list-none space-y-1 overflow-y-auto p-2">
              {closedIncidents.map((incident) => {
                const results = communityResults(incident)
                const active = selected?.id === incident.id
                return (
                  <li key={incident.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(incident.id)}
                      className={`w-full rounded-xl border p-3 text-left ${
                        active ? 'border-sidebar bg-sidebar text-on-dark' : 'border-transparent hover:border-line hover:bg-page'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{minuteLabel(incident)}</span>
                        <span className="rounded-full bg-page px-2 py-0.5 text-[10px] font-bold text-muted">CLOSED</span>
                      </div>
                      <p className="m-0 mt-2 text-sm font-bold">{incident.detail}</p>
                      <p className={`m-0 mt-1 truncate text-xs ${active ? 'text-on-dark/70' : 'text-muted'}`}>
                        {incident.fixture.homeTeam} {incident.fixture.homeGoals ?? '–'}–{incident.fixture.awayGoals ?? '–'} {incident.fixture.awayTeam}
                      </p>
                      <p className={`m-0 mt-2 text-xs font-bold ${active ? 'text-live' : 'text-ink'}`}>
                        {results.total > 0
                          ? `${results.total} votes · ${results.agreePercent}% correct`
                          : 'Closed · no votes recorded'}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        </aside>

        <section className="min-w-0" aria-label="Selected Fan Jury case">
          {incidents.isLoading && <p className="text-sm text-muted">Loading incident details…</p>}
          {!incidents.isLoading && !incidents.error && !selected && (
            <section className="rounded-2xl border border-line bg-card p-6">
              <h2 className="m-0">No cases to review</h2>
              <p className="mb-0 mt-2 text-sm text-muted">
                Recorded VAR incidents will appear here when the archive has cases available.
              </p>
            </section>
          )}

          {selected && (
            <article className="overflow-hidden rounded-2xl border border-line bg-card">
              <header className="bg-sidebar p-5 text-on-dark sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="m-0 text-xs font-bold uppercase tracking-[0.15em] text-live">Fan Jury · Recorded incident</p>
                    <h2 className="mb-0 mt-2 text-2xl">{selected.detail} — {minuteLabel(selected)}</h2>
                    <p className="m-0 mt-3 flex flex-wrap items-center gap-2 font-display text-xl font-bold">
                      <span className="inline-flex items-center gap-1">
                        <TeamBadge teamName={selected.fixture.homeTeam} size="sm" />
                        {selected.fixture.homeTeam}
                      </span>
                      <span>{selected.fixture.homeGoals ?? '–'}–{selected.fixture.awayGoals ?? '–'}</span>
                      <span className="inline-flex items-center gap-1">
                        {selected.fixture.awayTeam}
                        <TeamBadge teamName={selected.fixture.awayTeam} size="sm" />
                      </span>
                    </p>
                    <p className="m-0 mt-1 text-xs text-on-dark/60">
                      {formatDate(selected.fixture.kickoffAt)} · {seasonLabel(selected.fixture.season)}
                      {selected.teamName ? ` · ${selected.teamName}` : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1.5 text-xs font-extrabold uppercase ${
                    selected.status === 'open' ? 'bg-live text-sidebar' : 'bg-white/15 text-on-dark'
                  }`}>
                    {selected.status === 'open' ? 'Open for voting' : 'Voting closed'}
                  </span>
                </div>
              </header>

              <div className="space-y-5 p-4 sm:p-6">
                <section>
                  <h3 className="m-0 text-base">Incident details</h3>
                  <p className="m-0 mt-2 text-sm">{selected.detail}</p>
                  <p className="m-0 mt-1 text-xs text-muted">
                    The archive provides this event label and match information; it does not include a verified referee explanation.
                  </p>
                </section>

                <section>
                  <h3 className="m-0 text-base">Recorded incident footage</h3>
                  <div className="mt-2 grid aspect-video place-items-center rounded-xl bg-night p-5 text-center text-on-dark">
                    <div>
                      <p className="m-0 text-xs font-extrabold uppercase tracking-[0.15em] text-var">No media attached</p>
                      <p className="mx-auto mb-0 mt-2 max-w-lg text-sm text-on-dark/70">
                        No licensed video clip or still image is available for this incident in the current data feed.
                      </p>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-line bg-page p-4">
                  <h3 className="m-0 text-base">Official recorded decision</h3>
                  <p className="m-0 mt-2 text-sm">
                    Provider label: <b>{selected.detail}</b>
                  </p>
                  <p className="m-0 mt-1 text-xs text-muted">
                    The source does not include an official match report or referee statement. Treat this label as unverified, not as Kipenga’s ruling.
                  </p>
                </section>

                {selected.status === 'open' ? (
                  <section className="rounded-xl border border-line p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="m-0 text-lg">Was the recorded decision correct?</h3>
                        <p className="m-0 mt-1 text-xs text-muted">
                          One vote per case. Voting closes {formatDateTime(selected.closesAt)}.
                        </p>
                      </div>
                      <span className="rounded-full bg-accent/20 px-2.5 py-1 text-[10px] font-extrabold uppercase text-chocolate">
                        Results sealed
                      </span>
                    </div>

                    {selected.myVote ? (
                      <p role="status" className="mb-0 mt-4 rounded-lg bg-live/15 p-3 text-sm font-semibold">
                        Your vote is recorded as “{selected.myVote === 'agree' ? 'Correct decision' : 'Incorrect decision'}”.
                        Community totals stay hidden until voting closes.
                      </p>
                    ) : (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {(['agree', 'disagree'] as const).map((choice) => {
                          const isSubmitting = submittingId === selected.id
                          return (
                            <button
                              key={choice}
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => vote(selected.id, choice)}
                              className={`min-h-14 rounded-xl border px-4 py-3 text-sm font-extrabold transition disabled:cursor-wait disabled:opacity-60 ${
                                choice === 'agree'
                                  ? 'border-mark-green/30 bg-mark-green/10 text-mark-green hover:bg-mark-green/20'
                                  : 'border-mark-orange/30 bg-mark-orange/10 text-mark-orange hover:bg-mark-orange/20'
                              }`}
                            >
                              {isSubmitting ? 'Saving vote…' : choice === 'agree' ? 'Correct decision' : 'Incorrect decision'}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {voteErrors[selected.id] && (
                      <p role="alert" className="mb-0 mt-3 text-sm text-red-700">{voteErrors[selected.id]}</p>
                    )}
                    <p className="m-0 mt-3 text-xs text-muted">
                      Duplicate votes for the same voter key and case are rejected by the server.
                    </p>
                  </section>
                ) : (
                  <ResultSummary incident={selected} />
                )}
              </div>
            </article>
          )}
        </section>
      </div>
      <p className="m-0 text-xs text-muted">
        Percentages represent recorded votes, not an official finding. Kipenga does not infer referee bias from community voting or match statistics.
      </p>
    </div>
  )
}
