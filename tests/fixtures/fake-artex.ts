import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type FakeArtexMode =
  | 'success'
  | 'failed'
  | 'cannot-confirm'
  | 'malformed-findings'
  | 'malformed-task'
  | 'stall-once'
  | 'pending'
  | 'pending-unmet';
export type FakeArtex = {
  baseUrl: string;
  lastBody: () => unknown;
  lastControl: () => unknown;
  close: () => Promise<void>;
};

export async function startFakeArtex(mode: FakeArtexMode = 'success'): Promise<FakeArtex> {
  let lastBody: unknown = null;
  let lastControl: unknown = null;
  let resumed = false;
  const token = 'token';
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/api/auth/login') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ token }));
        return;
      }
      if (req.headers.authorization !== `Bearer ${token}`) {
        res.writeHead(401).end();
        return;
      }
      if (req.method === 'GET' && req.url === '/api/companies') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify([]));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/companies') {
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 1, name: JSON.parse(data || '{}').name }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/tasks') {
        lastBody = JSON.parse(data || '{}');
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 1, status: 'queued' }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/tasks/1/control') {
        lastControl = JSON.parse(data || '{}');
        resumed = true;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: '1', paused: false }));
        return;
      }
      if (req.url === '/api/tasks/1') {
        res.writeHead(200, { 'content-type': 'application/json' });
        if (mode === 'malformed-task') {
          res.end('not json');
          return;
        }
        const stalled = mode === 'stall-once' && !resumed;
        res.end(
          JSON.stringify({
            id: 1,
            status: stalled
              ? 'running'
              : ['success', 'cannot-confirm', 'malformed-findings', 'stall-once', 'pending', 'pending-unmet'].includes(mode)
                ? 'done'
                : 'failed',
            goals_met: mode === 'pending-unmet' ? 0 : 2,
            goals_total: 2,
            in_flight: stalled ? 0 : 1,
            tokens: { input_tokens: stalled ? 100 : 200 }
          })
        );
        return;
      }
      if (req.url?.startsWith('/api/exploration/findings')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        if (mode === 'malformed-findings') {
          res.end(JSON.stringify({ findings: 'not-an-array' }));
          return;
        }
        res.end(
          JSON.stringify([
            {
              name: 'Verified',
              vulnclass: 'sqli',
              summary: 'Confirmed issue',
              severity: 'high',
              status: mode === 'cannot-confirm' ? 'cannot-confirm' : mode === 'pending' || mode === 'pending-unmet' ? 'pending' : 'confirmed',
              assets: [{ label: 'example.test' }]
            }
          ])
        );
        return;
      }
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    lastBody: () => lastBody,
    lastControl: () => lastControl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}
