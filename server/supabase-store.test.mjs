import assert from 'node:assert/strict';
import test from 'node:test';
import { createSupabaseStore } from './supabase-store.mjs';

/**
 * Small in-memory stand-in for the Supabase REST client. It implements only
 * the query shapes used by the store, letting us verify that data is split
 * across the four normalized tables and reconciled correctly.
 */
class FakeSupabaseClient {
  tables = {
    users: [],
    running_stats: [],
    runs: [],
    run_participants: [],
  };
  upsertCalls = 0;
  deleteCalls = 0;

  from(table) {
    assert.ok(table in this.tables, `unexpected table ${table}`);
    const client = this;
    return {
      async select(columns) {
        assert.equal(columns, '*');
        return { data: structuredClone(client.tables[table]), error: null };
      },
      async upsert(rows, options) {
        assert.ok(options?.onConflict);
        client.upsertCalls += 1;
        const conflictColumns = options.onConflict.split(',');
        for (const row of rows) {
          const index = client.tables[table].findIndex((existing) =>
            conflictColumns.every((column) => existing[column] === row[column]),
          );
          if (index >= 0) client.tables[table][index] = { ...client.tables[table][index], ...structuredClone(row) };
          else client.tables[table].push(structuredClone(row));
        }
        return { error: null };
      },
      delete() {
        const filters = [];
        const query = {
          eq(column, value) {
            filters.push([column, value]);
            return query;
          },
          then(resolve, reject) {
            return Promise.resolve().then(() => {
              client.deleteCalls += 1;
              client.tables[table] = client.tables[table].filter(
                (row) => !filters.every(([column, value]) => row[column] === value),
              );
              return { error: null };
            }).then(resolve, reject);
          },
        };
        return query;
      },
    };
  }
}

test('supabase store seeds empty normalized tables once and reloads them on restart', async () => {
  const fake = new FakeSupabaseClient();
  let seedCalls = 0;
  const seedPosts = async () => {
    seedCalls += 1;
    return [
      {
        id: 'seed-run',
        title: 'Seed',
        ownerId: 'seed-owner:seed-run',
        hostName: 'Seed Host',
        startsAt: '2026-12-30T00:00:00.000Z',
        details: 'seed detail',
        pace: '6:30',
        distanceKm: 5,
        durationMin: 40,
        location: { name: 'Seed Park', address: '', lat: 18.8, lng: 98.96 },
        visibility: 'public',
        createdAt: '2026-12-28T00:00:00.000Z',
        participants: [{ id: 'seed-host', name: 'Seed Host', joinedAt: '2026-12-28T00:00:00.000Z', isHost: true }],
      },
    ];
  };

  const store = await createSupabaseStore({ client: fake, seedPosts });
  assert.equal(store.backend, 'supabase');
  assert.equal(seedCalls, 1);
  assert.equal(fake.tables.users.length, 0);
  assert.equal(fake.tables.running_stats.length, 0);
  assert.equal(fake.tables.runs.length, 1);
  assert.equal(fake.tables.run_participants.length, 1);
  assert.equal(fake.tables.runs[0].owner_id, null, 'demo seed rows do not pretend to be real accounts');
  assert.equal(fake.tables.runs[0].time_zone, 'Asia/Bangkok');
  assert.equal(fake.tables.run_participants[0].user_id, null);
  assert.equal(store.readAll().version, 3);
  assert.equal(store.readAll().posts[0].id, 'seed-run');

  const secondProcess = await createSupabaseStore({
    client: fake,
    seedPosts: async () => {
      seedCalls += 1;
      return [];
    },
  });
  assert.equal(seedCalls, 1, 'restarting must not reseed existing tables');
  assert.equal(secondProcess.readAll().posts.length, 1);
  assert.equal(fake.tables.runs[0].title, 'Seed');
});

test('supabase store splits accounts, running stats, runs, and participants into separate tables', async () => {
  const fake = new FakeSupabaseClient();
  const store = await createSupabaseStore({ client: fake, seedPosts: async () => [] });

  await store.mutate((draft) => {
    draft.users['user-1'] = {
      id: 'user-1',
      username: 'ploy.run',
      usernameLower: 'ploy.run',
      passwordSalt: 'salt',
      passwordHash: 'hash',
      birthDate: '1995-03-14',
      role: 'admin',
      tokenVersion: 3,
      running: {
        paces: { easy: '6:30–7:00', long: '', tempo: '5:45–6:15', interval: '', recovery: '' },
        heartRateZones: [
          { min: 93, max: 112 },
          { min: 112, max: 131 },
          null,
          { min: null, max: null },
          { min: null, max: null },
        ],
        details: 'วิ่งเพื่อสุขภาพ',
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };
    draft.users['user-2'] = {
      ...draft.users['user-1'],
      id: 'user-2',
      username: 'chill.run',
      usernameLower: 'chill.run',
      role: 'user',
      tokenVersion: 0,
      running: {
        paces: { easy: '', long: '', tempo: '', interval: '', recovery: '' },
        heartRateZones: Array.from({ length: 5 }, () => ({ min: null, max: null })),
        details: '',
      },
    };
    draft.posts.push({
      id: 'private-1',
      ownerId: 'user-1',
      hostName: 'ploy.run',
      title: 'Private run',
      startsAt: '2026-12-30T00:00:00.000Z',
      details: 'private detail',
      pace: '6:30',
      distanceKm: 5,
      durationMin: 40,
      location: { name: 'Park', address: '', lat: 18.8, lng: 98.96 },
      visibility: 'private',
      timeZone: 'America/New_York',
      joinCode: 'ABCD2345',
      createdAt: '2026-01-01T00:00:00.000Z',
      participants: [
        { id: 'user-1', name: 'ploy.run', joinedAt: '2026-01-01T00:00:00.000Z', isHost: true },
        { id: 'user-2', name: 'chill.run', joinedAt: '2026-01-02T00:00:00.000Z', isHost: false },
      ],
    });
    return 'saved';
  });

  assert.equal(fake.upsertCalls, 4, 'one upsert per normalized table');
  assert.equal(fake.tables.users.length, 2);
  assert.equal(fake.tables.users[0].password_hash, 'hash');
  assert.equal(fake.tables.users[0].role, 'admin');
  assert.equal(fake.tables.users[0].token_version, 3);
  assert.equal(fake.tables.running_stats.length, 2);
  const stats = fake.tables.running_stats.find((row) => row.user_id === 'user-1');
  assert.equal(stats.pace_tempo, '5:45–6:15');
  assert.equal(stats.zone1_min, 93);
  assert.equal(stats.zone1_max, 112);
  assert.equal(stats.zone3_min, null);
  assert.equal(fake.tables.runs.length, 1);
  assert.equal(fake.tables.runs[0].owner_id, 'user-1');
  assert.equal(fake.tables.runs[0].join_code, 'ABCD2345');
  assert.equal(fake.tables.runs[0].time_zone, 'America/New_York');
  assert.equal(fake.tables.run_participants.length, 2);
  assert.equal(fake.tables.run_participants[0].participant_key, 'user-1');
  assert.equal(fake.tables.run_participants[0].user_id, 'user-1');
  assert.equal(fake.tables.run_participants[1].is_host, false);

  const restarted = await createSupabaseStore({
    client: fake,
    seedPosts: async () => {
      throw new Error('should not seed');
    },
  });
  const reloaded = restarted.findUser('user-1');
  assert.equal(reloaded.username, 'ploy.run');
  assert.equal(reloaded.role, 'admin');
  assert.equal(reloaded.tokenVersion, 3);
  assert.equal(reloaded.birthDate, '1995-03-14');
  assert.deepEqual(reloaded.running.paces, {
    easy: '6:30–7:00',
    long: '',
    tempo: '5:45–6:15',
    interval: '',
    recovery: '',
  });
  assert.deepEqual(reloaded.running.heartRateZones[2], { min: null, max: null });
  assert.equal(restarted.findPost('private-1').ownerId, 'user-1');
  assert.equal(restarted.findPost('private-1').timeZone, 'America/New_York');
  assert.deepEqual(
    restarted.findPost('private-1').participants.map((participant) => participant.id),
    ['user-1', 'user-2'],
  );
  assert.equal(restarted.findUser('missing'), null);
  assert.equal(restarted.findPost('missing'), null);

  // A participant leaving removes only that membership row.
  await restarted.mutate((draft) => {
    draft.posts[0].participants = draft.posts[0].participants.filter((entry) => entry.id !== 'user-2');
  });
  assert.equal(fake.tables.run_participants.length, 1);
  assert.equal(fake.tables.run_participants[0].participant_key, 'user-1');

  // Deleting a run removes its row (participants cascade in PostgreSQL; the
  // adapter also explicitly removes known participant rows first).
  await restarted.mutate((draft) => {
    draft.posts.splice(0, 1);
  });
  assert.equal(fake.tables.runs.length, 0);
  assert.equal(fake.tables.run_participants.length, 0);
  assert.ok(fake.deleteCalls >= 2);

  await assert.rejects(
    () =>
      restarted.mutate((draft) => {
        draft.posts.push({ id: 'must-not-persist' });
        throw new Error('mutation failed');
      }),
    /mutation failed/,
  );
  assert.equal(fake.tables.runs.length, 0, 'a failed mutation must not write partial changes');
});

test('supabase store explains missing env values and surfaces table/permission errors', async () => {
  await assert.rejects(
    () => createSupabaseStore({ seedPosts: async () => [] }),
    /SUPABASE_URL และคีย์ Supabase/,
  );

  const deniedClient = {
    from(table) {
      return {
        async select() {
          return {
            data: null,
            error: { message: `permission denied for table ${table}`, code: '42501' },
          };
        },
      };
    },
  };
  await assert.rejects(
    () => createSupabaseStore({ client: deniedClient, seedPosts: async () => [] }),
    /อ่านข้อมูลตาราง .* จาก Supabase ไม่สำเร็จ \(42501\): permission denied/,
  );
});
