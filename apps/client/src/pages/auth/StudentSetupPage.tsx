import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiRequest } from '../../lib/apiClient';

export function StudentSetupPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError('');
    if (password.length < 8) { setError('Use at least 8 characters for your password.'); return; }
    if (password !== confirm) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      await apiRequest<void>('/api/auth/accept-student-invitation', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : 'This setup link could not be used.'); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
    <Card className="w-full space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Set up your student account</h1>
      {done ? <><p role="status" className="text-sm text-emerald-700">Password saved. You can now sign in to Forge LMS.</p><Link className="text-sm font-medium text-blue-600" to="/login">Go to sign in</Link></> : !token ? <p role="alert" className="text-sm text-red-700">This setup link is missing its token. Ask your Course Admin for a new invitation.</p> : <form className="space-y-3" onSubmit={(event) => void submit(event)}>
        <label className="block text-sm text-slate-700">Password<input type="password" autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 p-2" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></label>
        <label className="block text-sm text-slate-700">Confirm password<input type="password" autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 p-2" value={confirm} onChange={(event) => setConfirm(event.target.value)} required minLength={8} /></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</Button>
      </form>}
    </Card>
  </main>;
}
