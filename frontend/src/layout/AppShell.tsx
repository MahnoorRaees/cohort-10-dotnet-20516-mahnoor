import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { Avatar } from '../components/Avatar';
import { Brand } from '../components/Brand';
import { Icon, type IconName } from '../components/Icon';
import { ThemeButton } from '../components/ThemeButton';
import { LiveBadge } from '../realtime/LiveBadge';
import { useLiveUpdates } from '../realtime/useLiveUpdates';
import './shell.css';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

export function AppShell() {
  const { user, isAdmin, signOut } = useAuth();
  const location = useLocation();
  const live = useLiveUpdates(user?.id);
  if (!user) return null;

  const nav: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: 'grid' },
    { to: '/tasks', label: 'Tasks', icon: 'list' },
    { to: '/profile', label: 'Profile', icon: 'user' },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: 'shield' as const }] : []),
  ];
  const current = nav.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
  );

  const links = (showLabels: boolean) =>
    nav.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        className="nav-link"
        aria-label={showLabels ? undefined : item.label}
      >
        <Icon name={item.icon} />
        {showLabels ? <span className="nav-label">{item.label}</span> : null}
      </NavLink>
    ));

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar glass" aria-label="Main">
        <div className="sidebar-brand">
          <Brand />
        </div>
        <nav className="sidebar-nav">{links(true)}</nav>
        <div className="grow" />
        <button type="button" className="nav-link danger" onClick={() => signOut('manual')}>
          <Icon name="logout" />
          <span className="nav-label">Log out</span>
        </button>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <p className="crumb">
            Taskora · <b>{current?.label ?? 'Page'}</b>
          </p>
          <div className="grow" />
          <LiveBadge status={live} />
          <ThemeButton />
          <NavLink to="/profile" className="me" aria-label={`Your profile, ${user.fullName}`}>
            <Avatar id={user.id} name={user.fullName} size={42} />
            <span className="me-text">
              <b>{user.fullName}</b>
              <span>{isAdmin ? 'Admin · sees every task' : 'User · own and assigned tasks'}</span>
            </span>
          </NavLink>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      <nav className="mobilebar glass" aria-label="Main">
        {links(false)}
        <button
          type="button"
          className="nav-link danger"
          onClick={() => signOut('manual')}
          aria-label="Log out"
        >
          <Icon name="logout" />
        </button>
      </nav>
    </div>
  );
}
