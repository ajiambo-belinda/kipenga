import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getJson } from '../lib/api'

type SearchResult = {
  kind: 'team' | 'match' | 'referee' | 'incident'
  id: string
  title: string
  detail: string
  date?: string
  season?: number
}

type NotificationItem = {
  id: string
  kind: 'live' | 'incident' | 'upcoming'
  title: string
  detail: string
  matchId?: number
  incidentId?: number
  season?: number
  kickoffAt: string
}

type StoredValue<T> = { value: T; error: string | null }

const PROFILE_KEY = 'kipenga-guest-profile-v1'
const READ_NOTIFICATIONS_KEY = 'kipenga-read-notifications-v1'

function readProfile(): StoredValue<string> {
  try {
    return { value: localStorage.getItem(PROFILE_KEY)?.trim() || 'Guest', error: null }
  } catch (error) {
    return {
      value: 'Guest',
      error: `Could not read the local profile: ${error instanceof Error ? error.message : 'browser storage is unavailable'}`,
    }
  }
}

function readNotificationIds(): StoredValue<string[]> {
  try {
    const stored = localStorage.getItem(READ_NOTIFICATIONS_KEY)
    if (stored === null) return { value: [], error: null }
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
      return { value: [], error: 'Saved notification preferences have an invalid format.' }
    }
    return { value: parsed, error: null }
  } catch (error) {
    return {
      value: [],
      error: `Could not read notification preferences: ${error instanceof Error ? error.message : 'browser storage is unavailable'}`,
    }
  }
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'G'
}

function localDate(iso: string) {
  const date = new Date(iso)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function searchHref(result: SearchResult) {
  if (result.kind === 'team') return `/app/teams/${encodeURIComponent(result.id)}`
  if (result.kind === 'referee') return `/app/referees?referee=${encodeURIComponent(result.title)}`
  if (result.kind === 'incident') {
    const params = new URLSearchParams({ incidentId: result.id })
    if (result.season !== undefined) params.set('season', String(result.season))
    return `/app/var-room?${params.toString()}`
  }
  const params = new URLSearchParams({
    date: localDate(result.date ?? new Date().toISOString()),
    matchId: result.id,
  })
  return `/app/matches?${params.toString()}`
}

function notificationHref(notification: NotificationItem) {
  if (notification.incidentId !== undefined) {
    const params = new URLSearchParams({
      incidentId: String(notification.incidentId),
      season: String(notification.season ?? ''),
    })
    return `/app/var-room?${params.toString()}`
  }
  const params = new URLSearchParams({
    date: localDate(notification.kickoffAt),
    matchId: String(notification.matchId ?? ''),
  })
  return `/app/matches?${params.toString()}`
}

function notificationDetail(notification: NotificationItem) {
  if (notification.kind !== 'upcoming') return notification.detail
  const kickoff = new Date(notification.kickoffAt).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  return `Kickoff · ${kickoff}`
}

function Icon({ name }: { name: 'search' | 'bell' }) {
  return name === 'search' ? (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  )
}

export default function AppToolbar() {
  const navigate = useNavigate()
  const searchInput = useRef<HTMLInputElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profile, setProfile] = useState(readProfile)
  const [profileDraft, setProfileDraft] = useState(profile.value)
  const [readState, setReadState] = useState(readNotificationIds)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSearchOpen(false)
        setNotificationsOpen(false)
        setProfileOpen(false)
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.focus()
        setSearchOpen(true)
        setNotificationsOpen(false)
        setProfileOpen(false)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !toolbarRef.current?.contains(event.target)) {
        setSearchOpen(false)
        setNotificationsOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [])

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedSearch],
    queryFn: () => getJson<SearchResult[]>(`/api/search?q=${encodeURIComponent(debouncedSearch)}`),
    enabled: searchOpen && debouncedSearch.length >= 2,
    staleTime: 30_000,
  })

  const notificationQuery = useQuery({
    queryKey: ['app-notifications'],
    queryFn: () => getJson<NotificationItem[]>('/api/notifications'),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

  const notifications = notificationQuery.data ?? []
  const readIds = new Set(readState.value)
  const unreadCount = notifications.filter((notification) => !readIds.has(notification.id)).length

  function saveReadIds(ids: string[]) {
    try {
      localStorage.setItem(READ_NOTIFICATIONS_KEY, JSON.stringify(ids))
      setReadState({ value: ids, error: null })
    } catch (error) {
      setReadState({
        value: ids,
        error: `Could not save notification preferences: ${error instanceof Error ? error.message : 'browser storage is unavailable'}`,
      })
    }
  }

  function markRead(id: string) {
    if (!readIds.has(id)) saveReadIds([...readState.value, id])
  }

  function markAllRead() {
    saveReadIds([...new Set([...readState.value, ...notifications.map((item) => item.id)])])
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = profileDraft.trim().slice(0, 40) || 'Guest'
    try {
      localStorage.setItem(PROFILE_KEY, name)
      setProfile({ value: name, error: null })
      setProfileDraft(name)
    } catch (error) {
      setProfile({ ...profile, error: `Could not save the local profile: ${error instanceof Error ? error.message : 'browser storage is unavailable'}` })
    }
  }

  return (
    <div ref={toolbarRef} className="sticky top-0 z-30 border-b border-line bg-card/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="global-search" className="sr-only">Search Kipenga</label>
          <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted">
            <Icon name="search" />
          </span>
          <input
            ref={searchInput}
            id="global-search"
            type="search"
            value={search}
            onFocus={() => {
              setSearchOpen(true)
              setNotificationsOpen(false)
              setProfileOpen(false)
            }}
            onChange={(event) => {
              setSearch(event.target.value)
              setSearchOpen(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSearchOpen(false)
              if (event.key === 'Enter' && searchQuery.data?.[0]) {
                event.preventDefault()
                navigate(searchHref(searchQuery.data[0]))
                setSearchOpen(false)
                setSearch('')
              }
            }}
            placeholder="Search teams, matches, referees…"
            maxLength={80}
            aria-expanded={searchOpen}
            aria-controls="global-search-results"
            className="w-full rounded-xl border border-line bg-page py-2.5 pl-10 pr-16 text-sm"
          />
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-card px-1.5 py-0.5 text-[10px] text-muted sm:block">
            Ctrl K
          </kbd>

          {searchOpen && (
            <div
              id="global-search-results"
              className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-card p-2 shadow-xl"
            >
              {debouncedSearch.length < 2 ? (
                <p className="m-0 p-3 text-sm text-muted">
                  Search saved teams, matches, referees and recorded VAR events.
                </p>
              ) : searchQuery.isLoading ? (
                <p className="m-0 p-3 text-sm text-muted">Searching Kipenga…</p>
              ) : searchQuery.error ? (
                <p role="alert" className="m-0 p-3 text-sm text-red-700">
                  Search failed. {searchQuery.error instanceof Error ? searchQuery.error.message : 'Please try again.'}
                </p>
              ) : searchQuery.data?.length ? (
                <ul className="m-0 list-none p-0">
                  {searchQuery.data.map((result) => (
                    <li key={`${result.kind}-${result.id}`}>
                      <Link
                        to={searchHref(result)}
                        onClick={() => {
                          setSearchOpen(false)
                          setSearch('')
                        }}
                        className="block rounded-lg px-3 py-2.5 hover:bg-page focus-visible:bg-page"
                      >
                        <span className="block text-sm font-semibold text-ink">{result.title}</span>
                        <span className="mt-0.5 block text-xs text-muted">{result.detail}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 p-3 text-sm text-muted">No saved Kipenga records match that search.</p>
              )}
            </div>
          )}
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            aria-label={`Notifications, ${unreadCount} unread`}
            aria-expanded={notificationsOpen}
            onClick={() => {
              setNotificationsOpen((open) => !open)
              setProfileOpen(false)
              setSearchOpen(false)
            }}
            className="relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-ink hover:bg-page"
          >
            <Icon name="bell" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-sidebar">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          {notificationsOpen && (
            <section aria-label="Notifications" className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-card p-3 shadow-xl">
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <h2 className="m-0 text-base">Notifications</h2>
                {unreadCount > 0 && (
                  <button type="button" onClick={markAllRead} className="text-xs font-semibold text-sidebar underline">
                    Mark all read
                  </button>
                )}
              </div>
              {notificationQuery.isLoading && <p className="m-0 py-4 text-sm text-muted">Checking match updates…</p>}
              {notificationQuery.error && (
                <p role="alert" className="m-0 py-3 text-sm text-red-700">
                  Could not load notifications. {notificationQuery.error instanceof Error ? notificationQuery.error.message : 'Please try again.'}
                </p>
              )}
              {!notificationQuery.isLoading && !notificationQuery.error && notifications.length === 0 && (
                <p className="m-0 py-4 text-sm text-muted">You&apos;re all caught up. No live matches, nearby kickoffs or recent recorded VAR events.</p>
              )}
              <ul className="m-0 max-h-80 list-none space-y-1 overflow-y-auto p-0">
                {notifications.map((notification) => (
                  <li key={notification.id}>
                    <Link
                      to={notificationHref(notification)}
                      onClick={() => {
                        markRead(notification.id)
                        setNotificationsOpen(false)
                      }}
                      className={`block rounded-lg px-3 py-2.5 hover:bg-page ${readIds.has(notification.id) ? 'opacity-65' : 'bg-page/60'}`}
                    >
                      <span className="block text-sm font-semibold">{notification.title}</span>
                      <span className="mt-0.5 block text-xs text-muted">{notificationDetail(notification)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {readState.error && <p role="alert" className="mb-0 mt-2 text-xs text-red-700">{readState.error}</p>}
            </section>
          )}
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            aria-label={`Open local profile for ${profile.value}`}
            aria-expanded={profileOpen}
            onClick={() => {
              setProfileOpen((open) => !open)
              setProfileDraft(profile.value)
              setNotificationsOpen(false)
              setSearchOpen(false)
            }}
            className="flex h-10 items-center gap-2 rounded-xl border border-line bg-card px-2 text-ink hover:bg-page sm:px-3"
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-sidebar text-xs font-bold text-on-dark">
              {initials(profile.value)}
            </span>
            <span className="hidden max-w-28 truncate text-sm font-semibold sm:block">{profile.value}</span>
          </button>
          {profileOpen && (
            <section aria-label="Local profile" className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-card p-4 shadow-xl">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-muted">Guest profile</p>
              <p className="mb-3 mt-1 text-xs text-muted">This name is saved only in this browser. No account is created.</p>
              <form onSubmit={saveProfile} className="space-y-2">
                <label htmlFor="profile-display-name" className="block text-xs font-semibold">Display name</label>
                <input
                  id="profile-display-name"
                  value={profileDraft}
                  onChange={(event) => setProfileDraft(event.target.value)}
                  maxLength={40}
                  className="w-full"
                />
                <button type="submit" className="w-full rounded-lg bg-chocolate px-3 py-2 text-sm font-bold text-page">
                  Save profile
                </button>
              </form>
              {profile.error && <p role="alert" className="mb-0 mt-2 text-xs text-red-700">{profile.error}</p>}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
