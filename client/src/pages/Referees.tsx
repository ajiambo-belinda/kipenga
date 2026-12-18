import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import { getJson } from '../lib/api'

type Referee = {
  referee: string
  matches: number
  yellowsPerMatch: number
  redsPerMatch: number
  firstSeason: string
  lastSeason: string
}
type Response = {
  average: { matches: number; yellowsPerMatch: number; redsPerMatch: number }
  referees: Referee[]
}

export default function Referees() {
  const [search, setSearch] = useState('')
  const [minMatches, setMinMatches] = useState('20')

  const { data, isLoading, error } = useQuery({
    queryKey: ['referees'],
    queryFn: () => getJson<Response>('/api/referees'),
  })

  if (isLoading) return <p>Loading referees...</p>
  if (error || !data) return <p>Something went wrong. Is the server running?</p>

  const term = search.trim().toLowerCase()
  const shown = data.referees.filter(
    (r) => r.matches >= Number(minMatches) && r.referee.toLowerCase().includes(term),
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-0">Referees</h1>
        <p className="text-sm text-muted">
          Cards in Premier League matches, by referee, from the seasons we have saved.
        </p>
      </div>

      <ChartCard title="How to read this page" subtitle="Neutral statistics, shown with their sample sizes">
        <ul className="m-0 list-disc space-y-1 pl-5 text-sm">
          <li>
            Across all {data.average.matches.toLocaleString('en-GB')} matches saved, the average is{' '}
            <b>{data.average.yellowsPerMatch}</b> yellow cards and <b>{data.average.redsPerMatch}</b> red
            cards per match.
          </li>
          <li>
            Cards depend on the teams and the match as well as the referee, so these figures describe
            what happened. They are not a measure of quality, and they say nothing about bias.
          </li>
          <li>Small numbers of matches can mislead, so the list starts with referees who have at least 20.</li>
        </ul>
      </ChartCard>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Referee name"
            className="min-w-60"
          />
        </label>
        <label className="flex flex-col gap-1">
          Minimum matches
          <select value={minMatches} onChange={(e) => setMinMatches(e.target.value)}>
            <option value="1">Any</option>
            <option value="10">10</option>
            <option value="20">20</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
        </label>
      </div>

      <p className="m-0 text-sm text-muted">
        Showing {shown.length} of {data.referees.length} referees
      </p>

      {shown.length === 0 && <p className="text-muted">No referees match these filters.</p>}

      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="m-0 w-full border-0">
            <thead>
              <tr>
                <th>Referee</th>
                <th>Matches</th>
                <th>Yellow cards per match</th>
                <th>Red cards per match</th>
                <th>Seasons</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.referee}>
                  <td className="font-semibold">{r.referee}</td>
                  <td>{r.matches}</td>
                  <td>{r.yellowsPerMatch.toFixed(2)}</td>
                  <td>{r.redsPerMatch.toFixed(2)}</td>
                  <td>
                    {r.firstSeason === r.lastSeason ? r.firstSeason : `${r.firstSeason} to ${r.lastSeason}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}