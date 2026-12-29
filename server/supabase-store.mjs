import { createClient } from '@supabase/supabase-js';
import { normalizeState } from './store.mjs';
import { emptyRunningStats } from './validation.mjs';

export const SUPABASE_TABLES = ['users', 'running_stats', 'runs', 'run_participants'];

function describeError(error, fallback) {
  if (!error) return fallback;
  const code = typeof error.code === 'string' ? ` (${error.code})` : '';
  return `${fallback}${code}: ${error.message || 'ไม่ทราบสาเหตุ'}`;
}

function isoOrNow(value, fallback = new Date().toISOString()) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function statsFromRow(row) {
  const empty = emptyRunningStats();
  if (!row) return empty;
  return {
    paces: {
      easy: row.pace_easy ?? '',
      long: row.pace_long ?? '',
      tempo: row.pace_tempo ?? '',
      interval: row.pace_interval ?? '',
      recovery: row.pace_recovery ?? '',
    },
    heartRateZones: Array.from({ length: 5 }, (_, index) => {
      const level = index + 1;
      return {
        min: row[`zone${level}_min`] ?? null,
        max: row[`zone${level}_max`] ?? null,
      };
    }),
    details: row.details ?? '',
  };
}

function statsRow(user) {
  const running = user.running || emptyRunningStats();
  const zone = (level, side) => running.heartRateZones?.[level - 1]?.[side] ?? null;
  return {
    user_id: user.id,
    pace_easy: running.paces?.easy ?? '',
    pace_long: running.paces?.long ?? '',
    pace_tempo: running.paces?.tempo ?? '',
    pace_interval: running.paces?.interval ?? '',
    pace_recovery: running.paces?.recovery ?? '',
    zone1_min: zone(1, 'min'),
    zone1_max: zone(1, 'max'),
    zone2_min: zone(2, 'min'),
    zone2_max: zone(2, 'max'),
    zone3_min: zone(3, 'min'),
    zone3_max: zone(3, 'max'),
    zone4_min: zone(4, 'min'),
    zone4_max: zone(4, 'max'),
    zone5_min: zone(5, 'min'),
    zone5_max: zone(5, 'max'),
    details: running.details ?? '',
    updated_at: user.updatedAt ?? new Date().toISOString(),
  };
}

function usersFromRows(userRows, statsRows) {
  const statsByUser = new Map(statsRows.map((row) => [row.user_id, row]));
  const users = {};
  for (const row of userRows) {
    users[row.id] = {
      id: row.id,
      username: row.username,
      usernameLower: row.username_lower,
      passwordHash: row.password_hash,
      passwordSalt: row.password_salt,
      birthDate: dateOnly(row.birth_date),
      running: statsFromRow(statsByUser.get(row.id)),
      role: row.role === 'admin' ? 'admin' : 'user',
      tokenVersion: Number.isInteger(row.token_version) ? row.token_version : 0,
      createdAt: isoOrNow(row.created_at),
      updatedAt: isoOrNow(row.updated_at),
    };
  }
  return users;
}

function postsFromRows(runRows, participantRows) {
  const participantsByRun = new Map();
  for (const row of participantRows) {
    const list = participantsByRun.get(row.run_id) ?? [];
    list.push({
      id: row.participant_key,
      name: row.display_name,
      joinedAt: isoOrNow(row.joined_at),
      isHost: Boolean(row.is_host),
    });
    participantsByRun.set(row.run_id, list);
  }

  return runRows.map((row) => {
    const participants = (participantsByRun.get(row.id) ?? []).sort(
      (a, b) =>
        Number(b.isHost) - Number(a.isHost) ||
        Date.parse(a.joinedAt) - Date.parse(b.joinedAt) ||
        a.id.localeCompare(b.id),
    );
    return {
      id: row.id,
      // Demo seed rows have no account; a synthetic id never matches a real user.
      ownerId: row.owner_id ?? `seed-owner:${row.id}`,
      hostName: row.host_name,
      title: row.title,
      startsAt: isoOrNow(row.starts_at),
      details: row.details,
      pace: row.pace,
      distanceKm: row.distance_km === null || row.distance_km === undefined ? null : Number(row.distance_km),
      durationMin: row.duration_min ?? null,
      location: {
        name: row.location_name,
        address: row.location_address ?? '',
        lat: Number(row.lat),
        lng: Number(row.lng),
      },
      visibility: row.visibility,
      timeZone: row.time_zone || 'Asia/Bangkok',
      ...(row.join_code ? { joinCode: row.join_code } : {}),
      createdAt: isoOrNow(row.created_at),
      participants,
    };
  });
}

/**
 * Supabase-backed store over four normalized tables:
 * users, running_stats, runs, run_participants.
 *
 * The service-role/secret key stays on the server and is loaded from .env. The
 * in-memory snapshot is the read cache for this single-server small-community
 * deployment; mutations are reconciled back to the tables in one operation.
 */
export async function createSupabaseStore({ url, serviceRoleKey, seedPosts, client: providedClient } = {}) {
  let client = providedClient;
  if (!client) {
    if (!url || !serviceRoleKey) {
      throw new Error('ต้องตั้งค่า SUPABASE_URL และคีย์ Supabase ฝั่งเซิร์ฟเวอร์ใน .env');
    }
    client = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  async function selectAll(table) {
    const { data, error } = await client.from(table).select('*');
    if (error) throw new Error(describeError(error, `อ่านข้อมูลตาราง ${table} จาก Supabase ไม่สำเร็จ`));
    return data || [];
  }

  async function upsertRows(table, rows, onConflict) {
    if (!rows.length) return;
    const { error } = await client.from(table).upsert(rows, { onConflict });
    if (error) throw new Error(describeError(error, `บันทึกข้อมูลตาราง ${table} ลง Supabase ไม่สำเร็จ`));
  }

  async function deleteWhere(table, filters) {
    let query = client.from(table).delete();
    for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
    const { error } = await query;
    if (error) throw new Error(describeError(error, `ลบข้อมูลตาราง ${table} จาก Supabase ไม่สำเร็จ`));
  }

  async function persist(nextState, previousState = { users: {}, posts: [] }) {
    const users = Object.values(nextState.users);
    const previousUsers = previousState.users || {};
    const previousPosts = previousState.posts || [];

    const userRows = users.map((user) => ({
      id: user.id,
      username: user.username,
      username_lower: user.usernameLower,
      password_hash: user.passwordHash,
      password_salt: user.passwordSalt,
      birth_date: user.birthDate ?? null,
      role: user.role === 'admin' ? 'admin' : 'user',
      token_version: Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
      created_at: user.createdAt,
      updated_at: user.updatedAt,
    }));
    const runningRows = users.map(statsRow);
    const runRows = nextState.posts.map((post) => ({
      id: post.id,
      owner_id: nextState.users[post.ownerId]?.id ?? null,
      host_name: post.hostName,
      title: post.title,
      starts_at: post.startsAt,
      details: post.details,
      pace: post.pace,
      distance_km: post.distanceKm ?? null,
      duration_min: post.durationMin ?? null,
      location_name: post.location.name,
      location_address: post.location.address ?? '',
      lat: post.location.lat,
      lng: post.location.lng,
      visibility: post.visibility,
      join_code: post.joinCode ?? null,
      time_zone: post.timeZone || 'Asia/Bangkok',
      created_at: post.createdAt,
    }));
    const participantRows = nextState.posts.flatMap((post) =>
      post.participants.map((participant) => ({
        run_id: post.id,
        participant_key: participant.id,
        user_id: nextState.users[participant.id]?.id ?? null,
        display_name: participant.name,
        joined_at: participant.joinedAt,
        is_host: Boolean(participant.isHost),
      })),
    );

    // Parents before children so foreign keys are always satisfied.
    await upsertRows('users', userRows, 'id');
    await upsertRows('running_stats', runningRows, 'user_id');
    await upsertRows('runs', runRows, 'id');
    await upsertRows('run_participants', participantRows, 'run_id,participant_key');

    // Remove rows that disappeared from the state (e.g. a deleted event or a
    // participant who left). Children are removed before parents.
    const removedParticipants = [];
    for (const oldPost of previousPosts) {
      const current = nextState.posts.find((post) => post.id === oldPost.id);
      for (const participant of oldPost.participants || []) {
        if (!current || !current.participants.some((entry) => entry.id === participant.id)) {
          removedParticipants.push({ runId: oldPost.id, key: participant.id });
        }
      }
    }
    for (const removed of removedParticipants) {
      await deleteWhere('run_participants', {
        run_id: removed.runId,
        participant_key: removed.key,
      });
    }

    const removedRunIds = previousPosts
      .filter((post) => !nextState.posts.some((current) => current.id === post.id))
      .map((post) => post.id);
    for (const id of removedRunIds) await deleteWhere('runs', { id });

    const removedUserIds = Object.keys(previousUsers).filter((id) => !nextState.users[id]);
    for (const id of removedUserIds) {
      await deleteWhere('running_stats', { user_id: id });
      await deleteWhere('users', { id });
    }
  }

  const [userRows, statsRows, runRows, participantRows] = await Promise.all([
    selectAll('users'),
    selectAll('running_stats'),
    selectAll('runs'),
    selectAll('run_participants'),
  ]);

  let state;
  if (userRows.length === 0 && runRows.length === 0) {
    // First start on empty tables: seed demo runs. Real accounts and runs on
    // later restarts are loaded from the tables, never reseeded.
    state = normalizeState({ version: 3, users: {}, posts: await seedPosts() }).state;
    await persist(state, { users: {}, posts: [] });
  } else {
    state = normalizeState({
      version: 3,
      users: usersFromRows(userRows, statsRows),
      posts: postsFromRows(runRows, participantRows),
    }).state;
  }

  let queue = Promise.resolve();

  function snapshot() {
    return structuredClone(state);
  }

  return {
    backend: 'supabase',

    readAll() {
      return snapshot();
    },

    findPost(id) {
      const post = state.posts.find((item) => item.id === id);
      return post ? structuredClone(post) : null;
    },

    findUser(id) {
      const user = state.users?.[id];
      return user ? structuredClone(user) : null;
    },

    mutate(mutator) {
      const run = queue.then(async () => {
        const draft = structuredClone(state);
        const result = await mutator(draft);
        await persist(draft, state);
        state = draft;
        return structuredClone(result);
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
