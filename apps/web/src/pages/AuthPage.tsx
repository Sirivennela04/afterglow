import { ArrowRight, Ticket } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { login, register } from '../api/requests';
import { setSession, useSession } from '../api/session';
import { Field, Notice, useAction } from '../shared/ui';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { run, error, busy } = useAction();
  const registering = mode === 'register';
  const state = location.state as {
    email?: string;
    registered?: boolean;
    from?: string;
  } | null;
  if (session) {
    return (
      <Navigate
        to={
          state?.from || (session.user.role === 'ADMIN' ? '/admin' : '/events')
        }
        replace
      />
    );
  }

  return (
    <main className="auth-layout">
      <div className="auth-image" aria-hidden="true">
        <div className="brand auth-brand">
          <Ticket size={22} /> Afterglow
        </div>
      </div>
      <div className="auth-body">
        <div className="auth-card">
          <div className="brand auth-mobile">
            <Ticket size={22} /> Afterglow
          </div>
          <h1>{registering ? 'Create your account' : 'Sign in'}</h1>
          <p className="muted">
            {registering
              ? 'Create an account to book tickets and manage your reservations.'
              : 'Sign in to browse events and manage your tickets.'}
          </p>
          {state?.registered && (
            <Notice>Account created. Sign in to continue.</Notice>
          )}
          {error && <Notice error>{error}</Notice>}
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const input = {
                email: String(form.get('email')).trim(),
                password: String(form.get('password')),
              };
              void run(async () => {
                if (registering) {
                  await register({
                    ...input,
                    name: String(form.get('name')).trim(),
                  });
                  navigate('/login', {
                    state: {
                      email: input.email,
                      registered: true,
                      from: state?.from,
                    },
                  });
                } else {
                  setSession(await login(input));
                }
              });
            }}
          >
            {registering && (
              <Field label="Name">
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                />
              </Field>
            )}
            <Field label="Email">
              <input
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={state?.email}
                required
              />
            </Field>
            <Field label="Password">
              <input
                name="password"
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 8 : undefined}
                required
              />
            </Field>
            <button className="button primary mt-1" disabled={busy}>
              {busy
                ? 'Please wait…'
                : registering
                  ? 'Create account'
                  : 'Sign in'}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {registering ? 'Already have an account?' : 'New to Afterglow?'}{' '}
            <Link
              to={registering ? '/login' : '/register'}
              state={{ from: state?.from }}
            >
              {registering ? 'Sign in' : 'Create account'}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
