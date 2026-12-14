import fs from 'node:fs';
import path from 'node:path';
import { compileFromFile } from 'json-schema-to-typescript';

const dir = new URL('../schemas/', import.meta.url).pathname;
const out = new URL('../src/types.ts', import.meta.url).pathname;

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.schema.json')).sort();
let all = '/* Generated from packages/contracts/schemas. Do not edit by hand. */\n';
for (const file of files) {
  const chunks = await compileFromFile(path.join(dir, file), {
    bannerComment: '',
    additionalProperties: false
  });
  all += chunks + '\n';
}
fs.writeFileSync(out, all);
console.log(`generated ${files.length} schema types into ${out}`);
