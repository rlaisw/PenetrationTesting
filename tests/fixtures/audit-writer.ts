import { newId } from '@pt/contracts';
import { appendAudit, ensureWorkspace } from '@pt/store';

const [root, slug, countRaw] = process.argv.slice(2);
const count = Number(countRaw ?? '0');
if (!root || !slug || !count) {
  console.error('usage: audit-writer <dataRoot> <slug> <count>');
  process.exit(2);
}
ensureWorkspace(root, slug);
for (let index = 0; index < count; index += 1) {
  appendAudit(root, slug, {
    correlation_id: newId(),
    timestamp: new Date().toISOString(),
    slug,
    actor: 'concurrency-test',
    action: 'test.append',
    phase: null,
    input_hash: null,
    decision: 'allow',
    reason: ''
  });
}
