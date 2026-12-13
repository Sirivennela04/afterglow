import { useSyncExternalStore } from 'react';
import type { Session } from './types';

const storageKey = 'afterglow.session';
const listeners = new Set<() => void>();

export function expiresAt(token: string) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload)) as { exp?: number };
    return typeof claims.exp === 'number' ? claims.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function readSession(): Session | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(storageKey) ?? 'null',
    ) as Session | null;
    if (
      typeof value?.token !== 'string' ||
      expiresAt(value.token) <= Date.now() ||
      typeof value.user?.name !== 'string' ||
      !['USER', 'ADMIN'].includes(value.user.role)
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

let session = readSession();
export function getSession() {
  return session;
}
function publish(value: Session | null) {
  session = value;
  listeners.forEach((listener) => listener());
}
export function setSession(value: Session | null) {
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value));
    else localStorage.removeItem(storageKey);
  } catch {
    // The current tab can still authenticate if storage is unavailable.
  }
  publish(value);
}
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) publish(readSession());
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}
