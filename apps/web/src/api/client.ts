import axios from 'axios';
import { getSession, setSession } from './session';

export const api = axios.create({ baseURL: '/api', timeout: 10_000 });

api.interceptors.request.use((config) => {
  const session = getSession();
  if (session && !config.url?.startsWith('/auth/')) {
    config.headers.set('Authorization', `Bearer ${session.token}`);
  }
  return config;
});

api.interceptors.response.use(undefined, (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) {
    const session = getSession();
    if (
      session &&
      error.config?.headers.get('Authorization') === `Bearer ${session.token}`
    ) {
      setSession(null);
    }
  }
  return Promise.reject(error);
});

export function apiMessage(error: unknown) {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return (
      error.response?.data?.error?.message ||
      (error.response
        ? 'The request could not be completed. Please try again.'
        : 'The service could not be reached. Please try again.')
    );
  }
  return 'Something went wrong. Please try again.';
}
