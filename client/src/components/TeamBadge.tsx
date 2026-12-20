import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getJson } from '../lib/api'

type TeamReference = { id: number; name: string; externalId: number | null }

const TeamDirectoryContext = createContext<TeamReference[]>([])
const teamNameAliases: Record<string, string> = {
  'manchester city': 'Man City',
  'manchester united': 'Man United',
  'nottingham forest': "Nott'm Forest",
}
// API-Football IDs for legacy club rows that have no local externalId.
const legacyProviderIds: Record<string, number> = {
  huddersfield: 394,
  'huddersfield town': 394,
  leicester: 46,
  'leicester city': 46,
  luton: 1359,
  'luton town': 1359,
}

export function TeamLogoProvider({ children }: { children: ReactNode }) {
  const { data = [] } = useQuery({
    queryKey: ['teams'],
    queryFn: () => getJson<TeamReference[]>('/api/teams'),
    staleTime: 12 * 60 * 60_000,
  })

  return <TeamDirectoryContext.Provider value={data}>{children}</TeamDirectoryContext.Provider>
}

export default function TeamBadge({
  teamName,
  teamId,
  externalId,
  size = 'md',
}: {
  teamName: string
  teamId?: number
  externalId?: number | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const teams = useContext(TeamDirectoryContext)
  const normalizedName = teamName.trim().toLowerCase()
  const canonicalName = teamNameAliases[normalizedName] ?? teamName
  const team =
    (teamId !== undefined ? teams.find((item) => item.id === teamId) : undefined) ??
    teams.find((item) => item.name.toLowerCase() === normalizedName) ??
    teams.find((item) => item.name.toLowerCase() === canonicalName.toLowerCase())
  const logoId =
    externalId ??
    team?.externalId ??
    legacyProviderIds[normalizedName] ??
    legacyProviderIds[canonicalName.toLowerCase()] ??
    null
  const logoUrl = logoId ? `https://media.api-sports.io/football/teams/${logoId}.png` : null
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const initials = teamName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const sizeClass = {
    sm: 'h-6 w-6 p-0.5 text-[7px]',
    md: 'h-8 w-8 p-1 text-[9px]',
    lg: 'h-14 w-14 p-2 text-sm',
  }[size]

  return (
    <span
      aria-hidden="true"
      title={teamName}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-line bg-white font-display font-bold text-sidebar ${sizeClass}`}
    >
      {logoUrl && failedUrl !== logoUrl ? (
        <img
          key={logoUrl}
          src={logoUrl}
          alt=""
          loading="lazy"
          className="h-full w-full object-contain"
          onError={() => setFailedUrl(logoUrl)}
        />
      ) : (
        initials
      )}
    </span>
  )
}
