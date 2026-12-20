import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import TeamBadge from '../components/TeamBadge'
import TeamForm from '../TeamForm'
import { getJson } from '../lib/api'

type Team = { id: number; name: string }
type Match = {
  id: number
  season: string
  matchDate: string
  homeGoals: number | null
  awayGoals: number | null
  homeTeam: Team
  awayTeam: Team
}
type HeadToHead = {
  played: number
  teamAWins: number
  teamBWins: number
  draws: number
  teamAGoals: number
  teamBGoals: number
  matches: Match[]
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
  events: unknown[] | null
  statistics: { home: MatchStatistic[]; away: MatchStatistic[] } | null
  lineups: { home: TeamLineup; away: TeamLineup } | null
  errors: { events?: string; statistics?: string; lineups?: string }
  updatedAt: string | null
  message: string | null
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function getStatistic(stats: MatchStatistic[] | undefined, name: string) {
  return stats?.find((stat) => stat.name.toLowerCase() === name.toLowerCase())?.value ?? null
}

function numericValue(value: string | number | null) {
  if (value === null) return null
  const parsed = Number(String(value).replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : null
}

function passAccuracy(stats: MatchStatistic[] | undefined) {
  const accurate = numericValue(getStatistic(stats, 'Passes accurate'))
  const total = numericValue(getStatistic(stats, 'Total passes'))
  if (accurate === null || total === null || total === 0) return null
  return `${((accurate / total) * 100).toFixed(1)}%`
}

function MetricCard({
  label,
  icon,
  homeValue,
  awayValue,
  homeTeam,
  awayTeam,
  note,
  tone,
}: {
  label: string
  icon: string
  homeValue: string | null
  awayValue: string | null
  homeTeam: Team
  awayTeam: Team
  note: string
  tone: 'cyan' | 'green'
}) {
  const accent = tone === 'cyan' ? 'border-ai text-ai' : 'border-live text-live'

  return (
    <article className={`rounded-2xl border-2 ${accent} bg-night p-4 text-on-dark`}>
      <div className="flex items-center gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/5 font-display text-xs font-bold ${accent.split(' ')[1]}`}>
          {icon}
        </span>
        <h2 className="m-0 text-xs font-bold uppercase tracking-wide text-on-dark/75">{label}</h2>
      </div>
      {homeValue !== null && awayValue !== null ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[{ team: homeTeam, value: homeValue }, { team: awayTeam, value: awayValue }].map(({ team, value }) => (
            <div key={team.id} className="min-w-0">
              <span className="flex min-w-0 items-center gap-1 text-[10px] text-on-dark/55">
                <TeamBadge teamId={team.id} teamName={team.name} size="sm" />
                <span className="truncate">{team.name}</span>
              </span>
              <p className="m-0 mt-1 truncate font-display text-xl font-bold text-on-dark">{value}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 mt-4 font-display text-2xl font-bold text-on-dark/70">N/A</p>
      )}
      <p className="m-0 mt-3 border-t border-white/10 pt-2 text-[10px] text-on-dark/55">{note}</p>
    </article>
  )
}

function pitchMarkers(team: TeamLineup, home: boolean) {
  const players = team.starting.flatMap((player) => {
    if (!player.grid) return []
    const [line, slot] = player.grid.split(':').map(Number)
    if (!Number.isFinite(line) || !Number.isFinite(slot)) return []
    return [{ player, line, slot }]
  })
  if (players.length === 0) return []

  const lines = players.map((item) => item.line)
  const slots = players.map((item) => item.slot)
  const minLine = Math.min(...lines)
  const maxLine = Math.max(...lines)
  const minSlot = Math.min(...slots)
  const maxSlot = Math.max(...slots)

  return players.map(({ player, line, slot }) => {
    const lineRatio = maxLine === minLine ? 0.5 : (line - minLine) / (maxLine - minLine)
    const slotRatio = maxSlot === minSlot ? 0.5 : (slot - minSlot) / (maxSlot - minSlot)
    return {
      player,
      left: home ? 8 + lineRatio * 36 : 92 - lineRatio * 36,
      top: 10 + slotRatio * 80,
    }
  })
}

function TacticalPitch({ home, away }: { home: TeamLineup; away: TeamLineup }) {
  const sides = [
    { team: home, isHome: true, badgeTone: 'bg-ai text-night' },
    { team: away, isHome: false, badgeTone: 'bg-live text-night' },
  ]

  return (
    <section className="rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-sm font-bold uppercase tracking-wide">Tactical pitch</h2>
          <p className="m-0 mt-1 text-xs text-on-dark/55">Provider lineup positions · shirt numbers shown</p>
        </div>
        <span className="text-xs font-bold uppercase tracking-wide text-ai">Lineups</span>
      </header>
      <div className="mb-3 grid grid-cols-2 gap-3">
        {sides.map(({ team, isHome }) => (
          <div key={team.teamExternalId ?? team.teamName} className="flex min-w-0 items-center gap-2">
            <TeamBadge externalId={team.teamExternalId} teamName={team.teamName} size="sm" />
            <div className="min-w-0">
              <p className="m-0 truncate text-xs font-semibold">{team.teamName}</p>
              <p className="m-0 text-[10px] text-on-dark/55">
                {isHome ? 'Home' : 'Away'} · {team.formation ?? 'Formation n/a'}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="relative aspect-[1.2/1] overflow-hidden rounded-xl border border-white/25 bg-[#155c43]">
        <div className="absolute inset-2 border border-white/45" />
        <div className="absolute bottom-2 left-1/2 top-2 border-l border-white/45" />
        <div className="absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/45" />
        <div className="absolute left-2 top-1/4 h-1/2 w-[12%] border-y border-r border-white/45" />
        <div className="absolute right-2 top-1/4 h-1/2 w-[12%] border-y border-l border-white/45" />
        {sides.flatMap(({ team, isHome, badgeTone }) =>
          pitchMarkers(team, isHome).map(({ player, left, top }) => (
            <span
              key={`${team.teamName}-${player.id ?? player.number ?? player.name}`}
              title={`${player.number === null ? '' : `#${player.number} `}${player.name}`}
              className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <span className={`grid h-6 w-6 place-items-center rounded-full border border-white/80 text-[9px] font-bold shadow ${badgeTone}`}>
                {player.number ?? '•'}
              </span>
              <span className="max-w-14 truncate rounded bg-night/80 px-1 text-[8px] text-white">
                {player.name.split(/\s+/).slice(-1)[0]}
              </span>
            </span>
          )),
        )}
      </div>
      {home.starting.length === 0 && away.starting.length === 0 && (
        <p className="m-0 mt-3 text-xs text-on-dark/60">No starting players were returned for this match.</p>
      )}
    </section>
  )
}

function HeatMapUnavailable() {
  return (
    <section className="rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
      <header className="mb-4">
        <h2 className="m-0 text-sm font-bold uppercase tracking-wide">Player heat map</h2>
        <p className="m-0 mt-1 text-xs text-on-dark/55">Individual movement tracking</p>
      </header>
      <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-white/20 bg-[#155c43]">
        <div className="absolute inset-2 border border-white/35" />
        <div className="absolute bottom-2 left-1/2 top-2 border-l border-white/35" />
        <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/35" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-night/90 px-3 py-2 text-center">
          <p className="m-0 text-xs font-bold text-on-dark">Tracking unavailable</p>
          <p className="m-0 mt-1 max-w-36 text-[10px] text-on-dark/65">This feed has no player-position data.</p>
        </div>
      </div>
    </section>
  )
}

function PossessionDonut({
  home,
  away,
  homeTeam,
  awayTeam,
}: {
  home: number | null
  away: number | null
  homeTeam: Team
  awayTeam: Team
}) {
  const homePercent = home === null ? null : Math.max(0, Math.min(100, home))

  return (
    <section className="rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
      <header>
        <h2 className="m-0 text-sm font-bold uppercase tracking-wide">Match possession</h2>
        <p className="m-0 mt-1 text-xs text-on-dark/55">Provider-reported ball possession</p>
      </header>
      {homePercent !== null && away !== null ? (
        <>
          <div
            role="img"
            aria-label={`${homeTeam.name} ${homePercent}% possession, ${awayTeam.name} ${away}% possession`}
            className="relative mx-auto mt-6 grid h-40 w-40 place-items-center rounded-full"
            style={{
              background: `conic-gradient(var(--color-ai) 0 ${homePercent}%, var(--color-live) ${homePercent}% 100%)`,
            }}
          >
            <div className="grid h-28 w-28 place-items-center rounded-full bg-night text-center">
              <span>
                <span className="block text-[10px] uppercase tracking-wide text-on-dark/55">Home</span>
                <span className="block font-display text-3xl font-bold">{homePercent}%</span>
                <span className="block text-[10px] text-on-dark/55">possession</span>
              </span>
            </div>
          </div>
          <div className="mt-5 space-y-3">
            {[{ team: homeTeam, value: homePercent, tone: 'bg-ai' }, { team: awayTeam, value: away, tone: 'bg-live' }].map(
              ({ team, value, tone }) => (
                <div key={team.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${tone}`} />
                    <TeamBadge teamId={team.id} teamName={team.name} size="sm" />
                    <span className="truncate">{team.name}</span>
                  </span>
                  <strong className="shrink-0">{value}%</strong>
                </div>
              ),
            )}
          </div>
        </>
      ) : (
        <p className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-on-dark/65">
          Possession data is unavailable for this match.
        </p>
      )}
    </section>
  )
}

function MatchAnalytics({ matches }: { matches: Match[] }) {
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null)
  const completedMatches = matches.filter(
    (match) => match.homeGoals !== null && match.awayGoals !== null,
  )
  const selectedMatch =
    completedMatches.find((match) => match.id === selectedMatchId) ?? completedMatches[0] ?? null
  const matchCentre = useQuery({
    queryKey: ['analysis-match-centre', selectedMatch?.id],
    queryFn: () => getJson<MatchCentreData>(`/api/matches/${selectedMatch?.id}/live-centre`),
    enabled: selectedMatch !== null,
    staleTime: 5 * 60_000,
  })

  const homeStats = matchCentre.data?.statistics?.home
  const awayStats = matchCentre.data?.statistics?.away
  const homePossession = numericValue(getStatistic(homeStats, 'Ball Possession'))
  const awayPossession = numericValue(getStatistic(awayStats, 'Ball Possession'))
  const homeAccuracy = passAccuracy(homeStats)
  const awayAccuracy = passAccuracy(awayStats)

  return (
    <section className="space-y-4">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-night p-5 text-on-dark sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-ai">Kipenga · Performance analysis</p>
          <h1 className="mb-1 mt-2 text-on-dark">Match analysis</h1>
          <p className="m-0 text-sm text-on-dark/60">
            Match stats and lineups are provider data; unavailable tracking metrics are marked.
          </p>
        </div>
        {selectedMatch ? (
          <label className="flex min-w-0 flex-col gap-1 text-sm text-on-dark/70">
            Select a completed match
            <select
              value={selectedMatch.id}
              onChange={(event) => setSelectedMatchId(Number(event.target.value))}
              className="max-w-full"
            >
              {completedMatches.map((match) => (
                <option key={match.id} value={match.id}>
                  {formatDate(match.matchDate)} · {match.homeTeam.name} {match.homeGoals}-{match.awayGoals}{' '}
                  {match.awayTeam.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="m-0 text-sm text-on-dark/60">No completed matches are available to analyze.</p>
        )}
      </header>

      {selectedMatch && (
        <>
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-center">
            <span className="flex items-center gap-2 font-semibold">
              <TeamBadge teamId={selectedMatch.homeTeam.id} teamName={selectedMatch.homeTeam.name} />
              {selectedMatch.homeTeam.name}
            </span>
            <span className="font-display text-xl font-bold">
              {selectedMatch.homeGoals} – {selectedMatch.awayGoals}
            </span>
            <span className="flex items-center gap-2 font-semibold">
              <TeamBadge teamId={selectedMatch.awayTeam.id} teamName={selectedMatch.awayTeam.name} />
              {selectedMatch.awayTeam.name}
            </span>
            <span className="text-xs text-muted">{formatDate(selectedMatch.matchDate)} · {selectedMatch.season}</span>
          </div>

          {matchCentre.error && (
            <p role="alert" className="m-0 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
              Match analytics could not be loaded: {matchCentre.error.message}
            </p>
          )}
          {matchCentre.data?.errors.statistics && (
            <p role="alert" className="m-0 rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm text-ink">
              Match statistics unavailable: {matchCentre.data.errors.statistics}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Distance covered"
              icon="KM"
              homeValue={homeStats ? String(getStatistic(homeStats, 'Distance Covered') ?? '') || null : null}
              awayValue={awayStats ? String(getStatistic(awayStats, 'Distance Covered') ?? '') || null : null}
              homeTeam={selectedMatch.homeTeam}
              awayTeam={selectedMatch.awayTeam}
              note="Tracking data not supplied by the provider"
              tone="cyan"
            />
            <MetricCard
              label="Sprint speed"
              icon="KM/H"
              homeValue={homeStats ? String(getStatistic(homeStats, 'Sprint Speed') ?? '') || null : null}
              awayValue={awayStats ? String(getStatistic(awayStats, 'Sprint Speed') ?? '') || null : null}
              homeTeam={selectedMatch.homeTeam}
              awayTeam={selectedMatch.awayTeam}
              note="Player tracking data not supplied"
              tone="cyan"
            />
            <MetricCard
              label="Pass accuracy"
              icon="PASS"
              homeValue={homeAccuracy}
              awayValue={awayAccuracy}
              homeTeam={selectedMatch.homeTeam}
              awayTeam={selectedMatch.awayTeam}
              note="Accurate passes ÷ total passes"
              tone="green"
            />
            <MetricCard
              label="Shots on target"
              icon="SOT"
              homeValue={homeStats ? String(getStatistic(homeStats, 'Shots on Goal') ?? '') || null : null}
              awayValue={awayStats ? String(getStatistic(awayStats, 'Shots on Goal') ?? '') || null : null}
              homeTeam={selectedMatch.homeTeam}
              awayTeam={selectedMatch.awayTeam}
              note="Provider-reported shots on goal"
              tone="green"
            />
          </div>

          {matchCentre.isLoading && (
            <p className="m-0 rounded-xl bg-night p-4 text-sm text-on-dark/70">Loading match stats and lineups…</p>
          )}
          {matchCentre.data?.message && (
            <p className="m-0 rounded-xl bg-night p-4 text-sm text-on-dark/70">{matchCentre.data.message}</p>
          )}
          {matchCentre.data?.errors.lineups && (
            <p role="alert" className="m-0 rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm text-ink">
              Lineups unavailable: {matchCentre.data.errors.lineups}
            </p>
          )}

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(220px,0.9fr)_minmax(240px,0.9fr)]">
            {matchCentre.data?.lineups ? (
              <TacticalPitch home={matchCentre.data.lineups.home} away={matchCentre.data.lineups.away} />
            ) : (
              <section className="rounded-2xl border border-white/10 bg-night p-4 text-on-dark">
                <h2 className="m-0 text-sm font-bold uppercase tracking-wide">Tactical pitch</h2>
                <p className="mt-4 text-sm text-on-dark/65">Starting positions are not available for this match.</p>
              </section>
            )}
            <HeatMapUnavailable />
            <PossessionDonut
              home={homePossession}
              away={awayPossession}
              homeTeam={selectedMatch.homeTeam}
              awayTeam={selectedMatch.awayTeam}
            />
          </div>
        </>
      )}
    </section>
  )
}

function MatchTable({ matches }: { matches: Match[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="m-0 w-full border-0">
        <thead>
          <tr>
            <th>Date</th>
            <th>Home</th>
            <th>Score</th>
            <th>Away</th>
          </tr>
        </thead>
        <tbody>
          {matches.map((m) => (
            <tr key={m.id}>
              <td>{formatDate(m.matchDate)}</td>
              <td>
                <span className="flex items-center gap-2 font-semibold">
                  <TeamBadge teamId={m.homeTeam.id} teamName={m.homeTeam.name} size="sm" />
                  {m.homeTeam.name}
                </span>
              </td>
              <td className="font-display font-bold">
                {m.homeGoals === null || m.awayGoals === null ? 'v' : `${m.homeGoals} - ${m.awayGoals}`}
              </td>
              <td>
                <span className="flex items-center gap-2 font-semibold">
                  <TeamBadge teamId={m.awayTeam.id} teamName={m.awayTeam.name} size="sm" />
                  {m.awayTeam.name}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TeamSelect({
  label,
  value,
  onChange,
  teams,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  teams: Team[]
}) {
  const selectedTeam = teams.find((team) => String(team.id) === value)

  return (
    <label className="flex flex-col gap-1">
      {label}
      <span className="flex items-center gap-2">
        {selectedTeam && <TeamBadge teamId={selectedTeam.id} teamName={selectedTeam.name} size="sm" />}
        <select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-52">
          <option value="">Choose a team</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </span>
    </label>
  )
}

function Tally({
  label,
  value,
  team,
}: {
  label: string
  value: number
  team?: { id: number; name: string }
}) {
  return (
    <div className="rounded-xl border border-line bg-page px-4 py-3 text-center">
      <p className="m-0 font-display text-3xl font-bold leading-none">{value}</p>
      <p className="m-0 mt-1 flex items-center justify-center gap-1 text-sm text-muted">
        {team && <TeamBadge teamId={team.id} teamName={team.name} size="sm" />}
        {label}
      </p>
    </div>
  )
}

function DataMetric({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="rounded-xl border border-line bg-page p-4">
      <p className="m-0 text-xs font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="m-0 mt-3 font-display text-2xl font-bold">{value}</p>
      <p className="m-0 mt-1 text-xs text-muted">{detail}</p>
    </div>
  )
}

function MatchIntelligence({
  teamA,
  teamB,
  teamAId,
  teamBId,
  h2h,
}: {
  teamA: string
  teamB: string
  teamAId: number
  teamBId: number
  h2h: HeadToHead
}) {
  const teamAName = teamA
  const teamBName = teamB
  const teamAPercent = h2h.played ? Math.round((h2h.teamAWins / h2h.played) * 100) : 0
  const teamBPercent = h2h.played ? Math.round((h2h.teamBWins / h2h.played) * 100) : 0
  const drawPercent = h2h.played ? Math.round((h2h.draws / h2h.played) * 100) : 0
  const teamAGoals = h2h.played ? (h2h.teamAGoals / h2h.played).toFixed(1) : '0.0'
  const teamBGoals = h2h.played ? (h2h.teamBGoals / h2h.played).toFixed(1) : '0.0'

  return (
    <section className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
      <ChartCard
        title="Team performance"
        subtitle={`Based on the ${h2h.played} loaded head-to-head meetings`}
      >
        {h2h.played === 0 ? (
          <p className="m-0 text-sm text-muted">Performance metrics need at least one loaded meeting.</p>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="flex items-center gap-1 font-semibold">
                  <TeamBadge teamId={teamAId} teamName={teamAName} size="sm" />
                  {teamAName}
                </span>
                <span className="font-bold">{teamAPercent}% win rate</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-sidebar" style={{ width: `${teamAPercent}%` }} />
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="flex items-center gap-1 font-semibold">
                  <TeamBadge teamId={teamBId} teamName={teamBName} size="sm" />
                  {teamBName}
                </span>
                <span className="font-bold">{teamBPercent}% win rate</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-var" style={{ width: `${teamBPercent}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Tally
                label={`${teamAName} goals/game`}
                value={Number(teamAGoals)}
                team={{ id: teamAId, name: teamAName }}
              />
              <Tally label="Draw rate" value={drawPercent} />
              <Tally
                label={`${teamBName} goals/game`}
                value={Number(teamBGoals)}
                team={{ id: teamBId, name: teamBName }}
              />
            </div>
            <p className="m-0 text-xs text-muted">
              Historical record only. It does not predict the next match and is separate from live match statistics.
            </p>
          </div>
        )}
      </ChartCard>

      <ChartCard title="Match-level data" subtitle="Provider coverage for this available history">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <DataMetric label="Possession" value="N/A" detail="Not in the saved match data" />
          <DataMetric label="Shots" value="N/A" detail="Shot totals are not saved" />
          <DataMetric label="Player ratings" value="N/A" detail="No player or rating feed" />
          <DataMetric label="Expected goals" value="N/A" detail="No xG data source connected" />
        </div>
      </ChartCard>
    </section>
  )
}

export default function Analysis() {
  const [teamA, setTeamA] = useState('')
  const [teamB, setTeamB] = useState('')

  const teams = useQuery({
    queryKey: ['teams'],
    queryFn: () => getJson<Team[]>('/api/teams'),
  })
  const latest = useQuery({
    queryKey: ['analysis-matches'],
    queryFn: () => getJson<Match[]>('/api/matches?limit=100'),
  })

  const ready = teamA !== '' && teamB !== '' && teamA !== teamB
  const h2h = useQuery({
    queryKey: ['h2h', teamA, teamB],
    queryFn: () => getJson<HeadToHead>(`/api/head-to-head?teamA=${teamA}&teamB=${teamB}`),
    enabled: ready,
  })

  const nameOf = (id: string) => teams.data?.find((t) => String(t.id) === id)?.name ?? ''

  if (teams.isLoading || latest.isLoading) return <p>Loading...</p>
  if (teams.error || latest.error) return <p>Something went wrong. Is the server running?</p>

  const teamList = teams.data ?? []
  const recentResults = (latest.data ?? []).filter(
    (match) => match.homeGoals !== null && match.awayGoals !== null,
  )

  return (
    <div className="space-y-6">
      <MatchAnalytics matches={latest.data ?? []} />

      <div>
        <h2 className="mb-1 mt-0">Historical comparison</h2>
        <p className="text-sm text-muted">Head-to-head history and long-term team trends.</p>
      </div>

      <ChartCard
        title="Head to head"
        subtitle="Only the Premier League has match history so far. Clubs from other leagues show no meetings."
      >
        <div className="flex flex-wrap gap-4">
          <TeamSelect label="Team A" value={teamA} onChange={setTeamA} teams={teamList} />
          <TeamSelect label="Team B" value={teamB} onChange={setTeamB} teams={teamList} />
        </div>

        {teamA !== '' && teamA === teamB && (
          <p className="mt-4 text-sm">Please choose two different teams.</p>
        )}
        {ready && h2h.isLoading && <p className="mt-4 text-sm">Loading head to head...</p>}
        {ready && h2h.error && <p className="mt-4 text-sm">Could not load head to head.</p>}
        {ready &&
          h2h.data &&
          (h2h.data.played === 0 ? (
            <p className="mt-4 text-sm text-muted">No meetings in the matches we have loaded so far.</p>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-3 gap-3">
                <Tally
                  label={`${nameOf(teamA)} wins`}
                  value={h2h.data.teamAWins}
                  team={{ id: Number(teamA), name: nameOf(teamA) }}
                />
                <Tally label="Draws" value={h2h.data.draws} />
                <Tally
                  label={`${nameOf(teamB)} wins`}
                  value={h2h.data.teamBWins}
                  team={{ id: Number(teamB), name: nameOf(teamB) }}
                />
              </div>
              <p className="mt-3 text-sm text-muted">
                Last {h2h.data.played} meetings. Goals: {nameOf(teamA)} {h2h.data.teamAGoals} -{' '}
                {h2h.data.teamBGoals} {nameOf(teamB)}.
              </p>
              <MatchTable matches={h2h.data.matches} />
            </>
          ))}
      </ChartCard>

      {ready && h2h.data && h2h.data.played > 0 && (
        <MatchIntelligence
          teamA={nameOf(teamA)}
          teamB={nameOf(teamB)}
          teamAId={Number(teamA)}
          teamBId={Number(teamB)}
          h2h={h2h.data}
        />
      )}

      <TeamForm teams={teamList} />

      <ChartCard title="Latest results" subtitle="The 10 most recent finished matches">
        <MatchTable matches={recentResults.slice(0, 10)} />
      </ChartCard>
    </div>
  )
}