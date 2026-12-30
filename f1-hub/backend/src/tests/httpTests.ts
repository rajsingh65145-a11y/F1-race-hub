import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createAppServer } from '../server.js';
import { signAccessToken } from '../services/authService.js';
import { resetUserRepository, setUserRepository } from '../services/userService.js';
import { createTestUserRepository } from './mockUserRepository.js';

interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: unknown;
  rawBody: string;
}

function request(
  port: number,
  method: string,
  path: string,
  payload?: string | object,
  authToken?: string
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const rawPayload =
      payload === undefined
        ? undefined
        : typeof payload === 'string'
          ? payload
          : JSON.stringify(payload);

    const headers: Record<string, string> = {};
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    if (rawPayload !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(rawPayload, 'utf8'));
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          let body: unknown = null;
          if (rawBody) {
            try {
              body = JSON.parse(rawBody);
            } catch {
              body = rawBody;
            }
          }
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body,
            rawBody,
          });
        });
      }
    );

    req.on('error', reject);
    if (rawPayload !== undefined) {
      req.write(rawPayload);
    }
    req.end();
  });
}

async function runHttpTests(): Promise<void> {
  const repo = createTestUserRepository();
  setUserRepository(repo);
  const adminToken = signAccessToken({
    id: 'test-user-1',
    username: 'race_engineer',
    email: 'engineer@f1hub.local',
    role: 'admin',
  });
  const server = createAppServer();

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const { port } = server.address() as AddressInfo;

  try {
    // 1. Health check (reports running + dependencies status)
    const health = await request(port, 'GET', '/health');
    assert.ok(health.status === 200 || health.status === 503);
    const healthBody = health.body as {
      success: boolean;
      status: string;
      dependencies: { postgresql: string; mongodb: string };
      uptime: number;
      timestamp: string;
    };
    assert.equal(typeof healthBody.success, 'boolean');
    assert.ok(['healthy', 'degraded', 'unhealthy'].includes(healthBody.status));
    assert.ok(
      ['connected', 'disconnected'].includes(healthBody.dependencies.postgresql)
    );
    assert.ok(
      ['connected', 'disconnected'].includes(healthBody.dependencies.mongodb)
    );

    // 2. F1 resource info + query param
    const f1Info = await request(port, 'GET', '/f1/info?resource=jolpica');
    assert.equal(f1Info.status, 200);
    assert.equal((f1Info.body as { success: boolean }).success, true);

    const f1Bad = await request(port, 'GET', '/f1/info?resource=invalid');
    assert.equal(f1Bad.status, 400);

    // 3. GET /users + query parameters
    const allUsers = await request(port, 'GET', '/users', undefined, adminToken);
    assert.equal(allUsers.status, 200);
    assert.equal((allUsers.body as { count: number }).count, 2);

    const admins = await request(port, 'GET', '/users?role=admin', undefined, adminToken);
    assert.equal(admins.status, 200);
    assert.equal((admins.body as { count: number }).count, 1);

    const limited = await request(port, 'GET', '/users?limit=1', undefined, adminToken);
    assert.equal(limited.status, 200);
    assert.equal((limited.body as { count: number }).count, 1);

    const badLimit = await request(port, 'GET', '/users?limit=abc', undefined, adminToken);
    assert.equal(badLimit.status, 400);

    // 4. GET /users/:id (valid, nonexistent, invalid ID)
    const user1 = await request(port, 'GET', '/users/test-user-1', undefined, adminToken);
    assert.equal(user1.status, 200);
    assert.equal(
      (user1.body as { data: { username: string } }).data.username,
      'race_engineer'
    );

    const missingUser = await request(port, 'GET', '/users/does-not-exist', undefined, adminToken);
    assert.equal(missingUser.status, 404);

    const invalidId = await request(port, 'GET', '/users/bad$id!', undefined, adminToken);
    assert.equal(invalidId.status, 400);

    // 5. POST /users (create, duplicate email, missing fields, invalid JSON)
    const created = await request(port, 'POST', '/users', {
      username: 'pit_strategist',
      email: 'strategist@f1hub.local',
      role: 'member',
      favouriteDriver: 'piastri',
    }, adminToken);
    assert.equal(created.status, 201);
    const createdId = (created.body as { data: { id: string } }).data.id;
    assert.ok(createdId && createdId.length > 0);

    const duplicate = await request(port, 'POST', '/users', {
      username: 'dup_strategist',
      email: 'strategist@f1hub.local',
    }, adminToken);
    assert.equal(duplicate.status, 409);

    const missingFields = await request(port, 'POST', '/users', {
      username: 'incomplete',
    }, adminToken);
    assert.equal(missingFields.status, 400);

    const invalidJson = await request(port, 'POST', '/users', '{ not valid json', adminToken);
    assert.equal(invalidJson.status, 400);

    // 6. PUT /users/:id (full replacement + 404)
    const replaced = await request(port, 'PUT', `/users/${createdId}`, {
      username: 'chief_strategist',
      email: 'chief@f1hub.local',
      role: 'admin',
      favouriteTeam: 'mclaren',
    }, adminToken);
    assert.equal(replaced.status, 200);
    const replacedData = (replaced.body as { data: Record<string, unknown> }).data;
    assert.equal(replacedData.username, 'chief_strategist');
    assert.equal(replacedData.role, 'admin');
    assert.equal(replacedData.favouriteDriver, undefined);

    const replaceMissing = await request(port, 'PUT', '/users/no-such-id', {
      username: 'nobody',
      email: 'nobody@f1hub.local',
      role: 'viewer',
    }, adminToken);
    assert.equal(replaceMissing.status, 404);

    // 7. PATCH /users/:id (partial update preserving other fields)
    const patched = await request(port, 'PATCH', `/users/${createdId}`, {
      favouriteDriver: 'norris',
    }, adminToken);
    assert.equal(patched.status, 200);
    const patchedData = (patched.body as { data: Record<string, unknown> }).data;
    assert.equal(patchedData.username, 'chief_strategist');
    assert.equal(patchedData.favouriteDriver, 'norris');
    assert.equal(patchedData.favouriteTeam, 'mclaren');

    const emptyPatch = await request(port, 'PATCH', `/users/${createdId}`, {}, adminToken);
    assert.equal(emptyPatch.status, 400);

    // 8. DELETE /users/:id (204 No Content + 404 after delete)
    const deleted = await request(port, 'DELETE', `/users/${createdId}`, undefined, adminToken);
    assert.equal(deleted.status, 204);
    assert.equal(deleted.rawBody, '');

    const afterDelete = await request(port, 'GET', `/users/${createdId}`, undefined, adminToken);
    assert.equal(afterDelete.status, 404);

    const deleteMissing = await request(port, 'DELETE', '/users/no-such-id', undefined, adminToken);
    assert.equal(deleteMissing.status, 404);

    // 9. Unknown routes -> 404
    const notFound = await request(port, 'GET', '/nonexistent-route');
    assert.equal(notFound.status, 404);

    // 10. Unsupported HTTP methods -> 405
    const methodHealth = await request(port, 'DELETE', '/health');
    assert.equal(methodHealth.status, 405);
    assert.equal(methodHealth.headers.allow, 'GET');

    const methodUsers = await request(port, 'PATCH', '/users', undefined, adminToken);
    assert.equal(methodUsers.status, 405);

    const methodUserItem = await request(port, 'POST', '/users/test-user-1', undefined, adminToken);
    assert.equal(methodUserItem.status, 405);

    // 11. Oversized request body -> 413
    const hugePayload = JSON.stringify({
      username: 'oversized',
      email: 'big@f1hub.local',
      padding: 'x'.repeat(70 * 1024),
    });
    const oversized = await request(port, 'POST', '/users', hugePayload, adminToken);
    assert.equal(oversized.status, 413);

    console.log(
      'ALL HTTP TESTS PASSED (health, f1/info, GET, POST, PUT, PATCH, DELETE, 400, 404, 405, 409, 413)'
    );
  } finally {
    resetUserRepository();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runHttpTests().catch((err) => {
  console.error('HTTP test suite failed:', err);
  process.exitCode = 1;
});
