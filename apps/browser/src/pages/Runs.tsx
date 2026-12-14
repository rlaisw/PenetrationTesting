import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import StatusBanner from '../components/StatusBanner';

type Run = { phase_run_id: string; phase: string; status: string };

export default function Runs({ scopeHash }: { scopeHash: string }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const result = await api<{ runs: Run[] }>('/runs');
      setRuns(result.runs);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function start(phase: 'recon' | 'scan' | 'verify') {
    setError('');
    try {
      await api(`/runs/${phase}`, {
        method: 'POST',
        body: JSON.stringify({ scope_hash: scopeHash })
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section>
      <h2>Assessment runs</h2>
      <button onClick={() => start('recon')} disabled={!scopeHash}>
        Start recon
      </button>{' '}
      <button onClick={() => start('scan')} disabled={!scopeHash}>
        Start scan
      </button>{' '}
      <button onClick={() => start('verify')} disabled={!scopeHash}>
        Verify
      </button>
      <StatusBanner message={error} />
      <ul>
        {runs.map((run) => (
          <li key={run.phase_run_id}>
            {run.phase}: {run.status}
          </li>
        ))}
      </ul>
    </section>
  );
}
