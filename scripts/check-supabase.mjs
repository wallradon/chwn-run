import { createClient } from '@supabase/supabase-js';

const TABLES = ['users', 'running_stats', 'runs', 'run_participants'];

const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();

if (!url || !key) {
  console.error('ยังไม่ได้ตั้งค่า SUPABASE_URL และคีย์ Supabase ฝั่งเซิร์ฟเวอร์ใน .env');
  console.error('กรอกค่าจาก Supabase Dashboard -> Project Settings -> API แล้วรัน npm run db:check อีกครั้ง');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const counts = {};
for (const table of TABLES) {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
  if (error) {
    console.error(`เชื่อมต่อตาราง ${table} ไม่สำเร็จ:`, error.message, error.code ? `(${error.code})` : '');
    console.error('ตรวจสอบ URL/key และรัน `npm run db:push` หรือไฟล์ supabase/schema.sql ก่อน');
    process.exit(1);
  }
  counts[table] = count ?? 0;
}

console.log('เชื่อมต่อ Supabase สำเร็จ ✓');
console.log(
  `ตารางพร้อมใช้งาน: users=${counts.users}, running_stats=${counts.running_stats}, runs=${counts.runs}, run_participants=${counts.run_participants}`,
);
if (counts.users === 0 && counts.runs === 0) {
  console.log('ฐานข้อมูลยังว่าง — เซิร์ฟเวอร์จะสร้างกิจกรรมตั้งต้น 5 รายการเมื่อเริ่มครั้งแรก');
}
