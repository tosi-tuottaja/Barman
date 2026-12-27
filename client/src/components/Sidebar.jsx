import {
  LayoutDashboard,
  CalendarDays,
  Wine,
  CalendarClock,
  PanelsTopLeft,
  Settings,
  ExternalLink,
  Armchair,
} from 'lucide-react'
import { useLanguage } from '../context/useLanguage'

const navigation = [
  {
    label: 'nav.overview',
    items: [
      { label: 'nav.dashboard', path: '/dashboard', icon: LayoutDashboard },
    ],
  },
  {
    label: 'nav.operations',
    items: [
      { label: 'nav.reservations', path: '/reservations', icon: CalendarDays },
      { label: 'nav.floorPlan', path: '/floor-plan', icon: Armchair, module: 'floorPlan' },
      { label: 'nav.menu', path: '/menu', icon: Wine },
      { label: 'nav.events', path: '/events', icon: CalendarClock, module: 'events' },
    ],
  },
  {
    label: 'nav.configuration',
    items: [
      { label: 'nav.website', path: '/website', icon: PanelsTopLeft },
      { label: 'nav.settings', path: '/settings', icon: Settings },
    ],
  },
]

export default function Sidebar({ currentPath, navigate, barName, pendingCount = 0, modules }) {
  const { t } = useLanguage()

  return (
    <aside className="sidebar">
      <div className="venue-card">
        <div className="venue-avatar">{barName?.charAt(0).toUpperCase() || 'B'}</div>

        <div className="venue-info">
          <span className="eyebrow">{t('nav.currentVenue')}</span>
          <strong>{barName || 'YOUR VENUE'}</strong>
          <span className="venue-status">
            <span className="online-indicator" />
            {t('nav.workspaceActive')}
          </span>
        </div>

        <span className="venue-arrow">⌄</span>
      </div>

      <div className="sidebar-navigation">
        {navigation.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-group-title">{t(group.label)}</div>

            {group.items
              .filter(({ module }) => !module || modules?.[module] !== false)
              .map(({ label, path, icon: Icon }) => (
                <button
                  key={path}
                  type="button"
                  className={`nav-item ${currentPath === path ? 'active' : ''}`}
                  onClick={() => navigate(path)}
                >
                  <Icon size={17} strokeWidth={1.8} />
                  <span>{t(label)}</span>
                  {path === '/reservations' && pendingCount > 0 && (
                    <span className="nav-count" aria-label={`${pendingCount} pending reservations`}>
                      {pendingCount}
                    </span>
                  )}
                  {currentPath === path && <span className="nav-active-indicator" />}
                </button>
              ))}
          </div>
        ))}
      </div>

      <div className="sidebar-bottom">
        <div className="system-status">
          <span className="system-status-light" />
          <div>
            <strong>API CONNECTED</strong>
            <span>Live venue data</span>
          </div>
        </div>

        <button
          type="button"
          className="public-site-link"
          onClick={() => navigate('/preview')}
        >
          <ExternalLink size={15} />
          <span>{t('nav.viewWebsite')}</span>
        </button>

        <div className="sidebar-version">
          BARMAN SYSTEMS <span>© 2026</span>
        </div>
      </div>
    </aside>
  )
}