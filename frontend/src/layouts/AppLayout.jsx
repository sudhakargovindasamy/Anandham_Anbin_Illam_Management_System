import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { AnbinIllamLogo } from '../components/FoodIllustrations'
import { Icon } from '../components/Icons'
import { NotificationDrawer } from '../components/NotificationDrawer'
import { ThemeToggle } from '../components/ThemeToggle'

export function AppLayout() {
  const { user, isAdmin, unreadCount, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false)
  const navigate = useNavigate()

  const closeSidebar = () => setSidebarOpen(false)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const navGroups = [
    {
      label: 'Operations',
      items: [
        { to: '/', label: 'Dashboard', icon: 'home', end: true },
        { to: '/cooking', label: 'Cooking Schedule', icon: 'cooking' },
        { to: '/cleaning', label: 'Cleaning Schedule', icon: 'cleaning' },
        { to: '/food', label: 'Daily Food', icon: 'food' },
        { to: '/billing', label: 'Billing', icon: 'receipt' },
      ],
    },
    ...(isAdmin
      ? [
          {
            label: 'Administration',
            items: [{ to: '/members', label: 'Members', icon: 'members' }],
          },
        ]
      : []),
    {
      label: 'Activity & Account',
      items: [
        { to: '/history', label: 'History', icon: 'history' },
        { to: '/profile', label: 'Profile', icon: 'user' },
      ],
    },
  ]

  const mobileTabs = [
    { to: '/', label: 'Home', icon: 'home', end: true },
    { to: '/cooking', label: 'Cooking', icon: 'cooking' },
    { to: '/cleaning', label: 'Cleaning', icon: 'cleaning' },
    { to: '/food', label: 'Food', icon: 'food' },
    { to: '/profile', label: 'Profile', isProfile: true },
  ]

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={closeSidebar}
        aria-hidden="true"
      />

      <aside
        id="app-sidebar"
        className={`sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-label="Main navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <AnbinIllamLogo size={28} />
          </div>
          <div>
            <div className="brand-name">Anbin Illam</div>
            <div className="brand-sub">Hostel Community Hub</div>
            <span className="brand-role-pill">
              {isAdmin ? 'Admin Console' : 'Member Portal'}
            </span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="nav-section-label">{group.label}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeSidebar}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-link-main">
                    <Icon name={item.icon} size={19} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== null && item.badge !== undefined && (
                    <Badge tone="warning">{item.badge}</Badge>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink
            to="/profile"
            onClick={closeSidebar}
            className="user-summary"
            title="Open profile and upload photo"
          >
            <MemberAvatar
              name={user?.fullName || user?.username}
              src={user?.profilePhoto}
              tone={isAdmin ? 'cooking' : 'neutral'}
              size={38}
            />
            <div style={{ minWidth: 0 }}>
              <div className="user-summary-name">{user?.fullName || user?.username}</div>
              <div className="user-summary-role">
                {user?.role === 'ADMIN' ? 'Hostel Admin' : `Member · ${user?.memberCode || user?.username}`}
              </div>
            </div>
          </NavLink>
          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={handleLogout}
            title="Sign Out"
            aria-label="Sign Out"
          >
            <Icon name="logout" size={17} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="desktop-topbar" aria-label="Desktop top bar">
          <ThemeToggle compact className="desktop-topbar-pill" />
          <button
            type="button"
            className={`desktop-bell-btn ${notifDrawerOpen ? 'active' : ''}`}
            onClick={() => setNotifDrawerOpen(true)}
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            aria-expanded={notifDrawerOpen}
            title="Notifications"
          >
            <Icon name="bell" size={18} />
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="desktop-bell-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
            )}
          </button>
        </header>

        <header className="mobile-topbar">
          <div className="row-wrap" style={{ gap: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={sidebarOpen}
              aria-controls="app-sidebar"
            >
              <Icon name={sidebarOpen ? 'close' : 'menu'} size={20} />
            </button>
            <span
              className="row-wrap"
              style={{
                gap: '0.45rem',
                fontWeight: 800,
                fontSize: '1.05rem',
                letterSpacing: '-0.025em',
                color: 'var(--color-text-primary)',
              }}
            >
              <AnbinIllamLogo size={22} />
              <span>Anbin Illam</span>
            </span>
          </div>
          <div className="row-wrap" style={{ gap: '0.45rem' }}>
            <ThemeToggle compact className="topbar-icon-btn" />
            <button
              type="button"
              className={`topbar-icon-btn ${notifDrawerOpen ? 'active' : ''}`}
              onClick={() => setNotifDrawerOpen(true)}
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              aria-expanded={notifDrawerOpen}
              title="Notifications"
            >
              <Icon name="bell" size={19} />
              {unreadCount > 0 && (
                <span className="topbar-bell-count">{unreadCount > 9 ? '9+' : unreadCount}</span>
              )}
            </button>
            <Badge tone={isAdmin ? 'info' : 'neutral'}>{user?.role}</Badge>
          </div>
        </header>

        <header className="phone-topbar" aria-label="Mobile top bar">
          <NavLink to="/" className="phone-topbar-brand">
            <span className="phone-brand-mark" aria-hidden="true">
              <AnbinIllamLogo size={22} />
            </span>
            <span className="phone-brand-text">
              <span className="phone-brand-title">Anbin Illam</span>
            </span>
          </NavLink>
          <div className="phone-topbar-actions">
            <ThemeToggle compact className="phone-icon-btn" />
            <NavLink
              to="/billing"
              className={({ isActive }) => `phone-icon-btn ${isActive ? 'active' : ''}`}
              aria-label="Billing & Receipts"
              title="Billing & Receipts"
            >
              <Icon name="receipt" size={20} />
            </NavLink>
            <NavLink
              to="/history"
              className={({ isActive }) => `phone-icon-btn ${isActive ? 'active' : ''}`}
              aria-label="Assignment History"
              title="Assignment History"
            >
              <Icon name="history" size={20} />
            </NavLink>
            {isAdmin && (
              <NavLink
                to="/members"
                className={({ isActive }) => `phone-icon-btn ${isActive ? 'active' : ''}`}
                aria-label="Members Directory"
                title="Members Directory"
              >
                <Icon name="members" size={20} />
              </NavLink>
            )}
            <button
              type="button"
              className={`phone-icon-btn ${notifDrawerOpen ? 'active' : ''}`}
              onClick={() => setNotifDrawerOpen(true)}
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              aria-expanded={notifDrawerOpen}
              title="Notifications"
            >
              <Icon name="bell" size={20} />
              {unreadCount > 0 && (
                <span className="phone-bell-count">{unreadCount > 9 ? '9+' : unreadCount}</span>
              )}
            </button>
          </div>
        </header>

        <main id="main-content" className="main-content" tabIndex={-1}>
          <Outlet context={{ openNotifications: () => setNotifDrawerOpen(true) }} />
        </main>

        <nav className="phone-bottom-nav" aria-label="Mobile primary navigation">
          {mobileTabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => `phone-bottom-link ${isActive ? 'active' : ''}`}
              aria-label={tab.label}
            >
              {tab.isProfile ? (
                <span className="phone-bottom-avatar-ring">
                  <MemberAvatar
                    name={user?.fullName || user?.username}
                    src={user?.profilePhoto}
                    tone={isAdmin ? 'cooking' : 'neutral'}
                    size={24}
                  />
                </span>
              ) : (
                <span className="phone-bottom-icon">
                  <Icon name={tab.icon} size={21} />
                </span>
              )}
              <span className="phone-bottom-label">{tab.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <NotificationDrawer
        open={notifDrawerOpen}
        onClose={() => setNotifDrawerOpen(false)}
      />
    </div>
  )
}
