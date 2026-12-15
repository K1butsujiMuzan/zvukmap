import { execFileSync } from 'node:child_process';

export function getTestDatabaseUrl(): string {
  const testUrl = URL.parse(process.env.E2E_DATABASE_URL ?? '');
  const devUrl = URL.parse(process.env.DATABASE_URL ?? '');
  if (
    !testUrl ||
    !['postgresql:', 'postgres:'].includes(testUrl.protocol) ||
    !['127.0.0.1', 'localhost'].includes(testUrl.hostname) ||
    testUrl.pathname !== '/music_map_e2e' ||
    testUrl.search ||
    testUrl.hash ||
    devUrl?.pathname === testUrl.pathname
  ) {
    throw new Error(
      'E2E_DATABASE_URL must point to a separate local music_map_e2e database. See README.md.',
    );
  }
  return testUrl.href;
}

export function deployTestMigrations() {
  execFileSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      env: { ...process.env, DATABASE_URL: getTestDatabaseUrl() },
      timeout: 20_000,
      stdio: 'inherit',
    },
  );
}
