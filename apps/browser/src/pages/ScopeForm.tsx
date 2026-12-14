import { useState } from 'react';
import { api } from '../api/client';

export default function ScopeForm({
  onApproved
}: {
  onApproved: (scopeHash: string) => void;
}) {
  const [targets, setTargets] = useState('example.test');
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    onApproved('');
    try {
      const result = await api<{ scope: { scope_hash: string } }>('/scopes', {
        method: 'POST',
        body: JSON.stringify({
          targets: targets
            .split(',')
            .map((target) => target.trim())
            .filter(Boolean),
          exclusions: [],
          assessment_types: ['web'],
          allowed_phases: ['recon', 'scan'],
          window: {
            start: new Date().toISOString(),
            end: new Date(Date.now() + 86_400_000).toISOString()
          }
        })
      });
      onApproved(result.scope.scope_hash);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2>Submit scope</h2>
      <label>
        Targets (comma separated)
        <input value={targets} onChange={(event) => setTargets(event.target.value)} />
      </label>
      <button type="submit">Submit and approve</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
