import 'dotenv/config';
import assert from 'node:assert/strict';
import {
  checkDatabaseHealth,
  connectDatabase,
  disconnectDatabase,
} from '../config/prisma.js';
import {
  createUserFromPayload,
  deleteUser,
  getAllUsers,
  getUserById,
  patchUserFromPayload,
  replaceUserFromPayload,
  resetUserRepository,
} from '../services/userService.js';
import { HttpError } from '../utils/httpError.js';

async function runDatabaseTests(): Promise<void> {
  resetUserRepository();

  // 1. Verify database connection
  try {
    await connectDatabase();
  } catch (err) {
    console.error(
      'PostgreSQL is not reachable at DATABASE_URL. Start PostgreSQL and run `npx prisma migrate dev --name init` before running `npm run test:db`.'
    );
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  let createdId: string | null = null;
  const uniqueEmail = `db-test-${Date.now()}@f1hub.local`;

  try {
    const health = await checkDatabaseHealth();
    assert.equal(health.status, 'connected');

    // 2. Create user in PostgreSQL
    const created = await createUserFromPayload({
      username: 'pg_tester',
      email: uniqueEmail,
      role: 'member',
      favouriteDriver: 'norris',
    });
    createdId = created.id;
    assert.equal(created.email, uniqueEmail);

    // 3. Duplicate email handling (P2002 -> 409 DUPLICATE_EMAIL)
    let dupErr: unknown = null;
    try {
      await createUserFromPayload({
        username: 'pg_dup',
        email: uniqueEmail,
      });
    } catch (err) {
      dupErr = err;
    }
    assert(
      dupErr instanceof HttpError &&
        dupErr.statusCode === 409 &&
        dupErr.code === 'DUPLICATE_EMAIL'
    );

    // 4. Fetch all & fetch by ID
    const all = await getAllUsers();
    assert.ok(all.some((u) => u.id === createdId));
    const fetched = await getUserById(createdId);
    assert.equal(fetched.username, 'pg_tester');

    // 5. PUT replacement & PATCH partial update
    const replaced = await replaceUserFromPayload(createdId, {
      username: 'pg_replaced',
      email: uniqueEmail,
      role: 'admin',
      favouriteTeam: 'mclaren',
    });
    assert.equal(replaced.username, 'pg_replaced');
    assert.equal(replaced.favouriteDriver, undefined);

    const patched = await patchUserFromPayload(createdId, {
      favouriteDriver: 'piastri',
    });
    assert.equal(patched.favouriteDriver, 'piastri');
    assert.equal(patched.favouriteTeam, 'mclaren');

    // 6. Delete user & verify 404
    await deleteUser(createdId);
    createdId = null;

    let missingErr: unknown = null;
    try {
      await getUserById(created.id);
    } catch (err) {
      missingErr = err;
    }
    assert(
      missingErr instanceof HttpError && missingErr.statusCode === 404
    );

    console.log('ALL DATABASE TESTS PASSED (PostgreSQL + Prisma)');
  } finally {
    if (createdId) {
      await deleteUser(createdId).catch(() => {});
    }
    await disconnectDatabase();
  }
}

runDatabaseTests().catch((err) => {
  console.error('Database test suite failed:', err);
  process.exitCode = 1;
});
