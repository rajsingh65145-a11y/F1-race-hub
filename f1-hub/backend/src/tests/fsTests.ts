import assert from 'node:assert/strict';
import {
  appendToFile,
  appendToJsonArray,
  createDirectory,
  createFile,
  deleteDirectory,
  deleteFile,
  directoryExists,
  fileExists,
  FileSystemError,
  readDirectory,
  readFileContent,
  readJson,
  renameDirectory,
  renameFile,
  resolveSafePath,
  updateFile,
  updateJson,
  writeJson,
} from '../utils/fileSystem.js';

async function expectErrorCode(
  fn: () => Promise<unknown>,
  expectedCode: FileSystemError['code'],
  label: string
): Promise<void> {
  let caught: unknown = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert(
    caught instanceof FileSystemError && caught.code === expectedCode,
    `${label}: expected FileSystemError(${expectedCode}), got ${String(caught)}`
  );
}

async function runTests(): Promise<void> {
  const testRoot = 'src/data/sandbox/test-suite';
  await createDirectory(testRoot, { recursive: true });

  try {
    // 1. File creation, reading, updating, appending, renaming, deletion
    const f1 = `${testRoot}/alpha.txt`;
    const f2 = `${testRoot}/beta.txt`;

    await createFile(f1, 'Line 1\n');
    assert.equal(await fileExists(f1), true);
    assert.equal(await readFileContent(f1), 'Line 1\n');

    // Prevent accidental overwrite when overwrite=false
    await expectErrorCode(
      () => createFile(f1, 'Overwrite'),
      'ALREADY_EXISTS',
      'Prevent overwrite without flag'
    );

    await appendToFile(f1, 'Line 2\n');
    assert.equal(await readFileContent(f1), 'Line 1\nLine 2\n');

    await updateFile(f1, 'Replaced\n');
    assert.equal(await readFileContent(f1), 'Replaced\n');

    await renameFile(f1, f2);
    assert.equal(await fileExists(f1), false);
    assert.equal(await fileExists(f2), true);

    await deleteFile(f2);
    assert.equal(await fileExists(f2), false);

    // 2. Directory operations
    const d1 = `${testRoot}/dir-one`;
    const d2 = `${testRoot}/dir-two`;
    await createDirectory(d1);
    assert.equal(await directoryExists(d1), true);

    await createFile(`${d1}/inside.txt`, 'ok');
    const entries = await readDirectory(d1);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].name, 'inside.txt');
    assert.equal(entries[0].type, 'file');

    await renameDirectory(d1, d2);
    assert.equal(await directoryExists(d1), false);
    assert.equal(await directoryExists(d2), true);

    await deleteDirectory(d2, { recursive: true });
    assert.equal(await directoryExists(d2), false);

    // 3. JSON operations
    const jsonPath = `${testRoot}/records.json`;
    await writeJson(jsonPath, [{ id: 1, name: 'Norris' }]);
    const loaded = await readJson<Array<{ id: number; name: string }>>(jsonPath);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].name, 'Norris');

    const appended = await appendToJsonArray<{ id: number; name: string }>(
      jsonPath,
      { id: 2, name: 'Piastri' }
    );
    assert.equal(appended.length, 2);

    const updated = await updateJson<Array<{ id: number; name: string }>>(
      jsonPath,
      (list) => list.map((item) => ({ ...item, name: item.name.toUpperCase() }))
    );
    assert.equal(updated[0].name, 'NORRIS');

    // 4. Invalid JSON handling
    const badJsonPath = `${testRoot}/bad.json`;
    await createFile(badJsonPath, '{ bad json');
    await expectErrorCode(
      () => readJson(badJsonPath),
      'INVALID_JSON',
      'Invalid JSON handling'
    );

    // 5. Missing file handling
    await expectErrorCode(
      () => readFileContent(`${testRoot}/missing.txt`),
      'NOT_FOUND',
      'Missing file read'
    );
    const fallbackVal = await readJson(`${testRoot}/missing.json`, {
      fallback: { empty: true },
    });
    assert.deepEqual(fallbackVal, { empty: true });

    // 6. Invalid path & path traversal handling
    assert.throws(
      () => resolveSafePath('../../outside.txt'),
      (err: unknown) =>
        err instanceof FileSystemError && err.code === 'PATH_TRAVERSAL'
    );
    assert.throws(
      () => resolveSafePath(''),
      (err: unknown) =>
        err instanceof FileSystemError && err.code === 'INVALID_PATH'
    );

    // 7. Protected path deletion guard
    await expectErrorCode(
      () => deleteFile('package.json'),
      'PROTECTED_PATH',
      'Protected file deletion guard'
    );
    await expectErrorCode(
      () => deleteDirectory('src', { recursive: true }),
      'PROTECTED_PATH',
      'Protected directory deletion guard'
    );

    console.log('ALL FS TESTS PASSED (file, directory, JSON, security, error handling)');
  } finally {
    await deleteDirectory(testRoot, { recursive: true }).catch(() => {});
  }
}

runTests().catch((err) => {
  console.error('FS test suite failed:', err);
  process.exitCode = 1;
});
