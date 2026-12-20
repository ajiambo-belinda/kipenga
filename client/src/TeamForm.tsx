import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ChartCard from './components/ChartCard'
import TeamBadge from './components/TeamBadge'
import { getJson } from './lib/api'

type Team = { id: number; name: string }
type Result = 'W' | 'D' | 'L'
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
  pointsPerGame: number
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

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

const chip: Record<Result, string> = {
  W: 'bg-sidebar text-on-dark',
  D: 'bg-line text-ink',
  L: 'bg-accent text-sidebar',
}

export function FormChips({ form }: { form: Result[] }) {
  return (
    <div className="flex gap-2">
      {form.map((r, i) => (
        <span
          key={i}
          className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold ${chip[r]}`}
        >
          {r}
        </span>
      ))}
    </div>
  )
}

export default function TeamForm({ teams }: { teams: Team[] }) {
  const [teamId, setTeamId] = useState('')
  const selectedTeam = teams.find((team) => String(team.id) === teamId)

  const form = useQuery({
    queryKey: ['form', teamId],
    queryFn: () => getJson<Form>(`/api/teams/${teamId}/form?limit=5`),
    enabled: teamId !== '',
  })
  const seasons = useQuery({
    queryKey: ['seasons', teamId],
    queryFn: () => getJson<SeasonRow[]>(`/api/teams/${teamId}/seasons`),
    enabled: teamId !== '',
  })

  return (
    <ChartCard
      title="Team form and improvement"
      subtitle="Recent results, and how each season compares. Only Premier League history is available so far."
    >
      <label className="flex flex-col gap-1">
        Team
        <span className="flex items-center gap-2">
          {selectedTeam && <TeamBadge teamId={selectedTeam.id} teamName={selectedTeam.name} size="sm" />}
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="min-w-52 max-w-xs">
            <option value="">Choose a team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </span>
      </label>

      {teamId !== '' && form.isLoading && <p className="mt-4 text-sm">Loading form...</p>}
      {form.error && <p className="mt-4 text-sm">Could not load form.</p>}
      {form.data && form.data.played === 0 && (
        <p className="mt-4 text-sm text-muted">No finished matches for this team in our data yet.</p>
      )}

      {form.data && form.data.played > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 mt-0 text-base">Last {form.data.played} matches</h3>
          <FormChips form={form.data.form} />
          <p className="mt-2 text-xs text-muted">W win, D draw, L loss. Newest first.</p>
          <p className="mt-2 text-sm">
            {form.data.wins}W {form.data.draws}D {form.data.losses}L, goals {form.data.goalsFor}-
            {form.data.goalsAgainst}, {form.data.points} points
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
                {form.data.matches.map((m) => (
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
        </div>
      )}

      {seasons.data && seasons.data.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 mt-0 text-base">Season by season</h3>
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
                {seasons.data.map((s) => (
                  <tr key={s.season}>
                    <td>{s.season}</td>
                    <td>{s.played}</td>
                    <td>{s.wins}</td>
                    <td>{s.draws}</td>
                    <td>{s.losses}</td>
                    <td>{s.goalsFor}</td>
                    <td>{s.goalsAgainst}</td>
                    <td>{s.points}</td>
                    <td>{s.pointsPerGame.toFixed(2)}</td>
                    <td>
                      {s.ppgChange === null
                        ? '-'
                        : `${s.ppgChange > 0 ? '+' : ''}${s.ppgChange.toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">
            Points per game lets us compare a full season with the current one, which is still being
            played. Change is the difference from the season before.
          </p>
        </div>
      )}
    </ChartCard>
  )
}