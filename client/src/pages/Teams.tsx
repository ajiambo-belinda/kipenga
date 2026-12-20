import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import TeamBadge from '../components/TeamBadge'
import { getJson } from '../lib/api'

type Club = {
  id: number
  externalId: number | null
  name: string
  country: string | null
  played: number
}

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
    <div className="space-y-5">
      <header className="rounded-2xl bg-night p-5 text-on-dark sm:p-7">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-live">
          Kipenga · Club directory
        </p>
        <h1 className="mb-1 mt-2 text-on-dark">Teams &amp; Players</h1>
        <p className="m-0 max-w-2xl text-sm text-on-dark/70">
          Explore {data.length} clubs and open a team profile to view its current squad and player details.
        </p>
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-on-dark/75">
            Search clubs
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Club name"
              className="min-w-64"
            />
          </label>
          <label className="flex items-center gap-2 pb-2 text-on-dark/75">
            <input
              type="checkbox"
              checked={onlyHistory}
              onChange={(e) => setOnlyHistory(e.target.checked)}
            />
            With match history only
          </label>
          <span className="pb-2 text-sm text-on-dark/60">
            Showing {shown.length} of {data.length}
          </span>
        </div>
      </header>

      {shown.length === 0 && <p className="mt-4 text-muted">No clubs match your search.</p>}

      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <li key={c.id} className="min-w-0">
            <Link
              to={`/app/teams/${c.id}`}
              className="group flex min-h-28 min-w-0 items-center gap-4 rounded-2xl border border-line bg-card p-4 text-ink no-underline transition hover:border-accent hover:shadow-md"
            >
              <TeamBadge
                teamId={c.id}
                teamName={c.name}
                externalId={c.externalId}
                size="lg"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-lg font-bold">{c.name}</span>
                <span className="mt-1 block text-sm text-muted">
                  {c.country ? c.country.replace('-', ' ') : 'Club'}
                </span>
                <span className="mt-2 block text-xs font-semibold text-muted">
                  {c.played} finished {c.played === 1 ? 'match' : 'matches'} saved
                </span>
              </span>
              <span aria-hidden="true" className="text-lg text-muted transition group-hover:translate-x-1 group-hover:text-ink">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}