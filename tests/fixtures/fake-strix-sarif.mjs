import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const listIndex = args.indexOf('--target-list');
const listFile = listIndex >= 0 ? args[listIndex + 1] : null;
const targets = listFile ? fs.readFileSync(listFile, 'utf8').split('\n').filter(Boolean) : [];
const runDir = path.join(process.cwd(), 'strix_runs', `run-${Date.now()}`);
fs.mkdirSync(runDir, { recursive: true });
const results = targets.map((target) => ({
  ruleId: 'fake/rule',
  level: 'warning',
  message: { text: `Fake SARIF finding on ${target}` },
  locations: [{ physicalLocation: { artifactLocation: { uri: target } } }]
}));
fs.writeFileSync(
  path.join(runDir, 'findings.sarif'),
  JSON.stringify({ version: '2.1.0', runs: [{ results }] }, null, 2)
);
console.log(`fake strix wrote SARIF ${runDir}`);

process.exitCode = 2;
