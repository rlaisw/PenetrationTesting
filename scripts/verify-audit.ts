#!/usr/bin/env tsx
import { verifyAuditFile } from '@pt/store';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: npm run verify:audit -- <audit.jsonl> [more...]');
  process.exit(2);
}

let failed = false;
for (const file of files) {
  const result = verifyAuditFile(file);
  if (result.ok) {
    console.log(`OK ${file} (${result.entries} entries)`);
  } else {
    failed = true;
    console.error(`FAIL ${file}`);
    for (const error of result.errors) console.error(`  ${error}`);
  }
}
process.exit(failed ? 1 : 0);
