import { useState } from 'react';
import { api } from '../api/client';

export default function RetestPanel({ reportId }: { reportId: string }) {
  const [status, setStatus] = useState('');

  async function requestRetest() {
    try {
      await api(`/reports/${reportId}/retest`, { method: 'POST' });
      setStatus('Retest requested with a fresh approval.');
    } catch (err) {
      setStatus(`Retest denied: ${(err as Error).message}`);
    }
  }

  return (
    <div>
      <button onClick={requestRetest}>Request retest</button>
      {status && <p>{status}</p>}
    </div>
  );
}
