import { closePool, createPool, pingDatabase } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { config } from '../src/config.js';

createPool();

if (!(await pingDatabase())) {
  process.stderr.write(
    `Cannot reach MySQL at ${config.MYSQL_HOST}:${config.MYSQL_PORT} as "${config.MYSQL_USER}".\n` +
      'Check the MYSQL_* values in .env and that the database exists.\n',
  );
  await closePool();
  process.exit(1);
}

try {
  await migrate();
  await seed();
  process.stdout.write(`Database "${config.MYSQL_DATABASE}" is ready.\n`);
} catch (error) {
  process.stderr.write(`Migration failed: ${(error as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await closePool();
}
