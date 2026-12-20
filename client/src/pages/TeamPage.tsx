import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import TeamBadge from '../components/TeamBadge'
import { FormChips } from '../TeamForm'
import { getJson } from '../lib/api'

type Result = 'W' | 'D' | 'L'
type Team = { id: number; name: string; country: string | null }
type FormMatch = {
  id: number
  matchDate: string
  isHome: boolean
  opponent: string
  gf: number
  ga: number
  result: Result
}
type Form = {
  played: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  points: number
  form: Result[]
  matches: FormMatch[]
}
type SeasonRow = {
  season: string
  played: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  points: number
  pointsPerGame: number
  ppgChange: number | null
}

type SquadPlayer = {
  id: number
  name: string
  age: number | null
  number: number | null
  position: string | null
  photo: string | null
}

type Squad = {
  team: { name: string; logo: string | null }
  players: SquadPlayer[]
  updatedAt: string | null
  message: string | null
}

function playerInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function PlayerCard({ player }: { player: SquadPlayer }) {
  const [imageFailed, setImageFailed] = useState(false)

  return (
    <article className="overflow-hidden rounded-xl border border-white/10 bg-white/5">
      <div className="relative flex h-36 items-end justify-center overflow-hidden bg-sidebar/70">
        <span className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-white/10 font-display text-2xl font-bold text-on-dark/80">
          {playerInitials(player.name)}
        </span>
        {player.photo && !imageFailed && (
          <img
            src={player.photo}
            alt={player.name}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-contain object-bottom"
            onError={() => setImageFailed(true)}
          />
        )}
        {player.number !== null && (
          <span className="absolute left-2 top-2 rounded-md bg-night/80 px-2 py-1 text-xs font-bold text-live">
            #{player.number}
          </span>
        )}
      </div>
      <div className="p-3">
        <h3 className="m-0 truncate text-base font-bold text-on-dark">{player.name}</h3>
        <p className="m-0 mt-1 text-xs text-on-dark/65">
          {player.position ?? 'Position unavailable'}
          {player.age !== null ? ` · ${player.age} years` : ''}
        </p>
      </div>
    </article>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export default function TeamPage() {
  const { id } = useParams()
  const [playerSearch, setPlayerSearch] = useState('')
  const [positionFilter, setPositionFilter] = useState('All')

  const team = useQuery({
    queryKey: ['team', id],
    queryFn: () => getJson<Team>(`/api/teams/${id}`),
    enabled: Boolean(id),
    retry: false,
  })
  const form = useQuery({
    queryKey: ['form', id],
    queryFn: () => getJson<Form>(`/api/teams/${id}/form?limit=5`),
    enabled: Boolean(id),
  })
  const squad = useQuery({
    queryKey: ['team-squad', id],
    queryFn: () => getJson<Squad>(`/api/teams/${id}/squad`),
    enabled: Boolean(id),
    staleTime: 12 * 60 * 60_000,
    retry: false,
  })
  const seasons = useQuery({
    queryKey: ['seasons', id],
    queryFn: () => getJson<SeasonRow[]>(`/api/teams/${id}/seasons`),
    enabled: Boolean(id),
  })

  if (team.isLoading) return <p>Loading team...</p>
  if (team.error || !team.data) {
    return (
      <div>
        <p>Team not found.</p>
        <Link to="/app/teams" className="font-semibold text-ink underline">
          Back to all teams
        </Link>
      </div>
    )
  }

  const f = form.data
  const s = seasons.data
  const players = squad.data?.players ?? []
  const positions = [
    'All',
    ...new Set(players.map((player) => player.position).filter((position): position is string => Boolean(position))),
  ]
  const filteredPlayers = players.filter((player) => {
    const matchesSearch = player.name.toLowerCase().includes(playerSearch.trim().toLowerCase())
    const matchesPosition = positionFilter === 'All' || player.position === positionFilter
    return matchesSearch && matchesPosition
  })

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-night p-5 text-on-dark sm:p-7">
        <Link to="/app/teams" className="text-sm font-semibold text-on-dark/70 underline">
          ← All teams
        </Link>
        <div className="mt-5 flex items-center gap-4">
          <TeamBadge teamId={team.data.id} teamName={team.data.name} size="lg" />
          <div>
            <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-live">Club profile</p>
            <h1 className="mb-0 mt-1 text-on-dark">{squad.data?.team.name ?? team.data.name}</h1>
            {team.data.country && (
              <p className="m-0 mt-1 text-sm text-on-dark/65">{team.data.country.replace('-', ' ')}</p>
            )}
          </div>
        </div>
      </header>

      <section className="rounded-2xl bg-night p-5 text-on-dark sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-live">Current roster</p>
            <h2 className="mb-0 mt-1 text-on-dark">Players</h2>
            <p className="m-0 mt-1 text-sm text-on-dark/65">
              {squad.data?.players.length ?? 0} players · Squad details and photos from API-Football
            </p>
          </div>
          {players.length > 0 && (
            <label className="flex flex-col gap-1 text-sm text-on-dark/75">
              Search players
              <input
                type="search"
                value={playerSearch}
                onChange={(event) => setPlayerSearch(event.target.value)}
                placeholder="Player name"
                className="min-w-56"
              />
            </label>
          )}
        </div>

        {squad.isLoading && <p className="mt-5 text-sm text-on-dark/70">Loading current squad...</p>}
        {squad.error && (
          <p role="alert" className="mt-5 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm text-on-dark">
            {squad.error instanceof Error ? squad.error.message : 'Current squad data could not be loaded.'}
          </p>
        )}
        {squad.data?.message && !squad.error && (
          <p className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-on-dark/75">
            {squad.data.message}
          </p>
        )}

        {players.length > 0 && (
          <>
            <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
              {positions.map((position) => (
                <button
                  key={position}
                  type="button"
                  onClick={() => setPositionFilter(position)}
                  aria-pressed={positionFilter === position}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    positionFilter === position
                      ? 'bg-live text-sidebar'
                      : 'bg-white/10 text-on-dark/75 hover:bg-white/15'
                  }`}
                >
                  {position}
                </button>
              ))}
            </div>
            {filteredPlayers.length > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {filteredPlayers.map((player) => (
                  <PlayerCard key={player.id} player={player} />
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-on-dark/70">No players match these filters.</p>
            )}
          </>
        )}
      </section>

      <ChartCard title="Recent form" subtitle="Last 5 finished matches, newest first">
        {form.isLoading && <p className="text-sm">Loading form...</p>}
        {form.error && <p className="text-sm">Could not load form.</p>}
        {f && f.played === 0 && (
          <p className="text-sm text-muted">
            No finished matches saved for this club yet. Only Premier League clubs have long history,
            and other clubs only have matches saved since syncing started.
          </p>
        )}
        {f && f.played > 0 && (
          <>
            <FormChips form={f.form} />
            <p className="mt-2 text-xs text-muted">W win, D draw, L loss.</p>
            <p className="mt-2 text-sm">
              {f.wins}W {f.draws}D {f.losses}L, goals {f.goalsFor}-{f.goalsAgainst}, {f.points} points
            </p>
            <div className="overflow-x-auto">
              <table className="m-0 w-full border-0">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Opponent</th>
                    <th>Venue</th>
                    <th>Score</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {f.matches.map((m) => (
                    <tr key={m.id}>
                      <td>{formatDate(m.matchDate)}</td>
                      <td>
                        <span className="flex items-center gap-2 font-semibold">
                          <TeamBadge teamName={m.opponent} size="sm" />
                          {m.opponent}
                        </span>
                      </td>
                      <td>{m.isHome ? 'Home' : 'Away'}</td>
                      <td className="font-display font-bold">
                        {m.gf} - {m.ga}
                      </td>
                      <td>{m.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ChartCard>

      {s && s.length > 0 && (
        <ChartCard title="Season by season" subtitle="Points per game compares a full season with the current one">
          <div className="overflow-x-auto">
            <table className="m-0 w-full border-0">
              <thead>
                <tr>
                  <th>Season</th>
                  <th>P</th>
                  <th>W</th>
                  <th>D</th>
                  <th>L</th>
                  <th>GF</th>
                  <th>GA</th>
                  <th>Pts</th>
                  <th>Pts/game</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {s.map((r) => (
                  <tr key={r.season}>
                    <td>{r.season}</td>
                    <td>{r.played}</td>
                    <td>{r.wins}</td>
                    <td>{r.draws}</td>
                    <td>{r.losses}</td>
                    <td>{r.goalsFor}</td>
                    <td>{r.goalsAgainst}</td>
                    <td>{r.points}</td>
                    <td>{r.pointsPerGame.toFixed(2)}</td>
                    <td>
                      {r.ppgChange === null
                        ? '-'
                        : `${r.ppgChange > 0 ? '+' : ''}${r.ppgChange.toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      )}
    </div>
  )
}