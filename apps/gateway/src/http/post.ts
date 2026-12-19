import http from 'node:http';
import https from 'node:https';

export type JsonResponse = { status: number; text: string; contentType: string };

export function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>
): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const lib = target.protocol === 'https:' ? https : http;
    const payload = JSON.stringify(body ?? {});
    const request = lib.request(
      target,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          ...headers
        }
      },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 500,
            text,
            contentType: String(response.headers['content-type'] ?? 'application/json')
          })
        );
      }
    );
    request.setTimeout(0);
    request.on('error', reject);
    request.write(payload);
    request.end();
  });
}
