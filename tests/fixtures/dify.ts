import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

export type FakeDify = {
  baseUrl: string;
  lastAuthorization: () => string | undefined;
  close: () => Promise<void>;
};

export async function startFakeDify(): Promise<FakeDify> {
  let authorization: string | undefined;
  const app = express();
  app.use(express.json());
  app.post('/v1/chat-messages', (req, res) => {
    authorization = req.header('authorization');
    res.json({ message: 'fake dify ok', query: req.body?.query ?? '' });
  });
  const server: Server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    lastAuthorization: () => authorization,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}
