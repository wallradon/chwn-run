import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from './security.mjs';
import {
  emptyRunningStats,
  normalizeUsername,
  validateRegistration,
} from './validation.mjs';

/**
 * Bootstrap the first administrator from ADMIN_USERNAME / ADMIN_PASSWORD in
 * .env. Existing accounts are never silently taken over: if the username is
 * already registered, the supplied password must match before promoting it.
 */
export async function ensureAdminAccount(store, { username, password } = {}) {
  const rawUsername = typeof username === 'string' ? username.trim() : '';
  const rawPassword = typeof password === 'string' ? password : '';
  if (!rawUsername && !rawPassword) return { status: 'skipped' };
  if (!rawUsername || !rawPassword) {
    throw new Error('ต้องตั้งค่า ADMIN_USERNAME และ ADMIN_PASSWORD ให้ครบทั้งคู่');
  }

  const validated = validateRegistration({ username: rawUsername, password: rawPassword, birthDate: null });
  if (Object.keys(validated.errors).length) {
    throw new Error(`ค่า admin ใน .env ไม่ถูกต้อง: ${Object.values(validated.errors).join(' / ')}`);
  }

  const { username: adminUsername, password: adminPassword } = validated.value;
  const usernameLower = normalizeUsername(adminUsername);
  const existing = Object.values(store.readAll().users).find(
    (user) => user.usernameLower === usernameLower,
  );

  if (existing) {
    const passwordMatches = await verifyPassword(
      adminPassword,
      existing.passwordSalt,
      existing.passwordHash,
    );
    if (!passwordMatches) {
      throw new Error(
        `มีบัญชี ${existing.username} อยู่แล้ว แต่ ADMIN_PASSWORD ใน .env ไม่ตรงกับรหัสผ่านของบัญชีนั้น`,
      );
    }
    if (existing.role !== 'admin') {
      await store.mutate((draft) => {
        const user = draft.users[existing.id];
        if (!user) return;
        user.role = 'admin';
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        user.updatedAt = new Date().toISOString();
      });
      return { status: 'promoted', username: existing.username };
    }
    return { status: 'existing', username: existing.username };
  }

  const passwordRecord = await hashPassword(adminPassword);
  const now = new Date().toISOString();
  const id = randomUUID();
  await store.mutate((draft) => {
    const duplicate = Object.values(draft.users).some((user) => user.usernameLower === usernameLower);
    if (duplicate) {
      throw new Error('มีบัญชี admin ชื่อนี้เกิดขึ้นพร้อมกัน กรุณาลองใหม่');
    }
    draft.users[id] = {
      id,
      username: adminUsername,
      usernameLower,
      passwordSalt: passwordRecord.salt,
      passwordHash: passwordRecord.hash,
      birthDate: null,
      running: emptyRunningStats(),
      role: 'admin',
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
    };
  });
  return { status: 'created', username: adminUsername };
}
