import { readFile } from 'node:fs/promises';
import pg from 'pg';

const schemaUrl = new URL('../supabase/schema.sql', import.meta.url);
const schemaSql = await readFile(schemaUrl, 'utf8');

function required(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`ยังไม่ได้ตั้งค่า ${name} ใน .env`);
    process.exit(1);
  }
  return value;
}

let clientConfig;
if ((process.env.SUPABASE_DB_URL || '').trim()) {
  clientConfig = {
    connectionString: process.env.SUPABASE_DB_URL.trim(),
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  };
} else {
  const supabaseUrl = required('SUPABASE_URL');
  const host = required('SUPABASE_DB_HOST');
  const password = required('SUPABASE_DB_PASSWORD');
  const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
  clientConfig = {
    host,
    port: Number(process.env.SUPABASE_DB_PORT) || 5432,
    user: process.env.SUPABASE_DB_USER || `postgres.${projectRef}`,
    password,
    database: process.env.SUPABASE_DB_NAME || 'postgres',
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  };
}

const client = new pg.Client(clientConfig);
try {
  await client.connect();
  await client.query(schemaSql);
  console.log('สร้าง/อัปเดตตาราง users, running_stats, runs, run_participants ใน Supabase สำเร็จ ✓');
} catch (error) {
  console.error('สร้างตารางใน Supabase ไม่สำเร็จ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
