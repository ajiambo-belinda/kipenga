import { Link, NavLink, Outlet } from 'react-router-dom'
import Logo from '../components/Logo'
import AppToolbar from '../components/AppToolbar'
import { TeamLogoProvider } from '../components/TeamBadge'

const items = [
  { number: '01', to: '/app', label: 'Overview', description: 'Your football dashboard', end: true },
  {
    number: '02',
    to: '/app/matches',
    label: 'Matches',
    description: 'Live, upcoming and completed matches',
    end: false,
  },
  {
    number: '03',
    to: '/app/teams',
    label: 'Teams & Players',
    description: 'Clubs, squads and player profiles',
    end: false,
  },
  {
    number: '04',
    to: '/app/analysis',
    label: 'Match Analysis',
    description: 'Statistics, tactics and AI insights',
    end: false,
  },
  {
    number: '05',
    to: '/app/var-room',
    label: 'VAR Room',
    description: 'Recorded incidents and simulated reviews',
    end: false,
  },
  {
    number: '06',
    to: '/app/referees',
    label: 'Referees',
    description: 'Profiles and officiating analysis',
    end: false,
  },
  {
    number: '07',
    to: '/app/fan-jury',
    label: 'Fan Jury',
    description: 'Community voting and decision comparison',
    end: false,
  },
  {
    number: '08',
    to: '/app/ask',
    label: 'Ask Kipenga',
    description: 'AI football assistant',
    end: false,
  },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-start gap-3 rounded-xl px-3 py-3 transition-colors ${
    isActive
      ? 'bg-white/10 text-on-dark'
      : 'text-on-dark/70 hover:bg-white/5 hover:text-on-dark'
  }`

export default function DashboardLayout() {
  return (
    <div className="flex min-h-screen bg-page text-ink">
      <aside className="hidden w-72 shrink-0 flex-col bg-sidebar p-5 text-on-dark md:flex">
        <Link to="/" aria-label="Kipenga home" className="mb-8 px-2">
          <Logo tone="onDark" />
        </Link>

        <nav aria-label="Main navigation" className="flex flex-col gap-1">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              <span className="mt-0.5 text-xs font-bold tracking-wider text-live/80">
                {item.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                  {item.label}
                </span>
                <span className="mt-0.5 block text-xs leading-4 text-on-dark/50">
                  {item.description}
                </span>
              </span>
            </NavLink>
          ))}
        </nav>

        <Link to="/" className="mt-auto px-4 py-2 text-sm text-on-dark/60 hover:text-on-dark">
          ← Back to site
        </Link>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-col gap-3 bg-sidebar px-5 py-3 text-on-dark md:hidden">
          <Link to="/" aria-label="Kipenga home">
            <Logo size={28} tone="onDark" />
          </Link>
          <nav aria-label="Main navigation" className="flex gap-2 overflow-x-auto pb-1">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-w-48 shrink-0 gap-2 rounded-lg px-3 py-2 ${
                    isActive
                      ? 'bg-white/10 text-on-dark'
                      : 'text-on-dark/70 hover:bg-white/5 hover:text-on-dark'
                  }`
                }
              >
                <span className="mt-0.5 text-xs font-bold tracking-wider text-live/80">
                  {item.number}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className="block whitespace-normal text-xs leading-4 text-on-dark/50">
                    {item.description}
                  </span>
                </span>
              </NavLink>
            ))}
          </nav>
        </header>

        <AppToolbar />

        <main className="flex-1 p-6 md:p-8">
          <TeamLogoProvider>
            <Outlet />
          </TeamLogoProvider>
        </main>
      </div>
    </div>
  )
}