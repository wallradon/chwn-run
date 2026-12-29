import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from './app.mjs';
import { ensureAdminAccount } from './admin-bootstrap.mjs';
import { createSeedPosts } from './seed.mjs';

const TEST_JWT_SECRET = 'admin-test-jwt-secret-that-is-long-enough-for-tests-1234567890';
const ADMIN_USERNAME = 'admin.boss';
const ADMIN_PASSWORD = 'AdminPass123!';

class Client {
  token = '';

  constructor(baseUrl) {
    this.baseUrl = baseUrl;
  }

  async request(method, route, body, headers = {}) {
    const requestHeaders = { ...headers };
    if (this.token) requestHeaders.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
    const response = await fetch(`${this.baseUrl}${route}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json') ? await response.json() : await response.text();
    return { status: response.status, payload };
  }
}

async function boot(t, { seeded = false } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'chuanwing-admin-test-'));
  const dataFile = path.join(dir, 'db.json');
  const { app, store } = await createApp({
    dataFile,
    jwtSecret: TEST_JWT_SECRET,
    seedPosts: seeded ? (now) => createSeedPosts(now) : () => [],
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  return { store, baseUrl, client: () => new Client(baseUrl) };
}

async function register(client, username, password = 'StrongPass1', extra = {}) {
  const result = await client.request('POST', '/api/auth/register', { username, password, ...extra });
  assert.equal(result.status, 201, JSON.stringify(result.payload));
  client.token = result.payload.token;
  return result.payload.user;
}

async function login(client, username, password) {
  const result = await client.request('POST', '/api/auth/login', { username, password });
  assert.equal(result.status, 200, JSON.stringify(result.payload));
  client.token = result.payload.token;
  return result.payload.user;
}

function eventBody(overrides = {}) {
  return {
    title: 'Admin test run',
    startsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
    details: 'รายละเอียดกิจกรรมสำหรับทดสอบผู้ดูแลระบบ',
    pace: '6:30–7:00 นาที/กม.',
    distanceKm: 5,
    durationMin: 40,
    locationName: 'ลานทดสอบกลางเมือง',
    locationAddress: 'จังหวัดปทุมธานี',
    lat: 18.788,
    lng: 98.985,
    visibility: 'public',
    ...overrides,
  };
}

test('admin bootstrap creates/promotes safely, never takes over a mismatched account, and public register cannot become admin', async (t) => {
  const { store, client } = await boot(t);
  assert.deepEqual(await ensureAdminAccount(store, {}), { status: 'skipped' });
  await assert.rejects(() => ensureAdminAccount(store, { username: ADMIN_USERNAME }), /ครบทั้งคู่/);
  await assert.rejects(
    () => ensureAdminAccount(store, { username: ADMIN_USERNAME, password: 'short' }),
    /ค่า admin ใน \.env ไม่ถูกต้อง/,
  );

  const created = await ensureAdminAccount(store, { username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  assert.equal(created.status, 'created');
  const adminUser = Object.values(store.readAll().users)[0];
  assert.equal(adminUser.role, 'admin');
  assert.equal(adminUser.tokenVersion, 0);
  assert.deepEqual(await ensureAdminAccount(store, { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }), {
    status: 'existing',
    username: ADMIN_USERNAME,
  });

  const adminClient = client();
  const loggedIn = await login(adminClient, ADMIN_USERNAME, ADMIN_PASSWORD);
  assert.equal(loggedIn.role, 'admin');
  assert.equal((await adminClient.request('GET', '/api/admin/summary')).status, 200);

  const sneaky = client();
  const publicUser = await register(sneaky, 'normal.run', 'StrongPass1', {
    role: 'admin',
    tokenVersion: 99,
  });
  assert.equal(publicUser.role, 'user');
  assert.equal((await sneaky.request('GET', '/api/admin/summary')).status, 403);

  const oldToken = sneaky.token;
  const promoted = await ensureAdminAccount(store, { username: 'normal.run', password: 'StrongPass1' });
  assert.equal(promoted.status, 'promoted');
  const stale = client();
  stale.token = oldToken;
  assert.equal((await stale.request('GET', '/api/auth/me')).status, 401, 'promotion invalidates old tokens');
  const nowAdmin = await login(client(), 'normal.run', 'StrongPass1');
  assert.equal(nowAdmin.role, 'admin');

  await register(client(), 'taken.name', 'UserPass123!');
  await assert.rejects(
    () => ensureAdminAccount(store, { username: 'taken.name', password: 'WrongPass123!' }),
    /ADMIN_PASSWORD ใน \.env ไม่ตรง/,
  );
  assert.equal(Object.values(store.readAll().users).find((user) => user.username === 'taken.name').role, 'user');
});

test('admin API requires an admin JWT and exposes summaries/users without password material', async (t) => {
  const { store, client } = await boot(t);
  await ensureAdminAccount(store, { username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  const admin = client();
  await login(admin, ADMIN_USERNAME, ADMIN_PASSWORD);
  const user = client();
  await register(user, 'plain.user');
  const anonymous = client();

  for (const [method, route] of [
    ['GET', '/api/admin/summary'],
    ['GET', '/api/admin/users'],
    ['GET', '/api/admin/runs'],
    ['PATCH', '/api/admin/users/not-real'],
    ['DELETE', '/api/admin/users/not-real'],
    ['PATCH', '/api/admin/runs/not-real'],
    ['DELETE', '/api/admin/runs/not-real'],
  ]) {
    const anonymousResult = await anonymous.request(method, route, method === 'PATCH' ? {} : undefined);
    assert.equal(anonymousResult.status, 401, `${method} ${route} anonymous`);
    const userResult = await user.request(method, route, method === 'PATCH' ? {} : undefined);
    assert.equal(userResult.status, 403, `${method} ${route} regular user`);
    assert.equal(userResult.payload.code, 'ADMIN_REQUIRED');
  }

  const summary = await admin.request('GET', '/api/admin/summary');
  assert.equal(summary.status, 200);
  assert.deepEqual(summary.payload.summary, {
    users: 2,
    admins: 1,
    runs: 0,
    upcomingRuns: 0,
    participants: 0,
  });

  const users = await admin.request('GET', '/api/admin/users');
  assert.equal(users.payload.users.length, 2);
  const plain = users.payload.users.find((entry) => entry.username === 'plain.user');
  assert.equal(plain.role, 'user');
  assert.equal(plain.ownedRunCount, 0);
  assert.equal(plain.joinedRunCount, 0);
  assert.equal(JSON.stringify(users.payload).includes('passwordHash'), false);
  assert.equal(JSON.stringify(users.payload).includes('passwordSalt'), false);
  assert.equal(JSON.stringify(users.payload).includes('tokenVersion'), false);
});

test('admin edits users, resets passwords (revoking old JWTs), guards self/last admin, and cascades deletes correctly', async (t) => {
  const { store, client } = await boot(t);
  await ensureAdminAccount(store, { username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  const adminA = client();
  await login(adminA, ADMIN_USERNAME, ADMIN_PASSWORD);
  const alice = client();
  const bob = client();
  const aliceUser = await register(alice, 'alice.run', 'AlicePass1', { birthDate: '1995-03-14' });
  const bobUser = await register(bob, 'bob.run', 'BobPass1');

  const aliceRun = await alice.request('POST', '/api/posts', eventBody({ title: 'Alice owned run' }));
  assert.equal(aliceRun.status, 201);
  const bobRun = await bob.request('POST', '/api/posts', eventBody({ title: 'Bob owned run' }));
  assert.equal(bobRun.status, 201);
  assert.equal((await alice.request('POST', `/api/posts/${bobRun.payload.post.id}/join`, {})).status, 200);

  const aliceOldToken = alice.token;
  const running = {
    paces: { easy: '6:30', long: '6:40', tempo: '5:45', interval: '5:00', recovery: '7:15' },
    heartRateZones: [
      { min: 90, max: 110 },
      { min: 110, max: 130 },
      { min: 130, max: 150 },
      { min: 150, max: 170 },
      { min: 170, max: 190 },
    ],
    details: 'แก้ไขโดยผู้ดูแลระบบ',
  };

  const renamed = await adminA.request('PATCH', `/api/admin/users/${aliceUser.id}`, {
    username: 'alice.new',
    birthDate: '1996-04-15',
    running,
  });
  assert.equal(renamed.status, 200, JSON.stringify(renamed.payload));
  assert.equal(renamed.payload.user.username, 'alice.new');
  assert.equal(renamed.payload.user.birthDate, '1996-04-15');
  assert.deepEqual(renamed.payload.user.running, running);
  assert.equal(renamed.payload.user.ownedRunCount, 1);
  assert.equal(renamed.payload.user.joinedRunCount, 2);
  assert.equal((await alice.request('GET', '/api/auth/me')).payload.user.username, 'alice.new', 'username edit keeps token valid');

  const aliceEvents = await adminA.request('GET', '/api/admin/runs');
  const aliceEvent = aliceEvents.payload.runs.find((run) => run.id === aliceRun.payload.post.id);
  const bobEvent = aliceEvents.payload.runs.find((run) => run.id === bobRun.payload.post.id);
  assert.equal(aliceEvent.hostName, 'alice.new');
  assert.equal(bobEvent.participants.find((participant) => participant.userId === aliceUser.id).name, 'alice.new');

  const duplicate = await adminA.request('PATCH', `/api/admin/users/${bobUser.id}`, { username: 'ALICE.NEW' });
  assert.equal(duplicate.status, 409);
  assert.ok(duplicate.payload.fields.username);

  const reset = await adminA.request('PATCH', `/api/admin/users/${aliceUser.id}`, { password: 'NewAlicePass1' });
  assert.equal(reset.status, 200);
  assert.equal((await alice.request('GET', '/api/auth/me')).status, 401, 'password reset revokes old JWT');
  await login(alice, 'alice.new', 'NewAlicePass1');
  assert.equal((await alice.request('GET', '/api/auth/me')).status, 200);

  assert.equal((await adminA.request('PATCH', `/api/admin/users/${aliceUser.id}`, { password: 'short' })).status, 400);
  assert.equal((await adminA.request('PATCH', `/api/admin/users/${aliceUser.id}`, { username: 'x' })).status, 400);
  assert.equal((await adminA.request('PATCH', `/api/admin/users/${aliceUser.id}`, { role: 'owner' })).status, 400);

  assert.equal((await adminA.request('PATCH', `/api/admin/users/${adminAid(store)}`, { role: 'user' })).status, 400);
  assert.equal((await adminA.request('DELETE', `/api/admin/users/${adminAid(store)}`)).status, 400);

  const promoted = await adminA.request('PATCH', `/api/admin/users/${bobUser.id}`, { role: 'admin' });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.payload.user.role, 'admin');
  const bobOldToken = bob.token;
  const staleBob = client();
  staleBob.token = bobOldToken;
  assert.equal((await staleBob.request('GET', '/api/admin/summary')).status, 401, 'role change revokes old JWT');
  await login(bob, 'bob.run', 'BobPass1');
  assert.equal((await bob.request('GET', '/api/admin/summary')).status, 200);

  const demoted = await bob.request('PATCH', `/api/admin/users/${adminAid(store)}`, { role: 'user' });
  assert.equal(demoted.status, 200);
  assert.equal((await adminA.request('GET', '/api/admin/summary')).status, 401, 'demotion revokes old admin JWT');
  await login(adminA, ADMIN_USERNAME, ADMIN_PASSWORD);
  assert.equal((await adminA.request('GET', '/api/admin/summary')).status, 403);
  assert.equal((await bob.request('PATCH', `/api/admin/users/${bobUser.id}`, { role: 'user' })).status, 400);

  const deleted = await bob.request('DELETE', `/api/admin/users/${aliceUser.id}`);
  assert.equal(deleted.status, 204);
  const after = await bob.request('GET', '/api/admin/runs');
  assert.equal(after.payload.runs.some((run) => run.id === aliceRun.payload.post.id), false, 'owned run cascaded');
  const remainingBobRun = after.payload.runs.find((run) => run.id === bobRun.payload.post.id);
  assert.ok(remainingBobRun, 'other users’ runs remain');
  assert.equal(remainingBobRun.participants.some((participant) => participant.userId === aliceUser.id), false);
  const staleAlice = client();
  staleAlice.token = aliceOldToken;
  assert.equal((await staleAlice.request('GET', '/api/auth/me')).status, 401);
});

function adminAid(store) {
  return Object.values(store.readAll().users).find((user) => user.username === ADMIN_USERNAME).id;
}

test('admin edits every run field, manages visibility/join codes/ownership/participants, and deletes any run', async (t) => {
  const { store, client } = await boot(t, { seeded: true });
  await ensureAdminAccount(store, { username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  const admin = client();
  await login(admin, ADMIN_USERNAME, ADMIN_PASSWORD);
  const ownerA = client();
  const ownerB = client();
  const joiner = client();
  const userA = await register(ownerA, 'owner.one', 'OwnerPass1');
  const userB = await register(ownerB, 'owner.two', 'OwnerPass2');
  await register(joiner, 'join.er', 'JoinerPass1');
  const created = await ownerA.request('POST', '/api/posts', eventBody({ title: 'Original title' }));
  assert.equal(created.status, 201);
  const runId = created.payload.post.id;

  const listed = await admin.request('GET', '/api/admin/runs');
  assert.equal(listed.payload.runs.length, 6);
  assert.ok(listed.payload.runs.some((run) => run.joinCode === 'CHRUN70'), 'admin sees seed private join code');

  const pastDate = '2020-01-02T03:04:00.000Z';
  const edited = await admin.request('PATCH', `/api/admin/runs/${runId}`, {
    title: 'Edited by admin',
    startsAt: pastDate,
    details: 'รายละเอียดใหม่ทั้งหมดจากผู้ดูแลระบบ',
    pace: '5:30–6:00 นาที/กม.',
    distanceKm: 7.5,
    durationMin: 55,
    locationName: 'สวนใหม่',
    locationAddress: 'ที่อยู่ใหม่',
    lat: 18.79,
    lng: 98.99,
    visibility: 'public',
    joinCode: 'CUSTOM68',
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.payload));
  assert.equal(edited.payload.run.title, 'Edited by admin');
  assert.equal(edited.payload.run.startsAt, pastDate);
  assert.equal(edited.payload.run.distanceKm, 7.5);
  assert.equal(edited.payload.run.durationMin, 55);
  assert.equal(edited.payload.run.location.name, 'สวนใหม่');
  assert.equal(edited.payload.run.visibility, 'public');
  assert.equal(edited.payload.run.joinCode, null, 'public run clears join code');

  const backPrivate = await admin.request('PATCH', `/api/admin/runs/${runId}`, { visibility: 'private' });
  assert.equal(backPrivate.status, 200);
  assert.match(backPrivate.payload.run.joinCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  const regenerated = await admin.request('PATCH', `/api/admin/runs/${runId}`, { regenerateJoinCode: true });
  assert.equal(regenerated.status, 200);
  assert.notEqual(regenerated.payload.run.joinCode, backPrivate.payload.run.joinCode);
  const customCode = await admin.request('PATCH', `/api/admin/runs/${runId}`, { joinCode: 'my-custom-68' });
  assert.equal(customCode.status, 200);
  assert.equal(customCode.payload.run.joinCode, 'MYCUSTOM68');
  assert.equal((await admin.request('PATCH', `/api/admin/runs/${runId}`, { joinCode: 'x' })).status, 400);
  assert.equal((await admin.request('PATCH', `/api/admin/runs/${runId}`, { title: '' })).status, 400);

  const moved = await admin.request('PATCH', `/api/admin/runs/${runId}`, { ownerId: userB.id });
  assert.equal(moved.status, 200, JSON.stringify(moved.payload));
  assert.equal(moved.payload.run.ownerId, userB.id);
  assert.equal(moved.payload.run.hostName, 'owner.two');
  assert.equal(moved.payload.run.participants.find((participant) => participant.userId === userB.id).isHost, true);
  assert.equal(moved.payload.run.participants.find((participant) => participant.userId === userA.id).isHost, false);
  assert.equal((await admin.request('PATCH', `/api/admin/runs/${runId}`, { hostName: 'ห้ามเปลี่ยน' })).status, 400);
  assert.equal((await admin.request('PATCH', `/api/admin/runs/${runId}`, { ownerId: null })).status, 400);
  assert.equal((await admin.request('PATCH', `/api/admin/runs/${runId}`, { ownerId: 'not-a-user' })).status, 400);

  const added = await admin.request('POST', `/api/admin/runs/${runId}/participants`, {
    userId: (await joiner.request('GET', '/api/auth/me')).payload.user.id,
  });
  assert.equal(added.status, 200);
  const joinerUser = (await joiner.request('GET', '/api/auth/me')).payload.user;
  assert.ok(added.payload.run.participants.some((participant) => participant.userId === joinerUser.id));
  assert.equal((await admin.request('POST', `/api/admin/runs/${runId}/participants`, { userId: joinerUser.id })).status, 409);
  assert.equal((await admin.request('POST', `/api/admin/runs/${runId}/participants`, { userId: 'missing' })).status, 400);
  assert.equal(
    (await admin.request('DELETE', `/api/admin/runs/${runId}/participants/${encodeURIComponent(userB.id)}`)).status,
    400,
    'cannot remove the real owner host',
  );
  const removed = await admin.request(
    'DELETE',
    `/api/admin/runs/${runId}/participants/${encodeURIComponent(joinerUser.id)}`,
  );
  assert.equal(removed.status, 200);
  assert.equal(removed.payload.run.participants.some((participant) => participant.userId === joinerUser.id), false);

  const seedHost = listed.payload.runs.find((run) => run.id === 'ang-kaew-morning');
  const seedHostParticipant = seedHost.participants.find((participant) => participant.isHost);
  const removedSeedHost = await admin.request(
    'DELETE',
    `/api/admin/runs/ang-kaew-morning/participants/${encodeURIComponent(seedHostParticipant.key)}`,
  );
  assert.equal(removedSeedHost.status, 200, 'ownerless seed hosts are removable demo participants');
  const seedEdited = await admin.request('PATCH', '/api/admin/runs/ang-kaew-morning', { hostName: 'ชื่อเด็กใหม่' });
  assert.equal(seedEdited.status, 200);
  assert.equal(seedEdited.payload.run.hostName, 'ชื่อเด็กใหม่');

  assert.equal((await admin.request('DELETE', `/api/admin/runs/${runId}`)).status, 204);
  assert.equal((await admin.request('DELETE', '/api/admin/runs/ang-kaew-morning')).status, 204);
  const finalRuns = await admin.request('GET', '/api/admin/runs');
  assert.equal(finalRuns.payload.runs.some((run) => run.id === runId || run.id === 'ang-kaew-morning'), false);
});
