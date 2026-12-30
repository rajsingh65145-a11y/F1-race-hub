import {
  createDirectory,
  createFile,
  deleteDirectory,
  directoryExists,
  readDirectory,
  renameDirectory,
} from '../utils/fileSystem.js';

async function runDirectoryOperationsDemo(): Promise<void> {
  const dirA = 'src/data/sandbox/session-telemetry';
  const dirB = 'src/data/sandbox/session-telemetry-archive';

  console.log('--- Directory Operations Demo ---');

  // 1. Create directory
  await createDirectory(dirA, { recursive: true });
  console.log('1. Created directory:', dirA, 'Exists:', await directoryExists(dirA));

  // 2. Add a sample file inside and read directory contents
  await createFile(`${dirA}/summary.txt`, 'Lap 1 telemetry snapshot\n', {
    overwrite: true,
  });
  const entries = await readDirectory(dirA);
  console.log('2. Directory contents:', entries);

  // 3. Rename directory
  await renameDirectory(dirA, dirB);
  console.log(
    '3. Renamed directory. Old exists:',
    await directoryExists(dirA),
    'New exists:',
    await directoryExists(dirB)
  );

  // 4. Delete directory recursively
  await deleteDirectory(dirB, { recursive: true });
  console.log('4. Deleted directory. Exists now:', await directoryExists(dirB));
}

runDirectoryOperationsDemo().catch((err) => {
  console.error('Directory operations demo failed:', err);
  process.exitCode = 1;
});
