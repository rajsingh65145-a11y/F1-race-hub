import {
  appendToFile,
  createFile,
  deleteFile,
  fileExists,
  readFileContent,
  renameFile,
  updateFile,
} from '../utils/fileSystem.js';

async function runFileOperationsDemo(): Promise<void> {
  const demoPath = 'src/data/sandbox/race-note.txt';
  const renamedPath = 'src/data/sandbox/race-note-archived.txt';

  console.log('--- File Operations Demo ---');

  // 1. Create file
  await createFile(demoPath, 'Pit window opens on Lap 18.\n', { overwrite: true });
  console.log('1. Created:', demoPath, 'Exists:', await fileExists(demoPath));

  // 2. Read file
  const initial = await readFileContent(demoPath);
  console.log('2. Read content:', JSON.stringify(initial));

  // 3. Append content
  await appendToFile(demoPath, 'Track temperature rising: +2C.\n');
  console.log('3. After append:', JSON.stringify(await readFileContent(demoPath)));

  // 4. Update file
  await updateFile(demoPath, 'Updated strategy: Plan B (Hard tyres).\n');
  console.log('4. After update:', JSON.stringify(await readFileContent(demoPath)));

  // 5. Rename file
  await renameFile(demoPath, renamedPath, { overwrite: true });
  console.log(
    '5. Renamed:',
    renamedPath,
    'Old exists:',
    await fileExists(demoPath),
    'New exists:',
    await fileExists(renamedPath)
  );

  // 6. Delete file
  await deleteFile(renamedPath);
  console.log('6. Deleted. Exists now:', await fileExists(renamedPath));
}

runFileOperationsDemo().catch((err) => {
  console.error('File operations demo failed:', err);
  process.exitCode = 1;
});
