import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRules } from '../src/core/rules.js';
import { DATA_FILES } from '../src/core/datafiles.js';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROTO_DIR = path.resolve(HERE, '..');
export const DATA_DIR = path.resolve(PROTO_DIR, '..', 'data');

export function loadRules() {
  const data = {};
  for (const n of DATA_FILES) data[n] = JSON.parse(readFileSync(path.join(DATA_DIR, n + '.json'), 'utf8'));
  const extra = JSON.parse(readFileSync(path.join(PROTO_DIR, 'content-extra.json'), 'utf8'));
  return createRules(data, extra);
}
