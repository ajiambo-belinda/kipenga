import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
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

  return (
    <div className="space-y-6">
      <div>
        <Link to="/app/teams" className="text-sm font-semibold text-ink underline">
          All teams
        </Link>
        <h1 className="mb-0 mt-2">{team.data.name}</h1>
        {team.data.country && (
          <p className="text-sm text-muted">{team.data.country.replace('-', ' ')}</p>
        )}
      </div>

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
                      <td className="font-semibold">{m.opponent}</td>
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