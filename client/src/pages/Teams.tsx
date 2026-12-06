import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getJson } from '../lib/api'

type Club = { id: number; name: string; country: string | null; played: number }

export default function Teams() {
  const [search, setSearch] = useState('')
  const [onlyHistory, setOnlyHistory] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['clubs'],
    queryFn: () => getJson<Club[]>('/api/clubs'),
  })

  if (isLoading) return <p>Loading teams...</p>
  if (error || !data) return <p>Something went wrong. Is the server running?</p>

  const term = search.trim().toLowerCase()
  const shown = data.filter(
    (c) => c.name.toLowerCase().includes(term) && (!onlyHistory || c.played > 0),
  )

  return (
    <div>
      <h1 className="mb-0">Teams</h1>
      <p className="text-sm text-muted">
        {data.length} clubs saved. Only Premier League clubs have long match history so far.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Club name"
            className="min-w-64"
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-ink">
          <input
            type="checkbox"
            checked={onlyHistory}
            onChange={(e) => setOnlyHistory(e.target.checked)}
          />
          With match history only
        </label>
      </div>

      <p className="mt-4 text-sm text-muted">
        Showing {shown.length} of {data.length}
      </p>

      {shown.length === 0 && <p className="mt-4 text-muted">No clubs match your search.</p>}

      <ul className="m-0 mt-2 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <li key={c.id}>
            <Link
              to={`/app/teams/${c.id}`}
              className="block rounded-2xl border border-line bg-card p-4 text-ink no-underline hover:bg-white"
            >
              <p className="m-0 font-display text-lg font-bold">{c.name}</p>
              <p className="m-0 mt-1 text-sm text-muted">
                {c.country ? `${c.country.replace('-', ' ')} · ` : ''}
                {c.played} finished {c.played === 1 ? 'match' : 'matches'} saved
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}