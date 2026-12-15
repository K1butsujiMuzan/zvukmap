import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { GeographyImportError } from './geography/files.js';
import { GeographyImporter } from './geography/importer.js';
import { ImportModule } from './import.module.js';

async function main() {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' } } });
  const controller = new AbortController();
  const stop = () =>
    controller.abort(new GeographyImportError('Импорт остановлен сигналом.'));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  try {
    const app = await NestFactory.createApplicationContext(ImportModule, {
      logger: false,
      abortOnError: false,
    });
    try {
      const report = await app
        .get(GeographyImporter)
        .run(
          resolve('data/geography'),
          values['dry-run'] ?? false,
          controller.signal,
        );
      console.log(JSON.stringify(report));
    } finally {
      await app.close();
    }
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

void main().catch((error: unknown) => {
  if (error instanceof GeographyImportError) {
    console.error(error.message);
  } else if (
    error instanceof TypeError &&
    'code' in error &&
    error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION'
  ) {
    console.error('Использование: npm run import:geography -- [--dry-run]');
  } else {
    console.error(
      'Сбой импорта географии. Проверьте DATABASE_URL, подключение и состояние миграций.',
    );
  }
  process.exitCode = 1;
});
