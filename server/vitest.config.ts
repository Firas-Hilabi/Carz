import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      GOV_TIMEOUT_MS: '200',
      GOV_TOTAL_DEADLINE_MS: '1000',
      GOV_MAX_RETRIES: '2',
      GOV_BREAKER_FAILURE_THRESHOLD: '3',
      GOV_BREAKER_OPEN_MS: '5000',
      DATA_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      DATA_INDEX_HMAC_KEY: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=',
    },
  },
});
