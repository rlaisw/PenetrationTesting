import { useEffect, useState } from 'react';
import { api, apiText } from '../api/client';
import RetestPanel from '../components/RetestPanel';
import StatusBanner from '../components/StatusBanner';

type Report = { report_id: string; kind: string; published_at: string };

function hkt(iso: string): string {
  return new Date(iso).toLocaleString('en-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
}

export default function Report() {
  const [reports, setReports] = useState<Report[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const result = await api<{ reports: Report[] }>('/reports');
      setReports(result.reports);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function build() {
    try {
      const scope = await api<{ scope_hash: string }>('/scopes/current');
      await api('/reports/build', {
        method: 'POST',
        body: JSON.stringify({ scope_hash: scope.scope_hash })
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function open(id: string) {
    setSelected(id);
    try {
      setSummary(await apiText(`/reports/${id}/summary`));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section>
      <h2>Reports</h2>
      <button onClick={build}>Build report</button>
      <StatusBanner message={error} />
      <ul>
        {reports.map((report) => (
          <li key={report.report_id}>
            <button onClick={() => open(report.report_id)}>
              {report.kind} — {hkt(report.published_at)}
            </button>
          </li>
        ))}
      </ul>
      {selected && <pre className="summary">{summary}</pre>}
      {selected && <RetestPanel reportId={selected} />}
    </section>
  );
}
