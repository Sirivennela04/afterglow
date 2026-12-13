import { useState } from 'react';
import { api } from './api/client';

export function App() {
  const [status, setStatus] = useState('Ready to check');
  const [checking, setChecking] = useState(false);

  async function checkHealth() {
    setChecking(true);
    setStatus('Checking the API…');
    try {
      const { data } = await api.get<{ status: string }>('/health');
      setStatus(
        data.status === 'ok' ? 'API is healthy.' : 'Unexpected API response.',
      );
    } catch {
      setStatus('API is unavailable.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-8">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Event Ticket Booking
        </h1>
        <p className="mt-3 text-slate-300">
          Use the health check to verify that the frontend can reach the API.
        </p>
        <button
          type="button"
          onClick={checkHealth}
          disabled={checking}
          className="mt-6 rounded-lg bg-sky-300 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300 disabled:opacity-60"
        >
          Check API
        </button>
        <p role="status" className="mt-3 text-sm text-slate-300">
          {status}
        </p>
      </section>
    </main>
  );
}
