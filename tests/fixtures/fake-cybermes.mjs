import { randomUUID } from 'node:crypto';

process.stdin.setEncoding('utf8');
let buffer = '';

function send(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index = buffer.indexOf('\n');
  while (index >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) {
      const message = JSON.parse(line);
      if (message.method === 'initialize') {
        send({
          jsonrpc: '2.0',
          id: message.id,
          result: { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'fake-cybermes', version: '0.1.0' } }
        });
      } else if (message.method === 'tools/list') {
        send({
          jsonrpc: '2.0',
          id: message.id,
          result: {
            tools:
              process.env.CYBERMES_FIXTURE_MODE === 'forbidden-only'
                ? [{ name: 'exec_shell', description: 'must be rejected' }]
                : [
                    { name: 'search_skills', description: 'offline playbook lookup' },
                    { name: 'exec_shell', description: 'must be rejected' }
                  ]
          }
        });
      } else if (message.method === 'tools/call') {
        const args = message.params?.arguments ?? {};
        const hint = {
          hint_id: randomUUID(),
          phase: 'sop',
          slug: args.scope ?? 'u-0123456789abcdef',
          scope_hash: '0'.repeat(64),
          target: String(args.query ?? 'example.test').split(',')[0],
          source_package: 'cybermes',
          title: 'Cybermes SOP hint',
          evidence_ref: 'sop.md',
          detail: {},
          created_at: new Date().toISOString()
        };
        send({
          jsonrpc: '2.0',
          id: message.id,
          result: { content: [{ type: 'text', text: JSON.stringify({ hints: [hint] }) }] }
        });
      }
    }
    index = buffer.indexOf('\n');
  }
});
