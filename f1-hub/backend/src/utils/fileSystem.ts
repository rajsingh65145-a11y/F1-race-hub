import {
  access,
  appendFile,
  constants,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

export type FileSystemErrorCode =
  | 'INVALID_PATH'
  | 'PATH_TRAVERSAL'
  | 'PROTECTED_PATH'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'INVALID_JSON'
  | 'NOT_A_FILE'
  | 'NOT_A_DIRECTORY'
  | 'FS_ERROR';

export class FileSystemError extends Error {
  readonly code: FileSystemErrorCode;
  readonly cause?: unknown;

  constructor(code: FileSystemErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'FileSystemError';
    this.code = code;
    this.cause = cause;
  }
}

export interface DirectoryEntry {
  name: string;
  type: 'file' | 'directory' | 'other';
  relativePath: string;
}

const DEFAULT_BASE_DIR = path.resolve(process.cwd());

const PROTECTED_RELATIVE_PATHS = new Set([
  '',
  '.',
  'src',
  'src/utils',
  'src/index.ts',
  'node_modules',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  '.env',
  '.env.example',
  '.gitignore',
]);

function normalizeRel(baseDir: string, resolvedPath: string): string {
  return path.relative(baseDir, resolvedPath).replace(/\\/g, '/');
}

/**
 * Resolves a user-supplied path against `baseDir` and blocks path traversal,
 * null bytes, and empty paths.
 */
export function resolveSafePath(
  targetPath: string,
  baseDir: string = DEFAULT_BASE_DIR
): string {
  if (typeof targetPath !== 'string' || targetPath.trim() === '') {
    throw new FileSystemError('INVALID_PATH', 'Path must be a non-empty string.');
  }

  if (targetPath.includes('\0')) {
    throw new FileSystemError('INVALID_PATH', 'Path contains invalid null byte.');
  }

  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(resolvedBase, targetPath);

  const relative = path.relative(resolvedBase, resolvedTarget);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new FileSystemError(
      'PATH_TRAVERSAL',
      'Access denied: path resolves outside the allowed workspace directory.'
    );
  }

  return resolvedTarget;
}

function assertNotProtected(
  resolvedPath: string,
  baseDir: string = DEFAULT_BASE_DIR
): void {
  const rel = normalizeRel(path.resolve(baseDir), resolvedPath);
  if (PROTECTED_RELATIVE_PATHS.has(rel)) {
    throw new FileSystemError(
      'PROTECTED_PATH',
      `Operation blocked: "${rel || '.'}" is a protected path.`
    );
  }
}

function getNodeErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

// ============================================================================
// A. File Operations
// ============================================================================

export async function fileExists(
  filePath: string,
  baseDir: string = DEFAULT_BASE_DIR
): Promise<boolean> {
  const safePath = resolveSafePath(filePath, baseDir);
  try {
    await access(safePath, constants.F_OK);
    const info = await stat(safePath);
    return info.isFile();
  } catch {
    return false;
  }
}

export async function createFile(
  filePath: string,
  content = '',
  options: { overwrite?: boolean; baseDir?: string } = {}
): Promise<string> {
  const { overwrite = false, baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(filePath, baseDir);

  if (overwrite) {
    assertNotProtected(safePath, baseDir);
  }

  const exists = await fileExists(filePath, baseDir);
  if (exists && !overwrite) {
    throw new FileSystemError(
      'ALREADY_EXISTS',
      `File already exists at "${normalizeRel(baseDir, safePath)}".`
    );
  }

  try {
    await mkdir(path.dirname(safePath), { recursive: true });
    await writeFile(safePath, content, {
      encoding: 'utf8',
      flag: overwrite ? 'w' : 'wx',
    });
    return normalizeRel(baseDir, safePath);
  } catch (err) {
    if (getNodeErrorCode(err) === 'EEXIST') {
      throw new FileSystemError(
        'ALREADY_EXISTS',
        `File already exists at "${normalizeRel(baseDir, safePath)}".`,
        err
      );
    }
    throw new FileSystemError('FS_ERROR', 'Failed to create file.', err);
  }
}

export async function readFileContent(
  filePath: string,
  options: { encoding?: BufferEncoding; baseDir?: string } = {}
): Promise<string> {
  const { encoding = 'utf8', baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(filePath, baseDir);

  try {
    const info = await stat(safePath);
    if (!info.isFile()) {
      throw new FileSystemError('NOT_A_FILE', 'Target path is not a regular file.');
    }
    return await readFile(safePath, { encoding });
  } catch (err) {
    if (err instanceof FileSystemError) throw err;
    if (getNodeErrorCode(err) === 'ENOENT') {
      throw new FileSystemError(
        'NOT_FOUND',
        `File not found: "${normalizeRel(baseDir, safePath)}".`,
        err
      );
    }
    throw new FileSystemError('FS_ERROR', 'Failed to read file.', err);
  }
}

export async function updateFile(
  filePath: string,
  content: string,
  options: { createIfMissing?: boolean; baseDir?: string } = {}
): Promise<void> {
  const { createIfMissing = false, baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(filePath, baseDir);
  assertNotProtected(safePath, baseDir);

  const exists = await fileExists(filePath, baseDir);
  if (!exists && !createIfMissing) {
    throw new FileSystemError(
      'NOT_FOUND',
      `Cannot update missing file: "${normalizeRel(baseDir, safePath)}".`
    );
  }

  try {
    await mkdir(path.dirname(safePath), { recursive: true });
    await writeFile(safePath, content, { encoding: 'utf8' });
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to update file.', err);
  }
}

export async function appendToFile(
  filePath: string,
  content: string,
  options: { createIfMissing?: boolean; baseDir?: string } = {}
): Promise<void> {
  const { createIfMissing = false, baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(filePath, baseDir);
  assertNotProtected(safePath, baseDir);

  const exists = await fileExists(filePath, baseDir);
  if (!exists && !createIfMissing) {
    throw new FileSystemError(
      'NOT_FOUND',
      `Cannot append to missing file: "${normalizeRel(baseDir, safePath)}".`
    );
  }

  try {
    await mkdir(path.dirname(safePath), { recursive: true });
    await appendFile(safePath, content, { encoding: 'utf8' });
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to append to file.', err);
  }
}

export async function renameFile(
  oldPath: string,
  newPath: string,
  options: { overwrite?: boolean; baseDir?: string } = {}
): Promise<string> {
  const { overwrite = false, baseDir = DEFAULT_BASE_DIR } = options;
  const safeOld = resolveSafePath(oldPath, baseDir);
  const safeNew = resolveSafePath(newPath, baseDir);

  assertNotProtected(safeOld, baseDir);
  assertNotProtected(safeNew, baseDir);

  if (!(await fileExists(oldPath, baseDir))) {
    throw new FileSystemError(
      'NOT_FOUND',
      `Source file not found: "${normalizeRel(baseDir, safeOld)}".`
    );
  }

  if (!overwrite && (await fileExists(newPath, baseDir))) {
    throw new FileSystemError(
      'ALREADY_EXISTS',
      `Destination file already exists: "${normalizeRel(baseDir, safeNew)}".`
    );
  }

  try {
    await mkdir(path.dirname(safeNew), { recursive: true });
    await rename(safeOld, safeNew);
    return normalizeRel(baseDir, safeNew);
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to rename file.', err);
  }
}

export async function deleteFile(
  filePath: string,
  baseDir: string = DEFAULT_BASE_DIR
): Promise<void> {
  const safePath = resolveSafePath(filePath, baseDir);
  assertNotProtected(safePath, baseDir);

  if (!(await fileExists(filePath, baseDir))) {
    throw new FileSystemError(
      'NOT_FOUND',
      `File not found: "${normalizeRel(baseDir, safePath)}".`
    );
  }

  try {
    await rm(safePath, { force: false });
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to delete file.', err);
  }
}

// ============================================================================
// B. Directory Operations
// ============================================================================

export async function directoryExists(
  dirPath: string,
  baseDir: string = DEFAULT_BASE_DIR
): Promise<boolean> {
  const safePath = resolveSafePath(dirPath, baseDir);
  try {
    const info = await stat(safePath);
    return info.isDirectory();
  } catch {
    return false;
  }
}

export async function createDirectory(
  dirPath: string,
  options: { recursive?: boolean; baseDir?: string } = {}
): Promise<string> {
  const { recursive = true, baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(dirPath, baseDir);

  try {
    await mkdir(safePath, { recursive });
    return normalizeRel(baseDir, safePath);
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to create directory.', err);
  }
}

export async function readDirectory(
  dirPath: string,
  baseDir: string = DEFAULT_BASE_DIR
): Promise<DirectoryEntry[]> {
  const safePath = resolveSafePath(dirPath, baseDir);

  try {
    const info = await stat(safePath);
    if (!info.isDirectory()) {
      throw new FileSystemError('NOT_A_DIRECTORY', 'Target path is not a directory.');
    }

    const dirents = await readdir(safePath, { withFileTypes: true });
    return dirents.map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
      relativePath: normalizeRel(baseDir, path.join(safePath, entry.name)),
    }));
  } catch (err) {
    if (err instanceof FileSystemError) throw err;
    if (getNodeErrorCode(err) === 'ENOENT') {
      throw new FileSystemError(
        'NOT_FOUND',
        `Directory not found: "${normalizeRel(baseDir, safePath)}".`,
        err
      );
    }
    throw new FileSystemError('FS_ERROR', 'Failed to read directory.', err);
  }
}

export async function renameDirectory(
  oldPath: string,
  newPath: string,
  baseDir: string = DEFAULT_BASE_DIR
): Promise<string> {
  const safeOld = resolveSafePath(oldPath, baseDir);
  const safeNew = resolveSafePath(newPath, baseDir);

  assertNotProtected(safeOld, baseDir);
  assertNotProtected(safeNew, baseDir);

  if (!(await directoryExists(oldPath, baseDir))) {
    throw new FileSystemError(
      'NOT_FOUND',
      `Source directory not found: "${normalizeRel(baseDir, safeOld)}".`
    );
  }

  if (await directoryExists(newPath, baseDir)) {
    throw new FileSystemError(
      'ALREADY_EXISTS',
      `Destination directory already exists: "${normalizeRel(baseDir, safeNew)}".`
    );
  }

  try {
    await mkdir(path.dirname(safeNew), { recursive: true });
    await rename(safeOld, safeNew);
    return normalizeRel(baseDir, safeNew);
  } catch (err) {
    throw new FileSystemError('FS_ERROR', 'Failed to rename directory.', err);
  }
}

export async function deleteDirectory(
  dirPath: string,
  options: { recursive?: boolean; baseDir?: string } = {}
): Promise<void> {
  const { recursive = false, baseDir = DEFAULT_BASE_DIR } = options;
  const safePath = resolveSafePath(dirPath, baseDir);
  assertNotProtected(safePath, baseDir);

  if (!(await directoryExists(dirPath, baseDir))) {
    throw new FileSystemError(
      'NOT_FOUND',
      `Directory not found: "${normalizeRel(baseDir, safePath)}".`
    );
  }

  try {
    await rm(safePath, { recursive, force: false });
  } catch (err) {
    throw new FileSystemError(
      'FS_ERROR',
      recursive
        ? 'Failed to delete directory.'
        : 'Failed to delete directory (it may not be empty; pass recursive: true if intended).',
      err
    );
  }
}

// ============================================================================
// C. JSON Operations
// ============================================================================

export async function readJson<T>(
  filePath: string,
  options: { fallback?: T; baseDir?: string } = {}
): Promise<T> {
  const { fallback, baseDir = DEFAULT_BASE_DIR } = options;

  try {
    const raw = await readFileContent(filePath, { baseDir });
    try {
      return JSON.parse(raw) as T;
    } catch (parseErr) {
      throw new FileSystemError(
        'INVALID_JSON',
        `Invalid JSON content in "${filePath}".`,
        parseErr
      );
    }
  } catch (err) {
    if (
      err instanceof FileSystemError &&
      err.code === 'NOT_FOUND' &&
      fallback !== undefined
    ) {
      return fallback;
    }
    throw err;
  }
}

export async function writeJson<T>(
  filePath: string,
  data: T,
  options: { overwrite?: boolean; pretty?: boolean; baseDir?: string } = {}
): Promise<string> {
  const { overwrite = true, pretty = true, baseDir = DEFAULT_BASE_DIR } = options;
  const serialized = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);

  if (overwrite && (await fileExists(filePath, baseDir))) {
    await updateFile(filePath, `${serialized}\n`, { baseDir });
    return normalizeRel(baseDir, resolveSafePath(filePath, baseDir));
  }

  return createFile(filePath, `${serialized}\n`, { overwrite, baseDir });
}

export async function updateJson<T>(
  filePath: string,
  updater: (current: T) => T,
  options: { defaultValue?: T; baseDir?: string } = {}
): Promise<T> {
  const { defaultValue, baseDir = DEFAULT_BASE_DIR } = options;
  const current = await readJson<T>(filePath, { fallback: defaultValue, baseDir });
  const next = updater(current);
  await writeJson(filePath, next, { overwrite: true, baseDir });
  return next;
}

export async function appendToJsonArray<T>(
  filePath: string,
  record: T,
  options: { createIfMissing?: boolean; baseDir?: string } = {}
): Promise<T[]> {
  const { createIfMissing = true, baseDir = DEFAULT_BASE_DIR } = options;
  const current = await readJson<T[]>(filePath, {
    fallback: createIfMissing ? [] : undefined,
    baseDir,
  });

  if (!Array.isArray(current)) {
    throw new FileSystemError(
      'INVALID_JSON',
      `Expected JSON array in "${filePath}", but found ${typeof current}.`
    );
  }

  const updated = [...current, record];
  await writeJson(filePath, updated, { overwrite: true, baseDir });
  return updated;
}
