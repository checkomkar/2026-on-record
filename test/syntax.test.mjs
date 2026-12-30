import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/', import.meta.url));
for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')))
  test(`${f} parses`, () => { execFileSync(process.execPath, ['--check', dir + f], { stdio: 'pipe' }); });
