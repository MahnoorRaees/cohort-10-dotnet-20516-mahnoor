import { Link, NavLink, Outlet } from 'react-router';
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
  const live = useLiveUpdates(user?.id);
  if (!user) return null;

  const nav: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: 'grid' },
    { to: '/tasks', label: 'Tasks', icon: 'list' },
    { to: '/profile', label: 'Profile', icon: 'user' },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: 'shield' as const }] : []),
  ];

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <Link to="/" className="home" aria-label="Taskora, go to the dashboard">
          <Brand />
        </Link>
        <nav className="topnav" aria-label="Main">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className="nav-link">
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="grow" />
        <LiveBadge status={live} />
        <ThemeButton />
        <NavLink to="/profile" className="me" aria-label={`Your profile, ${user.fullName}`}>
          <Avatar id={user.id} name={user.fullName} size={40} />
          <span className="me-text">
            <b>{user.fullName}</b>
            <span>{user.role}</span>
          </span>
        </NavLink>
        <button
          type="button"
          className="icon-btn log-out"
          onClick={() => signOut('manual')}
          aria-label="Log out"
          title="Log out"
        >
          <Icon name="logout" />
        </button>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>

      <nav className="mobilebar" aria-label="Main, at the bottom">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className="nav-link"
            aria-label={item.label}
          >
            <Icon name={item.icon} />
          </NavLink>
        ))}
        <button type="button" className="nav-link" onClick={() => signOut('manual')} aria-label="Log out">
          <Icon name="logout" />
        </button>
      </nav>
    </div>
  );
}
