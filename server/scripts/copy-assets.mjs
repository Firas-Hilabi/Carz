import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const from = resolve(here, '../src/db/schema.sql');
const to = resolve(here, '../dist/schema.sql');

await mkdir(dirname(to), { recursive: true });
await copyFile(from, to);
process.stdout.write(`copied schema.sql -> ${to}\n`);
