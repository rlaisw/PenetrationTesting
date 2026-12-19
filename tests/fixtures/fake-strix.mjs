import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const listIndex = args.indexOf('--target-list');
const listFile = listIndex >= 0 ? args[listIndex + 1] : null;
const targets = listFile ? fs.readFileSync(listFile, 'utf8').split('\n').filter(Boolean) : [];
const runDir = path.join(process.cwd(), 'strix_runs', `run-${Date.now()}`);
fs.mkdirSync(runDir, { recursive: true });
const vulnerabilities = targets.map((target) => ({
  title: `Fake finding on ${target}`,
  description: 'fake Strix finding',
  severity: 'medium',
  target,
  evidence: 'fake.json'
}));
fs.writeFileSync(
  path.join(runDir, 'vulnerabilities.json'),
  JSON.stringify({ vulnerabilities }, null, 2)
);
console.log(`fake strix wrote ${runDir}`);
