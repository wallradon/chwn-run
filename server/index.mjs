import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { createStore } from './store.mjs';
import { createSupabaseStore } from './supabase-store.mjs';
import { createSeedPosts } from './seed.mjs';
import { ensureAdminAccount } from './admin-bootstrap.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 8787;
const host = process.env.HOST || '127.0.0.1';
const rawDataFile = process.env.RUN_DATA_FILE || 'data/db.json';
const dataFile = path.isAbsolute(rawDataFile) ? rawDataFile : path.resolve(root, rawDataFile);
const distDir = path.join(root, 'dist');

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  ''
).trim();
const requestedBackend = (process.env.DATA_BACKEND || 'auto').trim().toLowerCase();
const jwtSecret = (process.env.JWT_SECRET || '').trim();
const adminUsername = (process.env.ADMIN_USERNAME || '').trim();
const adminPassword = process.env.ADMIN_PASSWORD || '';

async function openStore() {
  const shouldUseSupabase =
    requestedBackend === 'supabase' ||
    (requestedBackend !== 'json' && Boolean(supabaseUrl && supabaseKey));

  if (shouldUseSupabase) {
    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        'DATA_BACKEND=supabase แต่ยังไม่มี SUPABASE_URL หรือ SUPABASE_SERVICE_ROLE_KEY ใน .env',
      );
    }
    const store = await createSupabaseStore({
      url: supabaseUrl,
      serviceRoleKey: supabaseKey,
      seedPosts: () => createSeedPosts(new Date()),
    });
    return { store, backend: 'supabase' };
  }

  const store = await createStore({
    file: dataFile,
    seedPosts: () => createSeedPosts(new Date()),
  });
  return { store, backend: 'json' };
}

try {
  if (jwtSecret.length < 32) {
    throw new Error(
      'ต้องตั้งค่า JWT_SECRET ใน .env เป็นข้อความสุ่มอย่างน้อย 32 ตัวอักษรก่อนเริ่มเซิร์ฟเวอร์',
    );
  }
  const { store, backend } = await openStore();
  try {
    const admin = await ensureAdminAccount(store, {
      username: adminUsername,
      password: adminPassword,
    });
    if (admin.status === 'created') console.log(`สร้างบัญชีผู้ดูแลระบบแล้ว: ${admin.username}`);
    else if (admin.status === 'promoted') console.log(`ตั้งสิทธิ์ผู้ดูแลระบบให้บัญชีเดิมแล้ว: ${admin.username}`);
    else if (admin.status === 'existing') console.log(`บัญชีผู้ดูแลระบบพร้อมใช้งาน: ${admin.username}`);
    else console.log('ยังไม่ได้ตั้งค่า ADMIN_USERNAME / ADMIN_PASSWORD — ไม่มี admin เริ่มต้น');
  } catch (error) {
    throw new Error(`ตั้งค่าบัญชีผู้ดูแลระบบไม่สำเร็จ: ${error instanceof Error ? error.message : error}`);
  }
  const { app } = await createApp({
    store,
    distDir,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

  app.listen(port, host, () => {
    console.log(`ชวนวิ่ง พร้อมใช้งานที่ http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    if (backend === 'supabase') {
      console.log('ฐานข้อมูล: Supabase (ตาราง users, running_stats, runs, run_participants)');
    } else {
      console.log(`ข้อมูลกิจกรรม: ${dataFile} (โหมด Local JSON)`);
      if (requestedBackend === 'auto' && (!supabaseUrl || !supabaseKey)) {
        console.log('ยังไม่ได้ตั้งค่า Supabase ใน .env — รันต่อด้วยข้อมูลในเครื่องก่อน');
      }
    }
  });
} catch (error) {
  console.error('เริ่มเซิร์ฟเวอร์ไม่สำเร็จ:', error instanceof Error ? error.message : error);
  process.exit(1);
}
