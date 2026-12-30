import {
  appendToJsonArray,
  createFile,
  deleteFile,
  FileSystemError,
  readJson,
  updateJson,
  writeJson,
} from '../utils/fileSystem.js';

interface LogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

interface CachedPayload {
  endpoint: string;
  cachedAt: string;
  season: number;
}

interface AppConfig {
  appName: string;
  version: string;
  cacheTtlSeconds: number;
  lastBootAt: string | null;
}

async function runJsonOperationsDemo(): Promise<void> {
  console.log('--- JSON Operations & F1 Use Cases Demo ---');

  // 1. Append a structured log entry to logs.json
  const logs = await appendToJsonArray<LogEntry>('src/data/logs.json', {
    timestamp: new Date().toISOString(),
    level: 'INFO',
    message: 'JSON operations demo executed',
  });
  console.log('1. Total log entries:', logs.length);

  // 2. Write temporary cached API metadata
  const cachePath = 'src/data/cache/jolpica-meta.json';
  await writeJson<CachedPayload>(cachePath, {
    endpoint: '/ergast/f1/current.json',
    cachedAt: new Date().toISOString(),
    season: new Date().getUTCFullYear(),
  });
  console.log('2. Read cached metadata:', await readJson<CachedPayload>(cachePath));

  // 3. Update application metadata
  const updatedConfig = await updateJson<AppConfig>(
    'src/data/appConfig.json',
    (cfg) => ({
      ...cfg,
      lastBootAt: new Date().toISOString(),
    })
  );
  console.log('3. Updated appConfig:', updatedConfig);

  // 4. Handle missing JSON file gracefully with fallback
  const missing = await readJson<{ items: string[] }>(
    'src/data/sandbox/non-existent.json',
    { fallback: { items: [] } }
  );
  console.log('4. Missing file fallback:', missing);

  // 5. Handle invalid JSON safely
  const brokenPath = 'src/data/sandbox/broken.json';
  await createFile(brokenPath, '{ invalid json }', { overwrite: true });
  try {
    await readJson(brokenPath);
  } catch (err) {
    if (err instanceof FileSystemError && err.code === 'INVALID_JSON') {
      console.log('5. Caught invalid JSON as expected:', err.code);
    } else {
      throw err;
    }
  } finally {
    await deleteFile(brokenPath);
  }
}

runJsonOperationsDemo().catch((err) => {
  console.error('JSON operations demo failed:', err);
  process.exitCode = 1;
});
