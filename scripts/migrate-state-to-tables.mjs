import { readFile } from 'node:fs/promises';
import pg from 'pg';

function required(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`ยังไม่ได้ตั้งค่า ${name} ใน .env`);
    process.exit(1);
  }
  return value;
}

const supabaseUrl = required('SUPABASE_URL');
const dbHost = required('SUPABASE_DB_HOST');
const dbPassword = required('SUPABASE_DB_PASSWORD');
const projectRef = new URL(supabaseUrl).hostname.split('.')[0];

const client = new pg.Client({
  host: dbHost,
  port: Number(process.env.SUPABASE_DB_PORT) || 5432,
  user: process.env.SUPABASE_DB_USER || `postgres.${projectRef}`,
  password: dbPassword,
  database: process.env.SUPABASE_DB_NAME || 'postgres',
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 15000,
});

try {
  await client.connect();
  const oldTable = await client.query("select to_regclass('public.run_club_state') as name");
  if (!oldTable.rows[0].name) {
    console.log('ไม่มีตาราง run_club_state เดิม — ไม่ต้องย้ายข้อมูล');
    process.exit(0);
  }
  for (const table of ['users', 'running_stats', 'runs', 'run_participants']) {
    const exists = await client.query(`select to_regclass('public.${table}') as name`);
    if (!exists.rows[0].name) {
      throw new Error(`ยังไม่มีตาราง public.${table} — รัน npm run db:push ก่อน`);
    }
  }

  const oldRow = await client.query("select data from public.run_club_state where id = 'main'");
  if (!oldRow.rows.length) {
    console.log('ไม่มีข้อมูลเดิมใน run_club_state — ไม่มีอะไรต้องย้าย');
    process.exit(0);
  }

  const newCounts = await client.query(
    `select
       (select count(*)::int from public.users) as users,
       (select count(*)::int from public.runs) as runs`,
  );
  if (newCounts.rows[0].users !== 0 || newCounts.rows[0].runs !== 0) {
    throw new Error('ตารางใหม่มีข้อมูลอยู่แล้ว — หยุดเพื่อป้องกันการเขียนทับข้อมูล');
  }

  const state = oldRow.rows[0].data || {};
  const users = Object.values(state.users || {});
  const posts = Array.isArray(state.posts) ? state.posts : [];
  const realUserIds = new Set(users.map((user) => user.id));

  await client.query('begin');
  try {
    for (const user of users) {
      await client.query(
        `insert into public.users
          (id, username, username_lower, password_hash, password_salt, birth_date, role, token_version, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          user.id,
          user.username,
          user.usernameLower,
          user.passwordHash,
          user.passwordSalt,
          user.birthDate ?? null,
          user.role === 'admin' ? 'admin' : 'user',
          Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
          user.createdAt,
          user.updatedAt,
        ],
      );

      const running = user.running || {};
      const paces = running.paces || {};
      const zones = Array.isArray(running.heartRateZones) ? running.heartRateZones : [];
      const z = (index, side) => zones[index]?.[side] ?? null;
      await client.query(
        `insert into public.running_stats
          (user_id, pace_easy, pace_long, pace_tempo, pace_interval, pace_recovery,
           zone1_min, zone1_max, zone2_min, zone2_max, zone3_min, zone3_max,
           zone4_min, zone4_max, zone5_min, zone5_max, details, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          user.id,
          paces.easy || '',
          paces.long || '',
          paces.tempo || '',
          paces.interval || '',
          paces.recovery || '',
          z(0, 'min'),
          z(0, 'max'),
          z(1, 'min'),
          z(1, 'max'),
          z(2, 'min'),
          z(2, 'max'),
          z(3, 'min'),
          z(3, 'max'),
          z(4, 'min'),
          z(4, 'max'),
          running.details || '',
          user.updatedAt,
        ],
      );
    }

    let participantCount = 0;
    for (const post of posts) {
      const ownerId = realUserIds.has(post.ownerId) ? post.ownerId : null;
      await client.query(
        `insert into public.runs
          (id, owner_id, host_name, title, starts_at, details, pace, distance_km, duration_min,
           location_name, location_address, lat, lng, visibility, join_code, time_zone, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          post.id,
          ownerId,
          post.hostName,
          post.title,
          post.startsAt,
          post.details,
          post.pace,
          post.distanceKm ?? null,
          post.durationMin ?? null,
          post.location?.name,
          post.location?.address || '',
          post.location?.lat,
          post.location?.lng,
          post.visibility,
          post.joinCode ?? null,
          post.timeZone || 'Asia/Bangkok',
          post.createdAt,
        ],
      );

      for (const participant of post.participants || []) {
        await client.query(
          `insert into public.run_participants
            (run_id, participant_key, user_id, display_name, joined_at, is_host)
           values ($1,$2,$3,$4,$5,$6)`,
          [
            post.id,
            participant.id,
            realUserIds.has(participant.id) ? participant.id : null,
            participant.name,
            participant.joinedAt,
            Boolean(participant.isHost),
          ],
        );
        participantCount += 1;
      }
    }
    await client.query('commit');
    console.log(
      `ย้ายข้อมูลไปตารางแยกสำเร็จ: users=${users.length}, runs=${posts.length}, run_participants=${participantCount}`,
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
} catch (error) {
  console.error('ย้ายข้อมูลไม่สำเร็จ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
