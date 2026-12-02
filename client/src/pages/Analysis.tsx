import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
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

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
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
              <td className="font-semibold">{m.homeTeam.name}</td>
              <td className="font-display font-bold">
                {m.homeGoals === null || m.awayGoals === null ? 'v' : `${m.homeGoals} - ${m.awayGoals}`}
              </td>
              <td className="font-semibold">{m.awayTeam.name}</td>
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
  return (
    <label className="flex flex-col gap-1">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-52">
        <option value="">Choose a team</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Tally({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-page px-4 py-3 text-center">
      <p className="m-0 font-display text-3xl font-bold leading-none">{value}</p>
      <p className="m-0 mt-1 text-sm text-muted">{label}</p>
    </div>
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
    queryKey: ['matches'],
    queryFn: () => getJson<Match[]>('/api/matches?limit=10'),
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-0">Match analysis</h1>
        <p className="text-sm text-muted">Compare teams and see how they are performing.</p>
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
                <Tally label={`${nameOf(teamA)} wins`} value={h2h.data.teamAWins} />
                <Tally label="Draws" value={h2h.data.draws} />
                <Tally label={`${nameOf(teamB)} wins`} value={h2h.data.teamBWins} />
              </div>
              <p className="mt-3 text-sm text-muted">
                Last {h2h.data.played} meetings. Goals: {nameOf(teamA)} {h2h.data.teamAGoals} -{' '}
                {h2h.data.teamBGoals} {nameOf(teamB)}.
              </p>
              <MatchTable matches={h2h.data.matches} />
            </>
          ))}
      </ChartCard>

      <TeamForm teams={teamList} />

      <ChartCard title="Latest results" subtitle="The 10 most recent finished matches">
        <MatchTable matches={latest.data ?? []} />
      </ChartCard>
    </div>
  )
}