import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import TeamBadge from '../components/TeamBadge'
import { getJson } from '../lib/api'

type Competition = { name: string; country: string }

type Referee = {
  referee: string
  refereeCountry: string | null
  matches: number
  yellowCards: number
  yellowMatches: number
  yellowsPerMatch: number | null
  redCards: number
  redMatches: number
  redsPerMatch: number | null
  competitions: Competition[]
  firstSeason: string
  lastSeason: string
}

type RefereeDirectoryResponse = {
  average: {
    matches: number
    yellowCards: number
    yellowMatches: number
    yellowsPerMatch: number | null
    redCards: number
    redMatches: number
    redsPerMatch: number | null
  }
  referees: Referee[]
}

type RefereeMatch = {
  id: number
  season: string
  matchDate: string
  homeGoals: number | null
  awayGoals: number | null
  homeYellow: number | null
  awayYellow: number | null
  homeRed: number | null
  awayRed: number | null
  competition: Competition
  homeTeam: { name: string }
  awayTeam: { name: string }
}

type RecordedVarIncident = {
  id: number
  minute: number
  extra: number | null
  teamName: string | null
  detail: string
  fixture: {
    kickoffAt: string
    homeTeam: string
    awayTeam: string
  }
}

type RefereeProfileResponse = {
  referee: string
  refereeCountry: string | null
  matchCount: number
  penaltyAwards: number | null
  penaltyDataAvailable: boolean
  matches: RefereeMatch[]
  varIncidents: RecordedVarIncident[]
  limit: number
  offset: number
}

const VAR_PROTOCOL_URL = 'https://www.theifab.com/laws/latest/video-assistant-referee-var-protocol/'

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function cardTotal(home: number | null, away: number | null) {
  return home === null || away === null ? '—' : home + away
}

function seasonRange(referee: Referee) {
  return referee.firstSeason === referee.lastSeason
    ? referee.firstSeason
    : `${referee.firstSeason}–${referee.lastSeason}`
}

function RefereePortrait({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={`Photograph unavailable for ${name}`}
      className={`grid shrink-0 place-items-center rounded-2xl border border-white/15 bg-gradient-to-br from-sidebar to-[#34325e] text-on-dark ${
        large ? 'h-28 w-24 sm:h-36 sm:w-32' : 'h-20 w-16'
      }`}
    >
      <div className="text-center">
        <span className={`block font-display font-bold text-live ${large ? 'text-3xl' : 'text-xl'}`}>
          {initials(name)}
        </span>
        <span className="mt-1 block text-[8px] font-bold uppercase tracking-wider text-on-dark/55">
          Photo unavailable
        </span>
      </div>
    </div>
  )
}

export default function Referees() {
  const [searchParams] = useSearchParams()
  const requestedReferee = searchParams.get('referee') ?? ''
  const [search, setSearch] = useState(requestedReferee)
  const [competitionFilter, setCompetitionFilter] = useState('all')
  const [countryFilter, setCountryFilter] = useState('all')
  const [minMatches, setMinMatches] = useState('1')
  const [selectedName, setSelectedName] = useState<string | null>(requestedReferee || null)

  const directory = useQuery({
    queryKey: ['referees'],
    queryFn: () => getJson<RefereeDirectoryResponse>('/api/referees'),
  })

  const referees = directory.data?.referees ?? []
  const term = search.trim().toLowerCase()
  const shown = referees.filter((referee) => {
    const matchesSearch = referee.referee.toLowerCase().includes(term)
    const matchesMinimum = referee.matches >= Number(minMatches)
    const matchesCompetition =
      competitionFilter === 'all' ||
      referee.competitions.some((competition) => competition.name === competitionFilter)
    const matchesCountry =
      countryFilter === 'all' ||
      referee.competitions.some((competition) => competition.country === countryFilter)
    return matchesSearch && matchesMinimum && matchesCompetition && matchesCountry
  })
  const selected = shown.find((referee) => referee.referee === selectedName) ?? shown[0] ?? null
  const competitionNames = [...new Set(referees.flatMap((referee) => referee.competitions.map((item) => item.name)))].sort()
  const competitionCountries = [...new Set(referees.flatMap((referee) => referee.competitions.map((item) => item.country)))].sort()

  const profile = useInfiniteQuery({
    queryKey: ['referee-profile', selected?.referee],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getJson<RefereeProfileResponse>(
      `/api/referees/${encodeURIComponent(selected?.referee ?? '')}?limit=25&offset=${pageParam}`,
    ),
    getNextPageParam: (lastPage) =>
      lastPage.offset + lastPage.matches.length < lastPage.matchCount
        ? lastPage.offset + lastPage.matches.length
        : undefined,
    enabled: Boolean(selected),
  })

  if (directory.isLoading) return <p>Loading referee directory…</p>
  if (directory.error || !directory.data) {
    return (
      <p role="alert" className="rounded-xl border border-line bg-card p-4 text-sm">
        Could not load referee data. {directory.error instanceof Error ? directory.error.message : 'Please try again.'}
      </p>
    )
  }

  const average = directory.data.average
  const profileData = profile.data?.pages[0]
  const profileMatches = profile.data?.pages.flatMap((page) => page.matches) ?? []

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-night p-5 text-on-dark sm:p-7">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-live">Page 06 · Officiating centre</p>
        <div className="mt-2 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="mb-1">Referee directory</h1>
            <p className="m-0 max-w-2xl text-sm text-on-dark/70">
              Explore referee profiles, match histories and recorded officiating statistics from Kipenga’s saved matches.
            </p>
          </div>
          <span className="w-fit rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold">
            {referees.length} referees
          </span>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Referee directory summary">
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Referees listed</p>
          <p className="m-0 mt-2 font-display text-2xl font-bold">{referees.length}</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Finished matches</p>
          <p className="m-0 mt-2 font-display text-2xl font-bold">{average.matches.toLocaleString('en-GB')}</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Yellow cards recorded</p>
          <p className="m-0 mt-2 font-display text-2xl font-bold">{average.yellowCards.toLocaleString('en-GB')}</p>
          <p className="m-0 mt-1 text-xs text-muted">Across {average.yellowMatches.toLocaleString('en-GB')} matches with yellow-card data</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Red cards recorded</p>
          <p className="m-0 mt-2 font-display text-2xl font-bold">{average.redCards.toLocaleString('en-GB')}</p>
          <p className="m-0 mt-1 text-xs text-muted">Across {average.redMatches.toLocaleString('en-GB')} matches with red-card data</p>
        </div>
      </section>

      <div className={`grid min-w-0 gap-5 ${selected ? 'xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)]' : ''}`}>
        <section className="min-w-0 space-y-4" aria-labelledby="directory-title">
          <div>
            <h2 id="directory-title" className="m-0">Directory</h2>
            <p className="m-0 mt-1 text-sm text-muted">
              Search by referee and filter by competition or competition country.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Search referee
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Enter a referee name"
                className="w-full"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Competition
              <select value={competitionFilter} onChange={(event) => setCompetitionFilter(event.target.value)}>
                <option value="all">All competitions</option>
                {competitionNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Competition country
              <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value)}>
                <option value="all">All countries</option>
                {competitionCountries.map((country) => <option key={country} value={country}>{country}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Minimum matches
              <select value={minMatches} onChange={(event) => setMinMatches(event.target.value)}>
                <option value="1">Any referee</option>
                <option value="10">10 or more</option>
                <option value="20">20 or more</option>
                <option value="50">50 or more</option>
                <option value="100">100 or more</option>
              </select>
            </label>
          </div>

          <p className="m-0 text-xs text-muted">Showing {shown.length} of {referees.length} referees.</p>

          {shown.length === 0 && (
            <p className="rounded-xl border border-line bg-card p-4 text-sm text-muted">
              No referees match these filters.
            </p>
          )}

          <ul className="m-0 grid max-h-[900px] list-none gap-3 overflow-y-auto p-0 sm:grid-cols-2 xl:grid-cols-1">
            {shown.map((referee) => {
              const active = selected?.referee === referee.referee
              return (
                <li key={referee.referee}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedName(referee.referee)}
                    className={`w-full rounded-2xl border p-3 text-left transition ${
                      active ? 'border-sidebar bg-sidebar text-on-dark ring-1 ring-sidebar' : 'border-line bg-card hover:border-sidebar'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <RefereePortrait name={referee.referee} />
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate font-display text-lg font-bold">{referee.referee}</p>
                        <p className={`m-0 mt-1 text-xs ${active ? 'text-on-dark/60' : 'text-muted'}`}>
                          Referee nationality not recorded · {seasonRange(referee)}
                        </p>
                      </div>
                      <span className={`text-xs font-bold ${active ? 'text-live' : 'text-muted'}`}>
                        Profile →
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line/70 pt-3 text-xs">
                      <span><b className="block text-base">{referee.matches}</b>Matches</span>
                      <span><b className="block text-base">{referee.yellowsPerMatch?.toFixed(2) ?? '—'}</b>Yellows / match</span>
                      <span><b className="block text-base">{referee.redsPerMatch?.toFixed(2) ?? '—'}</b>Reds / match</span>
                    </div>
                    <p className={`m-0 mt-3 truncate text-xs ${active ? 'text-on-dark/65' : 'text-muted'}`}>
                      {referee.competitions.map((item) => `${item.name} (${item.country})`).join(' · ') || 'Competition not recorded'}
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        {selected && (
          <section className="min-w-0 space-y-4" aria-labelledby="profile-title">
            {profile.isLoading && (
              <p className="rounded-xl border border-line bg-card p-4 text-sm">Loading {selected.referee}’s profile…</p>
            )}
            {profile.error && (
              <p role="alert" className="rounded-xl border border-line bg-card p-4 text-sm">
                Could not load this referee’s profile. {profile.error instanceof Error ? profile.error.message : 'Please try again.'}
              </p>
            )}

            <section className="overflow-hidden rounded-2xl border border-line bg-card">
              <div className="grid gap-4 bg-sidebar p-5 text-on-dark sm:grid-cols-[auto_1fr_auto] sm:items-center">
                <RefereePortrait name={selected.referee} large />
                <div className="min-w-0">
                  <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-live">Referee profile</p>
                  <h2 id="profile-title" className="mb-1 mt-1 truncate text-2xl">{selected.referee}</h2>
                  <p className="m-0 text-sm text-on-dark/70">
                    Nationality: {selected.refereeCountry ?? 'Not recorded in the match feed'}
                  </p>
                  <p className="m-0 mt-1 text-xs text-on-dark/60">
                    Competition(s): {selected.competitions.map((item) => `${item.name} (${item.country})`).join(' · ') || 'Not recorded'}
                  </p>
                  <p className="m-0 mt-1 text-xs text-on-dark/60">Seasons in archive: {seasonRange(selected)}</p>
                </div>
                <div className="rounded-xl border border-white/15 p-3 text-center">
                  <b className="block font-display text-3xl">{selected.matches}</b>
                  <span className="text-xs text-on-dark/65">matches</span>
                </div>
              </div>

              <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
                <div className="bg-card p-4">
                  <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Yellow cards</p>
                  <p className="m-0 mt-1 font-display text-2xl font-bold">{selected.yellowCards}</p>
                  <p className="m-0 mt-1 text-xs text-muted">
                    {selected.yellowsPerMatch?.toFixed(2) ?? '—'} per match · {selected.yellowMatches} matches with data
                  </p>
                </div>
                <div className="bg-card p-4">
                  <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Red cards</p>
                  <p className="m-0 mt-1 font-display text-2xl font-bold">{selected.redCards}</p>
                  <p className="m-0 mt-1 text-xs text-muted">
                    {selected.redsPerMatch?.toFixed(2) ?? '—'} per match · {selected.redMatches} matches with data
                  </p>
                </div>
                <div className="bg-card p-4">
                  <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Penalty awards</p>
                  <p className="m-0 mt-1 font-display text-lg font-bold">
                    {profileData?.penaltyDataAvailable && profileData.penaltyAwards !== null
                      ? profileData.penaltyAwards
                      : 'Not recorded'}
                  </p>
                  <p className="m-0 mt-1 text-xs text-muted">No reliable penalty-award count in this data set.</p>
                </div>
                <div className="bg-card p-4">
                  <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">VAR archive</p>
                  <p className="m-0 mt-1 font-display text-2xl font-bold">
                    {profileData?.varIncidents.length ?? '—'}
                  </p>
                  <p className="m-0 mt-1 text-xs text-muted">Recorded incidents matched to this referee’s fixtures</p>
                </div>
              </div>
            </section>

            <ChartCard title="Officiating statistics" subtitle="Observed match counts; not measures of referee quality or bias.">
              <p className="m-0 text-sm text-muted">
                Card totals are summed only across matches where that card data was present. A referee’s card or penalty
                count depends on match context and does not, by itself, indicate bias.
              </p>
              <p className="m-0 mt-2 text-xs text-muted">
                Referee nationality and penalty-award totals are not supplied by the saved match feed. Portraits are not
                available in this data source.
              </p>
            </ChartCard>

            <ChartCard
              title="Match history"
              subtitle={profileData
                ? `Showing ${profileMatches.length} of ${profileData.matchCount.toLocaleString('en-GB')} finished matches`
                : 'Recent finished matches'}
            >
              {profileData && profileMatches.length === 0 && (
                <p className="m-0 text-sm text-muted">No finished match history is available for this referee.</p>
              )}
              {profileMatches.length > 0 && (
                <>
                  <div className="overflow-x-auto">
                    <table className="m-0 min-w-[680px]">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Fixture / competition</th>
                          <th>Score</th>
                          <th>Yellows</th>
                          <th>Reds</th>
                        </tr>
                      </thead>
                      <tbody>
                        {profileMatches.map((match) => (
                          <tr key={match.id}>
                            <td className="whitespace-nowrap">{formatDate(match.matchDate)}</td>
                            <td>
                              <span className="flex items-center gap-1 font-semibold">
                                <TeamBadge teamName={match.homeTeam.name} size="sm" />
                                {match.homeTeam.name}
                                <span className="px-1 text-muted">v</span>
                                <TeamBadge teamName={match.awayTeam.name} size="sm" />
                                {match.awayTeam.name}
                              </span>
                              <span className="mt-1 block text-xs text-muted">
                                {match.competition.name} · {match.season}
                              </span>
                            </td>
                            <td className="whitespace-nowrap font-display font-bold">
                              {match.homeGoals ?? '—'}–{match.awayGoals ?? '—'}
                            </td>
                            <td>{cardTotal(match.homeYellow, match.awayYellow)}</td>
                            <td>{cardTotal(match.homeRed, match.awayRed)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {profile.isFetchNextPageError && (
                    <p role="alert" className="mb-0 mt-3 text-sm text-red-700">
                      Could not load older matches. {profile.error instanceof Error ? profile.error.message : 'Please try again.'}
                    </p>
                  )}
                  {profile.hasNextPage && (
                    <button
                      type="button"
                      onClick={() => profile.fetchNextPage()}
                      disabled={profile.isFetchingNextPage}
                      className="mt-4 rounded-lg border border-line bg-page px-4 py-2 text-sm font-bold disabled:opacity-60"
                    >
                      {profile.isFetchingNextPage ? 'Loading older matches…' : 'Load older matches'}
                    </button>
                  )}
                </>
              )}
            </ChartCard>

            <ChartCard
              title="Decision Review Studies"
              subtitle="For professional learning: compare interpretations of the Laws of the Game against recorded incidents."
            >
              <div className="rounded-xl border border-accent/50 bg-page p-4">
                <p className="m-0 text-sm font-semibold">Study method</p>
                <ol className="mb-0 mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
                  <li>Identify the relevant law and the reviewable decision category.</li>
                  <li>List what evidence would support each plausible interpretation.</li>
                  <li>Separate the provider’s event label from a verified official explanation.</li>
                </ol>
                <a
                  href={VAR_PROTOCOL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-block text-sm font-bold text-sidebar underline"
                >
                  Read the IFAB VAR Protocol
                </a>
              </div>

              {profileData && profileData.varIncidents.length === 0 && (
                <p className="m-0 mt-4 text-sm text-muted">
                  No recorded VAR incidents are linked to this referee in the current archive. Coverage is incomplete.
                </p>
              )}
              {profileData && profileData.varIncidents.length > 0 && (
                <ul className="m-0 mt-4 list-none space-y-3 p-0">
                  {profileData.varIncidents.map((incident) => (
                    <li key={incident.id} className="rounded-xl border border-line bg-page p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-var/20 px-2.5 py-1 text-xs font-bold">{incident.detail}</span>
                        <span className="text-xs text-muted">
                          {formatDate(incident.fixture.kickoffAt)} · {incident.minute}{incident.extra ? `+${incident.extra}` : ''}&apos;
                        </span>
                      </div>
                      <p className="m-0 mt-2 flex flex-wrap items-center gap-1 text-sm font-semibold">
                        <TeamBadge teamName={incident.fixture.homeTeam} size="sm" />
                        {incident.fixture.homeTeam} v {incident.fixture.awayTeam}
                        <TeamBadge teamName={incident.fixture.awayTeam} size="sm" />
                        {incident.teamName && <span className="text-xs text-muted">· {incident.teamName}</span>}
                      </p>
                      <p className="m-0 mt-2 text-xs text-muted">
                        The archive contains the provider event label only; no footage or verified referee explanation is attached.
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                to="/app/var-room"
                className="mt-4 inline-block rounded-lg bg-chocolate px-4 py-2 text-sm font-bold text-page"
              >
                Open the VAR Room
              </Link>
            </ChartCard>
          </section>
        )}
      </div>

      <p className="m-0 text-xs text-muted">
        Statistics describe events recorded in the available match data only. They are not adjusted for match context
        and should not be used alone to infer bias or performance.
      </p>
    </div>
  )
}
