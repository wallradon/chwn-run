import { createApp } from '../server/app.mjs';
import { createSupabaseStore } from '../server/supabase-store.mjs';
import { createSeedPosts } from '../server/seed.mjs';
import { ensureAdminAccount } from '../server/admin-bootstrap.mjs';

/**
 * Vercel serverless entry point for the whole Express API.
 *
 * The Vite frontend stays a static deployment (dist/), while requests under
 * /api/* are rewritten here by vercel.json. A warm function instance keeps the
 * same in-memory store cache as the normal long-running server.
 */
let appPromise = null;

function normalizeRewrittenUrl(req) {
  const rawUrl = req.url || '/api';
  const parsed = new URL(rawUrl, 'https://vercel.local');
  // vercel.json rewrites /api/<rest> to /api/index?apiPath=<rest> so the path
  // survives the rewrite; Express must see its original /api/<rest> URL.
  if (parsed.searchParams.has('apiPath')) {
    const apiPath = parsed.searchParams.get('apiPath') || '';
    parsed.searchParams.delete('apiPath');
    const query = parsed.searchParams.toString();
    req.url = `/api/${apiPath.replace(/^\/+/, '')}${query ? `?${query}` : ''}`;
  }
}

async function initializeApp() {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  const requestedBackend = (process.env.DATA_BACKEND || 'auto').trim().toLowerCase();
  const jwtSecret = (process.env.JWT_SECRET || '').trim();

  if (jwtSecret.length < 32) {
    throw new Error(
      'ต้องตั้งค่า JWT_SECRET ใน Vercel Environment Variables อย่างน้อย 32 ตัวอักษร',
    );
  }
  if (requestedBackend === 'json' || !supabaseUrl || !supabaseKey) {
    throw new Error(
      'Vercel ต้องใช้ Supabase: ตั้งค่า SUPABASE_URL, SUPABASE_SECRET_KEY (หรือ SUPABASE_SERVICE_ROLE_KEY) และ DATA_BACKEND=supabase',
    );
  }

  const store = await createSupabaseStore({
    url: supabaseUrl,
    serviceRoleKey: supabaseKey,
    seedPosts: () => createSeedPosts(new Date()),
  });

  try {
    await ensureAdminAccount(store, {
      username: (process.env.ADMIN_USERNAME || '').trim(),
      password: process.env.ADMIN_PASSWORD || '',
    });
  } catch (error) {
    // The database may already contain an admin whose password was rotated
    // locally. Do not break every API route because bootstrap verification
    // disagrees with an old environment value; login with the DB password
    // still works.
    console.warn(
      'Admin bootstrap skipped:',
      error instanceof Error ? error.message : 'unknown error',
    );
  }

  const { app } = await createApp({
    store,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
  return app;
}

function getApp() {
  if (!appPromise) {
    appPromise = initializeApp().catch((error) => {
      // Allow a later invocation to retry after a transient DB/config error.
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  try {
    normalizeRewrittenUrl(req);
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    if (res.headersSent) return;
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'เซิร์ฟเวอร์ API เริ่มทำงานไม่สำเร็จ',
      }),
    );
  }
}
