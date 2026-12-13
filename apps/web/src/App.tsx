import { CalendarDays, LayoutDashboard, LogOut, Ticket } from 'lucide-react';
import { useEffect } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { expiresAt, getSession, setSession, useSession } from './api/session';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { BookingsPage } from './pages/BookingsPage';
import { EventsPage } from './pages/EventsPage';

function ProtectedLayout() {
  const session = useSession();
  const location = useLocation();
  if (!session)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-nav">
          <Link className="brand" to="/events">
            <span className="brand-mark">
              <Ticket size={21} />
            </span>
            Afterglow
          </Link>
          <nav aria-label="Main navigation">
            <NavLink to="/events">
              <CalendarDays size={16} /> Events
            </NavLink>
            <NavLink to="/bookings">
              <Ticket size={16} /> My bookings
            </NavLink>
            {session.user.role === 'ADMIN' && (
              <NavLink to="/admin">
                <LayoutDashboard size={16} /> Admin
              </NavLink>
            )}
          </nav>
          <div className="account">
            <span className="account-name" title={session.user.name}>
              {session.user.name}
            </span>
            <button
              className="button secondary logout"
              onClick={() => setSession(null)}
              aria-label="Log out"
            >
              <LogOut size={17} />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </header>
      <main className="site-main" id="main-content">
        <Outlet />
      </main>
      <footer className="site-footer">
        <span>Afterglow</span>
        <Link to="/events">Explore events</Link>
      </footer>
    </>
  );
}

function AdminRoute() {
  const session = useSession();
  if (session?.user.role === 'ADMIN') return <AdminPage />;
  return (
    <section className="section page-section">
      <div className="empty">
        <h1>Admin access required</h1>
        <Link className="button primary" to="/events">
          Back to events
        </Link>
      </div>
    </section>
  );
}

export function App() {
  const session = useSession();
  useEffect(() => {
    if (!session) return;
    const token = session.token;
    const timer = window.setTimeout(
      () => {
        if (getSession()?.token === token) setSession(null);
      },
      Math.max(0, expiresAt(token) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [session]);
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route
          path="/register"
          element={<AuthPage key="register" mode="register" />}
        />
        <Route element={<ProtectedLayout />}>
          <Route path="/events" element={<EventsPage />} />
          <Route path="/bookings" element={<BookingsPage />} />
          <Route path="/admin" element={<AdminRoute />} />
        </Route>
        <Route path="*" element={<Navigate to="/events" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
