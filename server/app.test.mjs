import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from './app.mjs';
import { createSeedPosts } from './seed.mjs';

const TEST_JWT_SECRET = 'test-jwt-secret-for-chuan-wing-that-is-more-than-32-characters';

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
    return { status: response.status, payload, headers: response.headers };
  }
}

async function boot(t, { seeded = false } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'chuanwing-test-'));
  const dataFile = path.join(dir, 'db.json');
  const { app } = await createApp({
    dataFile,
    jwtSecret: TEST_JWT_SECRET,
    seedPosts: seeded ? (now) => createSeedPosts(now) : () => [],
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    dataFile,
    client: () => new Client(baseUrl),
  };
}

async function register(client, username, password = 'StrongPass1', extra = {}) {
  const result = await client.request('POST', '/api/auth/register', { username, password, ...extra });
  assert.equal(result.status, 201, JSON.stringify(result.payload));
  client.token = result.payload.token;
  return result;
}

async function login(client, username, password) {
  const result = await client.request('POST', '/api/auth/login', { username, password });
  if (result.status === 200) client.token = result.payload.token;
  return result;
}

function publicPostBody(overrides = {}) {
  return {
    title: 'ชวนวิ่งเช้าวันเสาร์',
    startsAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    details: 'วิ่งสบาย ๆ รอบสวน เริ่มพร้อมกันหน้าเวที ไม่ทิ้งกัน',
    pace: '6:30–7:15 นาที/กม.',
    distanceKm: 5,
    durationMin: 40,
    locationName: 'สวนสาธารณะหนองบวกหาด',
    locationAddress: 'อำเภอเมือง จังหวัดปทุมธานี',
    lat: 18.782242,
    lng: 98.9794442,
    visibility: 'public',
    ...overrides,
  };
}

const runningPayload = {
  birthDate: '1995-03-14',
  running: {
    paces: {
      easy: '6:30–7:00',
      long: '6:45–7:30',
      tempo: '5:45–6:15',
      interval: '5:00–5:30',
      recovery: '7:15–8:00',
    },
    heartRateZones: [
      { min: 93, max: 112 },
      { min: 112, max: 131 },
      { min: 131, max: 150 },
      { min: 150, max: 169 },
      { min: 169, max: 188 },
    ],
    details: 'วิ่งมาแล้ว 2 ปี เป้าหมายคือ 10K ใน 60 นาที และอยากวิ่งเทรลให้สนุกขึ้น',
  },
};

test('seeded feed hides private runs, then reveals them only to owners/participants; private fields never leak', async (t) => {
  const { client } = await boot(t, { seeded: true });
  const anonymous = client();

  const unauthorized = await anonymous.request('GET', '/api/auth/me');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.payload.code, 'AUTH_REQUIRED');

  const { status, payload, headers } = await anonymous.request('GET', '/api/posts');
  assert.equal(status, 200);
  assert.equal(payload.posts.length, 4);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.match(headers.get('content-security-policy'), /default-src 'self'.*frame-ancestors 'none'/);

  const first = payload.posts[0];
  assert.equal(first.title, 'ชวนวิ่งอ่างแก้ว มช');
  assert.equal(first.pace, '6:30–7:15 นาที/กม.');
  assert.equal(first.distanceKm, 5);
  assert.equal(first.durationMin, 45);
  assert.equal(first.location.name, 'อ่างแก้ว สวนสาธารณะ');
  assert.equal(first.visibility, 'public');
  assert.equal(first.isOwner, false);
  assert.equal(first.joined, false);
  assert.equal(first.isPast, false);
  assert.equal(first.timeZone, 'Asia/Bangkok');

  const privatePost = payload.posts.find((post) => post.visibility === 'private');
  assert.equal(privatePost, undefined, 'private pins must not appear in the public map feed');
  const serialized = JSON.stringify(payload);
  for (const secret of ['joinCodeHash', 'joinCodeSalt', 'joinCode', 'ownerId', 'CHRUN70', 'passwordHash']) {
    assert.equal(serialized.includes(secret), false, `response must not include ${secret}`);
  }

  const direct = await anonymous.request('GET', '/api/posts/nimman-long-run');
  assert.equal(direct.status, 200, 'a direct link can still be used to enter the join code');
  assert.equal(direct.payload.post.title, 'Private Long Run สายนิมมาน');
  assert.equal('joinCode' in direct.payload.post, false);

  const sitemap = await anonymous.request('GET', '/api/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('content-type'), /application\/xml/);
  assert.match(sitemap.payload, /<loc>https:\/\/chwn-run\.vercel\.app\/<\/loc>/);
  for (const publicPost of payload.posts) {
    assert.ok(sitemap.payload.includes(`/posts/${publicPost.id}`), 'sitemap includes every public event');
  }
  assert.equal(sitemap.payload.includes('nimman-long-run'), false, 'sitemap excludes private events');

  const member = client();
  await register(member, 'member.run');
  const beforeJoin = await member.request('GET', '/api/posts');
  assert.equal(beforeJoin.payload.posts.length, 4);
  const wrong = await member.request('POST', '/api/posts/nimman-long-run/join', { code: 'CMU68' });
  assert.equal(wrong.status, 403, 'the old demo code is no longer valid');
  const joined = await member.request('POST', '/api/posts/nimman-long-run/join', { code: 'chrun70' });
  assert.equal(joined.status, 200, JSON.stringify(joined.payload));
  assert.equal(joined.payload.post.joined, true);
  assert.equal('joinCode' in joined.payload.post, false);
  const memberFeed = await member.request('GET', '/api/posts');
  assert.equal(memberFeed.payload.posts.length, 5);
  assert.ok(memberFeed.payload.posts.some((post) => post.id === 'nimman-long-run'));
  assert.equal(JSON.stringify(memberFeed.payload).includes('CHRUN70'), false);

  const left = await member.request('POST', '/api/posts/nimman-long-run/leave', {});
  assert.equal(left.status, 200);
  const afterLeave = await member.request('GET', '/api/posts');
  assert.equal(afterLeave.payload.posts.length, 4);
});

test('registration requires username + password, hashes the password, issues a JWT, and login works', async (t) => {
  const { client } = await boot(t);
  const api = client();

  const empty = await api.request('POST', '/api/auth/register', {});
  assert.equal(empty.status, 400);
  assert.ok(empty.payload.fields.username);
  assert.ok(empty.payload.fields.password);

  const bad = await api.request('POST', '/api/auth/register', {
    username: 'ab',
    password: 'short',
    birthDate: '2999-01-01',
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.payload.fields.username);
  assert.ok(bad.payload.fields.password);
  assert.ok(bad.payload.fields.birthDate);

  const created = await register(api, 'Ploy.Run', 'StrongPass1');
  const { token, user } = created.payload;
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(user.username, 'Ploy.Run');
  assert.equal(user.birthDate, null);
  assert.deepEqual(user.running.paces, { easy: '', long: '', tempo: '', interval: '', recovery: '' });
  assert.equal(user.running.heartRateZones.length, 5);
  assert.equal(user.running.details, '');
  for (const forbidden of ['password', 'passwordHash', 'passwordSalt', 'usernameLower']) {
    assert.equal(Object.hasOwn(user, forbidden), false);
  }

  const jwtPayload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(jwtPayload.sub, user.id);
  assert.equal(jwtPayload.username, 'Ploy.Run');
  assert.equal(jwtPayload.iss, 'chuan-wing');
  assert.ok(jwtPayload.exp > jwtPayload.iat);

  const me = await api.request('GET', '/api/auth/me');
  assert.equal(me.status, 200);
  assert.deepEqual(me.payload.user, user);

  const duplicate = client();
  const sameName = await duplicate.request('POST', '/api/auth/register', {
    username: 'ploy.run',
    password: 'AnotherPass1',
  });
  assert.equal(sameName.status, 409);
  assert.ok(sameName.payload.fields.username);

  const wrong = await login(duplicate, 'PLOY.RUN', 'WrongPassword1');
  assert.equal(wrong.status, 401);
  assert.equal(wrong.payload.error, 'username หรือรหัสผ่านไม่ถูกต้อง');
  assert.equal(duplicate.token, '');

  const right = await login(duplicate, 'ploy.run', 'StrongPass1');
  assert.equal(right.status, 200);
  assert.equal(right.payload.user.id, user.id);
  assert.ok(right.payload.token);
  assert.equal((await duplicate.request('GET', '/api/auth/me')).status, 200);

  const wrongSecretClient = client();
  wrongSecretClient.token = `${token.slice(0, -3)}bad`;
  assert.equal((await wrongSecretClient.request('GET', '/api/auth/me')).status, 401);
});

test('registration validates optional date of birth and accepts a valid one', async (t) => {
  const { client } = await boot(t);
  const api = client();

  const invalidDate = await api.request('POST', '/api/auth/register', {
    username: 'date.test',
    password: 'StrongPass1',
    birthDate: '2024-02-31',
  });
  assert.equal(invalidDate.status, 400);
  assert.ok(invalidDate.payload.fields.birthDate);

  const created = await register(api, 'date.test', 'StrongPass1', { birthDate: '1995-03-14' });
  assert.equal(created.payload.user.birthDate, '1995-03-14');
});

test('running profile saves paces for five run types, heart-rate zones 1–5, notes, and optional DOB', async (t) => {
  const { client } = await boot(t);
  const api = client();
  await register(api, 'stats.run');

  const anonymous = client();
  const unauthorized = await anonymous.request('PUT', '/api/me/running', runningPayload);
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.payload.code, 'AUTH_REQUIRED');

  const saved = await api.request('PUT', '/api/me/running', runningPayload);
  assert.equal(saved.status, 200, JSON.stringify(saved.payload));
  assert.equal(saved.payload.user.birthDate, '1995-03-14');
  assert.deepEqual(saved.payload.user.running, runningPayload.running);
  assert.deepEqual((await api.request('GET', '/api/auth/me')).payload.user.running, runningPayload.running);

  const cleared = await api.request('PUT', '/api/me/running', {
    birthDate: '',
    running: {
      paces: { easy: '', long: '', tempo: '', interval: '', recovery: '' },
      heartRateZones: Array.from({ length: 5 }, () => ({ min: null, max: null })),
      details: '',
    },
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.payload.user.birthDate, null);
  assert.equal(cleared.payload.user.running.details, '');

  const invalid = await api.request('PUT', '/api/me/running', {
    birthDate: 'still-not-a-date',
    running: {
      paces: { easy: 'ก'.repeat(31), long: '', tempo: '', interval: '', recovery: '' },
      heartRateZones: [
        { min: 120, max: 110 },
        { min: 100, max: null },
        { min: 20, max: 100 },
        { min: null, max: null },
        { min: null, max: null },
      ],
      details: 'ก'.repeat(1001),
    },
  });
  assert.equal(invalid.status, 400);
  for (const field of ['birthDate', 'paceEasy', 'zone1Max', 'zone2Max', 'zone3Min', 'details']) {
    assert.ok(invalid.payload.fields[field], `expected a validation error for ${field}`);
  }

  const afterInvalid = await api.request('GET', '/api/auth/me');
  assert.equal(afterInvalid.payload.user.running.details, '');
});

test('public event: logged-in visitors join with their username, leave, and cannot delete', async (t) => {
  const { client } = await boot(t);
  const host = client();
  const runner = client();
  const anonymous = client();
  await register(host, 'ploy.run');
  await register(runner, 'chill.run');

  const noAuth = await anonymous.request('POST', '/api/posts', publicPostBody());
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.payload.code, 'AUTH_REQUIRED');

  const created = await host.request(
    'POST',
    '/api/posts',
    publicPostBody({ title: 'Public test run', hostName: 'ชื่อปลอม' }),
  );
  assert.equal(created.status, 201);
  const post = created.payload.post;
  assert.equal(post.hostName, 'ploy.run');
  assert.equal(post.isOwner, true);
  assert.equal(post.joined, true);
  assert.equal(post.participantCount, 1);
  assert.equal(post.participants[0].name, 'ploy.run');
  assert.equal(post.participants[0].isHost, true);
  assert.equal(post.participants[0].isYou, true);

  const seenByRunner = await runner.request('GET', `/api/posts/${post.id}`);
  assert.equal(seenByRunner.payload.post.isOwner, false);
  assert.equal(seenByRunner.payload.post.joined, false);
  assert.equal(seenByRunner.payload.post.participants[0].isYou, false);

  const anonymousJoin = await anonymous.request('POST', `/api/posts/${post.id}/join`, {});
  assert.equal(anonymousJoin.status, 401);
  assert.equal(anonymousJoin.payload.code, 'AUTH_REQUIRED');

  const join = await runner.request('POST', `/api/posts/${post.id}/join`, { name: 'ชื่อปลอม' });
  assert.equal(join.status, 200);
  assert.equal(join.payload.post.joined, true);
  assert.equal(join.payload.post.participantCount, 2);
  assert.deepEqual(
    join.payload.post.participants.map((participant) => participant.name),
    ['ploy.run', 'chill.run'],
  );
  assert.equal((await runner.request('POST', `/api/posts/${post.id}/join`, {})).status, 409);

  assert.equal((await runner.request('DELETE', `/api/posts/${post.id}`)).status, 403);
  assert.equal((await host.request('POST', `/api/posts/${post.id}/leave`, {})).status, 400);

  const leave = await runner.request('POST', `/api/posts/${post.id}/leave`, {});
  assert.equal(leave.status, 200);
  assert.equal(leave.payload.post.joined, false);
  assert.equal(leave.payload.post.participantCount, 1);

  assert.equal((await host.request('DELETE', `/api/posts/${post.id}`)).status, 204);
  assert.equal((await host.request('GET', `/api/posts/${post.id}`)).status, 404);
});

test('private event: the server generates a code that only the owner can see, and joining requires it', async (t) => {
  const { client } = await boot(t);
  const host = client();
  const runner = client();
  const anonymous = client();
  await register(host, 'oat.run');
  await register(runner, 'new.run');

  const created = await host.request(
    'POST',
    '/api/posts',
    publicPostBody({
      visibility: 'private',
      title: 'Private test run',
      joinCode: 'CHOICE68',
      hostName: 'ชื่อปลอม',
    }),
  );
  assert.equal(created.status, 201);
  const post = created.payload.post;
  assert.equal(post.visibility, 'private');
  assert.equal(post.hostName, 'oat.run');
  assert.match(post.joinCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  assert.notEqual(post.joinCode, 'CHOICE68');

  const stillOwner = await host.request('GET', `/api/posts/${post.id}`);
  assert.equal(stillOwner.payload.post.joinCode, post.joinCode);
  const asRunner = await runner.request('GET', `/api/posts/${post.id}`);
  assert.equal('joinCode' in asRunner.payload.post, false);
  const runnerFeed = await runner.request('GET', '/api/posts');
  assert.equal(runnerFeed.payload.posts.some((item) => item.id === post.id), false, 'private run hidden before joining');
  assert.equal(JSON.stringify(runnerFeed.payload).includes(post.joinCode), false);
  const anonFeed = await anonymous.request('GET', '/api/posts');
  assert.equal(anonFeed.payload.posts.some((item) => item.id === post.id), false);

  const noCode = await runner.request('POST', `/api/posts/${post.id}/join`, { name: 'ชื่อปลอม' });
  assert.equal(noCode.status, 403);
  const wrongCode = await runner.request('POST', `/api/posts/${post.id}/join`, { code: 'WRONG123' });
  assert.equal(wrongCode.status, 403);

  const anonymousJoin = await anonymous.request('POST', `/api/posts/${post.id}/join`, { code: post.joinCode });
  assert.equal(anonymousJoin.status, 401);
  assert.equal(anonymousJoin.payload.code, 'AUTH_REQUIRED');

  assert.equal((await host.request('GET', `/api/posts/${post.id}`)).payload.post.participantCount, 1);

  const formattedLower = `${post.joinCode.slice(0, 4).toLowerCase()}-${post.joinCode.slice(4).toLowerCase()}`;
  const correct = await runner.request('POST', `/api/posts/${post.id}/join`, {
    code: `  ${formattedLower}  `,
    name: 'ชื่อปลอม',
  });
  assert.equal(correct.status, 200);
  assert.equal(correct.payload.post.joined, true);
  assert.equal(correct.payload.post.participantCount, 2);
  assert.deepEqual(
    correct.payload.post.participants.map((participant) => participant.name),
    ['oat.run', 'new.run'],
  );
  assert.equal('joinCode' in correct.payload.post, false);
  assert.equal(JSON.stringify(correct.payload).includes(post.joinCode), false);
  const memberFeed = await runner.request('GET', '/api/posts');
  assert.ok(memberFeed.payload.posts.some((item) => item.id === post.id), 'participants see the private run on their map');
  assert.equal(JSON.stringify(memberFeed.payload).includes(post.joinCode), false);

  const second = await host.request(
    'POST',
    '/api/posts',
    publicPostBody({ visibility: 'private', title: 'Another private run' }),
  );
  assert.equal(second.status, 201);
  assert.notEqual(second.payload.post.joinCode, post.joinCode);
});

test('private join codes and failed logins are attempt-limited', async (t) => {
  const { client } = await boot(t);
  const host = client();
  const runner = client();
  await register(host, 'owner.run');
  await register(runner, 'try.run');
  const created = await host.request(
    'POST',
    '/api/posts',
    publicPostBody({ visibility: 'private', title: 'Rate-limited run' }),
  );
  assert.equal(created.status, 201);
  const post = created.payload.post;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await runner.request('POST', `/api/posts/${post.id}/join`, { code: 'NOPE2345' });
    assert.equal(result.status, 403);
  }
  assert.equal((await runner.request('POST', `/api/posts/${post.id}/join`, { code: post.joinCode })).status, 429);

  const attacker = client();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await login(attacker, 'owner.run', 'WrongPassword1');
    assert.equal(result.status, 401);
  }
  const blocked = await login(attacker, 'owner.run', 'StrongPass1');
  assert.equal(blocked.status, 429);
});

test('accounts, hashed passwords, stats, and generated codes persist to disk without plaintext passwords', async (t) => {
  const { client, dataFile } = await boot(t);
  const api = client();
  const created = await register(api, 'persist.run', 'StrongPass1', { birthDate: '1995-03-14' });
  const savedStats = await api.request('PUT', '/api/me/running', runningPayload);
  assert.equal(savedStats.status, 200);
  const event = await api.request(
    'POST',
    '/api/posts',
    publicPostBody({ visibility: 'private', title: 'Persisted private run' }),
  );
  assert.equal(event.status, 201);
  const code = event.payload.post.joinCode;

  const onDisk = JSON.parse(await readFile(dataFile, 'utf8'));
  assert.equal(onDisk.version, 3);
  assert.equal(onDisk.posts.length, 1);
  assert.equal(Object.keys(onDisk.users).length, 1);
  assert.equal('profiles' in onDisk, false);
  const storedUser = onDisk.users[created.payload.user.id];
  assert.equal(storedUser.username, 'persist.run');
  assert.equal(storedUser.usernameLower, 'persist.run');
  assert.equal(storedUser.birthDate, '1995-03-14');
  assert.match(storedUser.passwordSalt, /^[0-9a-f]{32}$/);
  assert.match(storedUser.passwordHash, /^[0-9a-f]{128}$/);
  assert.deepEqual(storedUser.running, runningPayload.running);
  assert.equal(JSON.stringify(onDisk).includes('StrongPass1'), false);

  const storedPost = onDisk.posts[0];
  assert.equal(storedPost.joinCode, code);
  assert.equal(storedPost.ownerId, created.payload.user.id);
  assert.equal(storedPost.participants[0].name, 'persist.run');
  assert.equal(storedPost.joinCodeHash, undefined);
});

test('pace is derived from duration and distance when omitted, and timezone follows the chosen meeting point', async (t) => {
  const { client } = await boot(t);
  const api = client();
  await register(api, 'auto.pace');

  const auto = await api.request(
    'POST',
    '/api/posts',
    publicPostBody({
      title: 'Auto pace in New York',
      pace: '',
      distanceKm: 5,
      durationMin: 40,
      locationName: 'Central Park',
      locationAddress: 'New York, NY, USA',
      lat: 40.7128,
      lng: -74.006,
    }),
  );
  assert.equal(auto.status, 201, JSON.stringify(auto.payload));
  assert.equal(auto.payload.post.pace, '8:00 นาที/กม.');
  assert.equal(auto.payload.post.timeZone, 'America/New_York');

  const explicit = await api.request(
    'POST',
    '/api/posts',
    publicPostBody({ title: 'Explicit pace wins', pace: '7:15 นาที/กม.', distanceKm: 5, durationMin: 40 }),
  );
  assert.equal(explicit.status, 201);
  assert.equal(explicit.payload.post.pace, '7:15 นาที/กม.');
  assert.equal(explicit.payload.post.timeZone, 'Asia/Bangkok');

  const decimal = await api.request(
    'POST',
    '/api/posts',
    publicPostBody({ title: 'Decimal distance', pace: '', distanceKm: 7.5, durationMin: 45 }),
  );
  assert.equal(decimal.status, 201);
  assert.equal(decimal.payload.post.pace, '6:00 นาที/กม.');

  const missingDuration = await api.request(
    'POST',
    '/api/posts',
    publicPostBody({ title: 'No duration no pace', pace: '', distanceKm: 5, durationMin: null }),
  );
  assert.equal(missingDuration.status, 400);
  assert.ok(missingDuration.payload.fields.pace);
});

test('run owner edits own event details, while other users cannot; visibility changes preserve/manage the code correctly', async (t) => {
  const { client } = await boot(t, { seeded: true });
  const owner = client();
  const other = client();
  const anonymous = client();
  await register(owner, 'edit.owner');
  await register(other, 'edit.other');
  const created = await owner.request('POST', '/api/posts', publicPostBody({ title: 'Before the edit' }));
  assert.equal(created.status, 201);
  const id = created.payload.post.id;
  const startsAt = new Date(Date.now() + 5 * 86400000).toISOString();

  assert.equal((await anonymous.request('PATCH', `/api/posts/${id}`, { title: 'Hacked title' })).status, 401);
  assert.equal((await other.request('PATCH', `/api/posts/${id}`, { title: 'Hacked title' })).status, 403);

  const edited = await owner.request('PATCH', `/api/posts/${id}`, {
    title: 'Owner edited run',
    startsAt,
    details: 'รายละเอียดกิจกรรมที่เจ้าของแก้ไขด้วยตัวเองทั้งหมด',
    pace: '',
    distanceKm: 6,
    durationMin: 36,
    locationName: 'Central Park',
    locationAddress: 'New York, NY, USA',
    lat: 40.7128,
    lng: -74.006,
    visibility: 'private',
    // Privileged admin-only fields must not be accepted through this route.
    ownerId: 'not-a-real-owner',
    hostName: 'ชื่อปลอม',
    joinCode: 'HACKED68',
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.payload));
  const post = edited.payload.post;
  assert.equal(post.title, 'Owner edited run');
  assert.equal(post.startsAt, startsAt);
  assert.equal(post.pace, '6:00 นาที/กม.');
  assert.equal(post.timeZone, 'America/New_York');
  assert.equal(post.location.name, 'Central Park');
  assert.equal(post.visibility, 'private');
  assert.equal(post.hostName, 'edit.owner');
  assert.equal(post.isOwner, true);
  assert.equal(post.participantCount, 1, 'editing must not alter the participant list');
  assert.match(post.joinCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  assert.notEqual(post.joinCode, 'HACKED68');

  const code = post.joinCode;
  const second = await owner.request('PATCH', `/api/posts/${id}`, { title: 'Still private' });
  assert.equal(second.status, 200);
  assert.equal(second.payload.post.joinCode, code, 'editing while private keeps the same invite code');
  assert.equal(second.payload.post.timeZone, 'America/New_York');
  assert.equal(second.payload.post.pace, '6:00 นาที/กม.');

  assert.equal((await other.request('POST', `/api/posts/${id}/join`, { code })).status, 200);
  const toPublic = await owner.request('PATCH', `/api/posts/${id}`, { visibility: 'public' });
  assert.equal(toPublic.status, 200);
  assert.equal('joinCode' in toPublic.payload.post, false, 'public run clears the code');
  assert.equal(toPublic.payload.post.participantCount, 2, 'existing participants are preserved');

  const backPrivate = await owner.request('PATCH', `/api/posts/${id}`, { visibility: 'private' });
  assert.equal(backPrivate.status, 200);
  assert.match(backPrivate.payload.post.joinCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  assert.notEqual(backPrivate.payload.post.joinCode, code);
  assert.equal((await other.request('GET', '/api/posts')).payload.posts.some((item) => item.id === id), true);
  assert.equal((await owner.request('PATCH', '/api/posts/ang-kaew-morning', { title: 'Not mine' })).status, 403);
  const invalid = await owner.request('PATCH', `/api/posts/${id}`, { title: '' });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.payload.fields.title);
});

test('private rooms can be joined with only an invite code, idempotently, without exposing them to non-members', async (t) => {
  const { client } = await boot(t);
  const host = client();
  const joiner = client();
  const noisy = client();
  const anonymous = client();
  await register(host, 'host.private');
  await register(joiner, 'joiner.private');
  await register(noisy, 'noisy.private');

  const created = await host.request(
    'POST',
    '/api/posts',
    publicPostBody({ visibility: 'private', title: 'Code only room' }),
  );
  assert.equal(created.status, 201);
  const { id, joinCode: code } = created.payload.post;
  assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);

  assert.equal((await anonymous.request('POST', '/api/posts/join-by-code', { code })).status, 401);
  const invalid = await joiner.request('POST', '/api/posts/join-by-code', { code: 'x' });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.payload.fields.code);
  const wrong = await joiner.request('POST', '/api/posts/join-by-code', { code: 'NOPE99' });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.payload.code, 'INVALID_JOIN_CODE');
  assert.ok(wrong.payload.fields.code);
  const before = await joiner.request('GET', '/api/posts');
  assert.equal(before.payload.posts.some((post) => post.id === id), false);

  const formatted = `${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()}`;
  const joined = await joiner.request('POST', '/api/posts/join-by-code', { code: formatted });
  assert.equal(joined.status, 200, JSON.stringify(joined.payload));
  assert.equal(joined.payload.post.id, id);
  assert.equal(joined.payload.post.joined, true);
  assert.equal(joined.payload.post.participantCount, 2);
  assert.equal('joinCode' in joined.payload.post, false);
  assert.deepEqual(
    joined.payload.post.participants.map((participant) => participant.name),
    ['host.private', 'joiner.private'],
  );

  const again = await joiner.request('POST', '/api/posts/join-by-code', { code });
  assert.equal(again.status, 200);
  assert.equal(again.payload.post.participantCount, 2, 'joining by code is idempotent');
  const memberFeed = await joiner.request('GET', '/api/posts');
  assert.ok(memberFeed.payload.posts.some((post) => post.id === id));
  assert.equal(JSON.stringify(memberFeed.payload).includes(code), false);
  const anonFeed = await anonymous.request('GET', '/api/posts');
  assert.equal(anonFeed.payload.posts.some((post) => post.id === id), false);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failed = await noisy.request('POST', '/api/posts/join-by-code', { code: `BAD${attempt}XY` });
    assert.equal(failed.status, 403);
  }
  assert.equal((await noisy.request('POST', '/api/posts/join-by-code', { code })).status, 429);
});

test('malformed JSON is rejected cleanly and unknown API routes stay JSON 404s', async (t) => {
  const { client } = await boot(t);
  const api = client();
  const malformed = await api.request('POST', '/api/posts', '{"title":');
  assert.equal(malformed.status, 400);
  assert.ok(malformed.payload.error);
  const unknown = await api.request('GET', '/api/not-a-real-route');
  assert.equal(unknown.status, 404);
});
