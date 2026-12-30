import assert from 'node:assert/strict';
import {
  getF1ResourceInfo,
  getJolpicaConfig,
  getOpenF1Config,
} from '../services/f1Service.js';
import {
  createUserFromPayload,
  deleteUser,
  getAllUsers,
  getUserById,
  parseUserQueryFilters,
  patchUserFromPayload,
  replaceUserFromPayload,
  resetUserRepository,
  setUserRepository,
} from '../services/userService.js';
import { HttpError } from '../utils/httpError.js';
import { createTestUserRepository } from './mockUserRepository.js';

async function expectHttpError(
  fn: () => unknown,
  statusCode: number,
  code: string
): Promise<void> {
  let caught: unknown = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert(
    caught instanceof HttpError &&
      caught.statusCode === statusCode &&
      caught.code === code,
    `Expected HttpError(${statusCode}, ${code}), got ${String(caught)}`
  );
}

async function runServiceTests(): Promise<void> {
  const repo = createTestUserRepository();
  setUserRepository(repo);

  try {
    // 1. UserService query parsing & listing
    const all = await getAllUsers();
    assert.equal(all.length, 2);

    const adminFilters = parseUserQueryFilters({ role: 'admin', limit: '1' });
    assert.equal((await getAllUsers(adminFilters)).length, 1);

    await expectHttpError(
      () => parseUserQueryFilters({ role: 'superadmin' }),
      400,
      'VALIDATION_ERROR'
    );
    await expectHttpError(
      () => parseUserQueryFilters({ limit: '0' }),
      400,
      'INVALID_QUERY'
    );

    // 2. UserService CRUD, duplicate email, & validation
    const created = await createUserFromPayload({
      username: 'svc_tester',
      email: 'SVC@F1HUB.LOCAL',
      role: 'viewer',
      favouriteDriver: 'norris',
    });
    assert.equal(created.email, 'svc@f1hub.local');
    assert.equal((await getUserById(created.id)).username, 'svc_tester');

    await expectHttpError(
      () =>
        createUserFromPayload({
          username: 'dup_user',
          email: 'svc@f1hub.local',
        }),
      409,
      'DUPLICATE_EMAIL'
    );

    await expectHttpError(
      () => createUserFromPayload({ username: 'a', email: 'bad' }),
      400,
      'VALIDATION_ERROR'
    );

    const replaced = await replaceUserFromPayload(created.id, {
      username: 'svc_replaced',
      email: 'replaced@f1hub.local',
      role: 'member',
    });
    assert.equal(replaced.username, 'svc_replaced');
    assert.equal(replaced.favouriteDriver, undefined);

    const patched = await patchUserFromPayload(created.id, {
      favouriteTeam: 'mclaren',
    });
    assert.equal(patched.username, 'svc_replaced');
    assert.equal(patched.favouriteTeam, 'mclaren');

    await deleteUser(created.id);
    await expectHttpError(() => getUserById(created.id), 404, 'USER_NOT_FOUND');

    // 3. F1Service upstream metadata & filtering
    assert.ok(getJolpicaConfig().baseUrl.includes('jolpi.ca'));
    assert.ok(getOpenF1Config().baseUrl.includes('openf1.org'));

    const both = getF1ResourceInfo();
    assert.ok(both.upstreamApis.jolpica);
    assert.ok(both.upstreamApis.openf1);

    const onlyJolpica = getF1ResourceInfo('jolpica');
    assert.ok(onlyJolpica.upstreamApis.jolpica);
    assert.equal(onlyJolpica.upstreamApis.openf1, undefined);

    await expectHttpError(
      () => getF1ResourceInfo('unknown'),
      400,
      'INVALID_QUERY'
    );

    console.log(
      'ALL SERVICE TESTS PASSED (userService CRUD/validation/duplicate email, f1Service)'
    );
  } finally {
    resetUserRepository();
  }
}

runServiceTests().catch((err) => {
  console.error('Service test suite failed:', err);
  process.exitCode = 1;
});
