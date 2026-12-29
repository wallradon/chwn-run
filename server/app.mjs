import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createStore } from './store.mjs';
import { createSeedPosts } from './seed.mjs';
import {
  generateJoinCode,
  hashPassword,
  normalizeJoinCode,
  verifyJoinCode,
  verifyPassword,
} from './security.mjs';
import {
  ApiError,
  emptyRunningStats,
  normalizeUsername,
  validateCreatePost,
  validateAdminRunUpdate,
  validateAdminUserUpdate,
  validateLogin,
  validateOwnerRunUpdate,
  validateRegistration,
  validateRunningProfile,
} from './validation.mjs';

const JWT_ISSUER = 'chuan-wing';
const MAX_CODE_ATTEMPTS = 5;
const CODE_ATTEMPT_WINDOW = 10 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_ATTEMPT_WINDOW = 10 * 60 * 1000;

function isPast(post, now = Date.now()) {
  return Date.parse(post.startsAt) <= now;
}

export function publicUser(user) {
  const running = user.running || {};
  const empty = emptyRunningStats();
  return {
    id: user.id,
    username: user.username,
    role: user.role === 'admin' ? 'admin' : 'user',
    birthDate: user.birthDate ?? null,
    running: {
      paces: { ...empty.paces, ...(running.paces || {}) },
      heartRateZones: Array.from({ length: 5 }, (_, index) => ({
        min: running.heartRateZones?.[index]?.min ?? null,
        max: running.heartRateZones?.[index]?.max ?? null,
      })),
      details: running.details || '',
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function adminUserView(user, state) {
  return {
    ...publicUser(user),
    ownedRunCount: state.posts.filter((post) => post.ownerId === user.id).length,
    joinedRunCount: state.posts.filter((post) =>
      post.participants.some((participant) => participant.id === user.id),
    ).length,
  };
}

function adminRunView(post, state) {
  const owner = state.users[post.ownerId];
  return {
    id: post.id,
    title: post.title,
    startsAt: post.startsAt,
    details: post.details,
    pace: post.pace,
    distanceKm: post.distanceKm,
    durationMin: post.durationMin,
    location: {
      name: post.location.name,
      address: post.location.address,
      lat: post.location.lat,
      lng: post.location.lng,
    },
    visibility: post.visibility,
    hostName: post.hostName,
    ownerId: owner ? owner.id : null,
    joinCode: post.joinCode ?? null,
    timeZone: post.timeZone || 'Asia/Bangkok',
    createdAt: post.createdAt,
    isPast: isPast(post),
    participantCount: post.participants.length,
    participants: post.participants.map((participant) => ({
      key: participant.id,
      userId: state.users[participant.id]?.id ?? null,
      name: participant.name,
      joinedAt: participant.joinedAt,
      isHost: Boolean(participant.isHost),
    })),
  };
}

/**
 * The only post shape that leaves the API. Account ids never leave the server.
 * A private event's join code is visible only to its owner.
 */
export function toPublicPost(post, userId = null, now = Date.now()) {
  const isOwner = Boolean(userId) && post.ownerId === userId;
  return {
    id: post.id,
    title: post.title,
    startsAt: post.startsAt,
    details: post.details,
    pace: post.pace,
    distanceKm: post.distanceKm,
    durationMin: post.durationMin,
    location: {
      name: post.location.name,
      address: post.location.address,
      lat: post.location.lat,
      lng: post.location.lng,
    },
    visibility: post.visibility,
    hostName: post.hostName,
    timeZone: post.timeZone || 'Asia/Bangkok',
    createdAt: post.createdAt,
    participantCount: post.participants.length,
    participants: post.participants.map((participant) => ({
      name: participant.name,
      joinedAt: participant.joinedAt,
      isHost: Boolean(participant.isHost),
      isYou: Boolean(userId) && participant.id === userId,
    })),
    isOwner,
    joined: Boolean(userId) && post.participants.some((participant) => participant.id === userId),
    isPast: isPast(post, now),
    ...(isOwner && post.visibility === 'private' && typeof post.joinCode === 'string'
      ? { joinCode: post.joinCode }
      : {}),
  };
}

function compareUpcoming(a, b) {
  return Date.parse(a.startsAt) - Date.parse(b.startsAt);
}

function readBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

export async function createApp({
  dataFile,
  distDir,
  seedPosts = createSeedPosts,
  store: providedStore,
  jwtSecret,
  jwtExpiresIn = process.env.JWT_EXPIRES_IN || '7d',
} = {}) {
  if (!providedStore && !dataFile) throw new Error('dataFile or store is required');
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
    throw new Error('jwtSecret must be a string of at least 32 characters');
  }

  const store =
    providedStore ?? (await createStore({ file: dataFile, seedPosts: () => seedPosts(new Date()) }));
  const app = express();
  const failedCodeAttempts = new Map();
  const failedLoginAttempts = new Map();

  function issueToken(user) {
    return jwt.sign(
      { sub: user.id, username: user.username, tv: user.tokenVersion ?? 0 },
      jwtSecret,
      {
      algorithm: 'HS256',
      expiresIn: jwtExpiresIn,
      issuer: JWT_ISSUER,
      },
    );
  }

  function authenticate(req) {
    const token = readBearerToken(req);
    if (!token) return null;
    try {
      const payload = jwt.verify(token, jwtSecret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
      });
      if (typeof payload === 'string' || typeof payload.sub !== 'string') return null;
      const user = store.findUser(payload.sub);
      if (!user) return null;
      const tokenVersion = Number.isInteger(payload.tv) ? payload.tv : 0;
      return tokenVersion === (user.tokenVersion ?? 0) ? user : null;
    } catch {
      return null;
    }
  }

  function requireUser(req) {
    if (!req.authUser) {
      throw new ApiError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน', { code: 'AUTH_REQUIRED' });
    }
    return req.authUser;
  }

  function requireAdmin(req) {
    const user = requireUser(req);
    if (user.role !== 'admin') {
      throw new ApiError(403, 'ต้องมีสิทธิ์ผู้ดูแลระบบเท่านั้น', { code: 'ADMIN_REQUIRED' });
    }
    return user;
  }

  function adminCount(state) {
    return Object.values(state.users).filter((user) => user.role === 'admin').length;
  }

  function nextUniqueJoinCode(state) {
    let joinCode = generateJoinCode();
    while (
      state.posts.some(
        (existing) =>
          existing.visibility === 'private' && verifyJoinCode(joinCode, existing.joinCode),
      )
    ) {
      joinCode = generateJoinCode();
    }
    return joinCode;
  }

  function recordLoginFailure(key) {
    const previous = failedLoginAttempts.get(key);
    const current =
      previous && previous.resetAt > Date.now()
        ? previous
        : { count: 0, resetAt: Date.now() + LOGIN_ATTEMPT_WINDOW };
    current.count += 1;
    failedLoginAttempts.set(key, current);
  }

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; font-src 'self' data:; connect-src 'self' https://nominatim.openstreetmap.org; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use((req, res, next) => {
    req.authUser = authenticate(req);
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'chuan-wing', auth: 'jwt' });
  });

  app.get('/api/sitemap.xml', (req, res, next) => {
    try {
      const site = (process.env.SITE_URL || 'https://chwn-run.vercel.app').replace(/\/+$/, '');
      const escapeXml = (value) =>
        String(value)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
          .replaceAll("'", '&apos;');
      const urls = [
        `  <url><loc>${escapeXml(`${site}/`)}</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...store
          .readAll()
          .posts.filter((post) => post.visibility === 'public')
          .map((post) => {
            const loc = escapeXml(`${site}/posts/${encodeURIComponent(post.id)}`);
            const lastmod = escapeXml(post.createdAt);
            return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
          }),
      ];
      res
        .type('application/xml')
        .set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
        );
    } catch (error) {
      next(error);
    }
  });

  // ------------------------------------------------------------------------
  // Accounts: username + password, JWT bearer token
  // ------------------------------------------------------------------------
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const { value, errors } = validateRegistration(req.body);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบข้อมูลลงทะเบียนอีกครั้ง', { fields: errors });
      }

      const passwordRecord = await hashPassword(value.password);
      const now = new Date().toISOString();
      const id = randomUUID();
      const usernameLower = normalizeUsername(value.username);
      const user = await store.mutate((draft) => {
        if (!draft.users || typeof draft.users !== 'object') draft.users = {};
        const duplicate = Object.values(draft.users).some(
          (existing) => existing.usernameLower === usernameLower,
        );
        if (duplicate) {
          throw new ApiError(409, 'username นี้ถูกใช้งานแล้ว', {
            fields: { username: 'มีผู้ใช้ username นี้แล้ว กรุณาเลือกชื่ออื่น' },
          });
        }
        const created = {
          id,
          username: value.username,
          usernameLower,
          passwordSalt: passwordRecord.salt,
          passwordHash: passwordRecord.hash,
          birthDate: value.birthDate,
          running: emptyRunningStats(),
          role: 'user',
          tokenVersion: 0,
          createdAt: now,
          updatedAt: now,
        };
        draft.users[id] = created;
        return created;
      });

      res.status(201).json({ token: issueToken(user), user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { value, errors } = validateLogin(req.body);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณากรอก username และรหัสผ่าน', { fields: errors });
      }

      const attemptKey = `${req.ip}:${value.username}`;
      const attempt = failedLoginAttempts.get(attemptKey);
      if (attempt && attempt.resetAt > Date.now() && attempt.count >= MAX_LOGIN_ATTEMPTS) {
        throw new ApiError(429, 'เข้าสู่ระบบผิดพลาดหลายครั้งเกินไป กรุณารอประมาณ 10 นาทีแล้วลองใหม่');
      }

      const user = Object.values(store.readAll().users).find(
        (candidate) => candidate.usernameLower === value.username,
      );
      if (!user) {
        // Pay the same password-hashing cost for unknown usernames so response
        // timing does not reveal whether an account exists.
        await hashPassword(value.password);
        recordLoginFailure(attemptKey);
        throw new ApiError(401, 'username หรือรหัสผ่านไม่ถูกต้อง');
      }

      const passwordOk = await verifyPassword(value.password, user.passwordSalt, user.passwordHash);
      if (!passwordOk) {
        recordLoginFailure(attemptKey);
        throw new ApiError(401, 'username หรือรหัสผ่านไม่ถูกต้อง');
      }

      failedLoginAttempts.delete(attemptKey);
      res.json({ token: issueToken(user), user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/auth/me', (req, res, next) => {
    try {
      const user = requireUser(req);
      res.json({ user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/me/running', async (req, res, next) => {
    try {
      const user = requireUser(req);
      const { value, errors } = validateRunningProfile(req.body);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบสถิติการวิ่งอีกครั้ง', { fields: errors });
      }
      const now = new Date().toISOString();
      const updated = await store.mutate((draft) => {
        const current = draft.users?.[user.id];
        if (!current) {
          throw new ApiError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน', { code: 'AUTH_REQUIRED' });
        }
        const nextUser = {
          ...current,
          birthDate: value.birthDate,
          running: value.running,
          updatedAt: now,
        };
        draft.users[user.id] = nextUser;
        return nextUser;
      });
      res.json({ user: publicUser(updated) });
    } catch (error) {
      next(error);
    }
  });

  // ------------------------------------------------------------------------
  // Admin console API — every route below requires role === "admin"
  // ------------------------------------------------------------------------
  app.get('/api/admin/summary', (req, res, next) => {
    try {
      requireAdmin(req);
      const state = store.readAll();
      const now = Date.now();
      res.json({
        summary: {
          users: Object.keys(state.users).length,
          admins: adminCount(state),
          runs: state.posts.length,
          upcomingRuns: state.posts.filter((post) => !isPast(post, now)).length,
          participants: state.posts.reduce((total, post) => total + post.participants.length, 0),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/users', (req, res, next) => {
    try {
      requireAdmin(req);
      const state = store.readAll();
      const users = Object.values(state.users)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .map((user) => adminUserView(user, state));
      res.json({ users });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/users/:id', async (req, res, next) => {
    try {
      const admin = requireAdmin(req);
      const targetId = req.params.id;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const existing = store.findUser(targetId);
      if (!existing) throw new ApiError(404, 'ไม่พบผู้ใช้นี้');
      const { value, errors } = validateAdminUserUpdate(body, existing);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบข้อมูลผู้ใช้อีกครั้ง', { fields: errors });
      }

      const newUsername = value.username ?? existing.username;
      const newUsernameLower = normalizeUsername(newUsername);
      const newRole = value.role ?? existing.role;
      const roleChanged = newRole !== existing.role;
      const passwordProvided = Object.hasOwn(value, 'password');
      const passwordRecord = passwordProvided ? await hashPassword(value.password) : null;
      const now = new Date().toISOString();

      const updated = await store.mutate((draft) => {
        const current = draft.users[targetId];
        if (!current) throw new ApiError(404, 'ไม่พบผู้ใช้นี้');
        if (targetId === admin.id && newRole !== 'admin') {
          throw new ApiError(400, 'ไม่สามารถลดสิทธิ์ของบัญชีตัวเองได้');
        }
        if (current.role === 'admin' && newRole !== 'admin' && adminCount(draft) <= 1) {
          throw new ApiError(409, 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
        }
        const duplicate = Object.values(draft.users).some(
          (user) => user.id !== targetId && user.usernameLower === newUsernameLower,
        );
        if (duplicate) {
          throw new ApiError(409, 'username นี้ถูกใช้งานแล้ว', {
            fields: { username: 'มีผู้ใช้ username นี้แล้ว กรุณาเลือกชื่ออื่น' },
          });
        }

        const nextUser = {
          ...current,
          username: newUsername,
          usernameLower: newUsernameLower,
          birthDate: value.birthDate,
          running: value.running,
          role: newRole,
          updatedAt: now,
        };
        if (passwordRecord) {
          nextUser.passwordSalt = passwordRecord.salt;
          nextUser.passwordHash = passwordRecord.hash;
        }
        if (passwordProvided || roleChanged) {
          nextUser.tokenVersion = (current.tokenVersion ?? 0) + 1;
        }
        draft.users[targetId] = nextUser;

        if (newUsername !== current.username) {
          for (const post of draft.posts) {
            if (post.ownerId === targetId) post.hostName = newUsername;
            for (const participant of post.participants) {
              if (participant.id === targetId) participant.name = newUsername;
            }
          }
        }
        return nextUser;
      });

      res.json({ user: adminUserView(updated, store.readAll()) });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/admin/users/:id', async (req, res, next) => {
    try {
      const admin = requireAdmin(req);
      const targetId = req.params.id;
      await store.mutate((draft) => {
        const target = draft.users[targetId];
        if (!target) throw new ApiError(404, 'ไม่พบผู้ใช้นี้');
        if (targetId === admin.id) {
          throw new ApiError(400, 'ไม่สามารถลบบัญชีของตัวเองได้');
        }
        if (target.role === 'admin' && adminCount(draft) <= 1) {
          throw new ApiError(409, 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
        }
        const ownedRunIds = new Set(
          draft.posts.filter((post) => post.ownerId === targetId).map((post) => post.id),
        );
        draft.posts = draft.posts.filter((post) => !ownedRunIds.has(post.id));
        for (const post of draft.posts) {
          post.participants = post.participants.filter((participant) => participant.id !== targetId);
        }
        delete draft.users[targetId];
      });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/runs', (req, res, next) => {
    try {
      requireAdmin(req);
      const state = store.readAll();
      const runs = state.posts.slice().sort(compareUpcoming).map((post) => adminRunView(post, state));
      res.json({ runs });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/runs/:id', async (req, res, next) => {
    try {
      requireAdmin(req);
      const runId = req.params.id;
      const existing = store.findPost(runId);
      if (!existing) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { value, errors } = validateAdminRunUpdate(body, existing);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบข้อมูลกิจกรรมอีกครั้ง', { fields: errors });
      }
      const now = new Date().toISOString();

      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === runId);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        const currentOwner = draft.users[post.ownerId] ?? null;
        const selectedOwner =
          value.ownerIdProvided && value.ownerId ? draft.users[value.ownerId] ?? null : null;
        if (value.ownerIdProvided && value.ownerId && !selectedOwner) {
          throw new ApiError(400, 'ไม่พบผู้ใช้ที่เป็นเจ้าของกิจกรรมใหม่', {
            fields: { ownerId: 'ไม่พบผู้ใช้ที่เป็นเจ้าของกิจกรรมใหม่' },
          });
        }
        if (value.ownerIdProvided && value.ownerId === null && currentOwner) {
          throw new ApiError(400, 'ไม่สามารถล้างเจ้าของกิจกรรมจริงได้ กรุณาโอนเจ้าของหรือลบกิจกรรม', {
            fields: { ownerId: 'ต้องเลือกเจ้าของใหม่' },
          });
        }
        const willHaveRealOwner = Boolean(selectedOwner || (!value.ownerIdProvided && currentOwner));
        if (value.hostNameProvided && willHaveRealOwner) {
          throw new ApiError(400, 'ชื่อผู้ชวนของกิจกรรมที่มีเจ้าของจะใช้ username ของเจ้าของ', {
            fields: { hostName: 'ไม่สามารถแก้ชื่อผู้ชวนของกิจกรรมที่มีเจ้าของได้' },
          });
        }

        if (value.hostNameProvided && !willHaveRealOwner) {
          post.hostName = value.hostName;
        }
        if (value.ownerIdProvided && selectedOwner) {
          if (!currentOwner || currentOwner.id !== selectedOwner.id) {
            for (const participant of post.participants) participant.isHost = false;
            const existingParticipant = post.participants.find(
              (participant) => participant.id === selectedOwner.id,
            );
            if (existingParticipant) {
              existingParticipant.name = selectedOwner.username;
              existingParticipant.isHost = true;
            } else {
              post.participants.push({
                id: selectedOwner.id,
                name: selectedOwner.username,
                joinedAt: now,
                isHost: true,
              });
            }
          }
          post.ownerId = selectedOwner.id;
          post.hostName = selectedOwner.username;
        } else if (currentOwner) {
          post.hostName = currentOwner.username;
        }

        post.title = value.title;
        post.startsAt = value.startsAt;
        post.details = value.details;
        post.pace = value.pace;
        post.distanceKm = value.distanceKm;
        post.durationMin = value.durationMin;
        post.location = {
          name: value.locationName,
          address: value.locationAddress,
          lat: value.lat,
          lng: value.lng,
        };
        post.visibility = value.visibility;
        post.timeZone = value.timeZone;
        if (post.visibility === 'public') {
          delete post.joinCode;
        } else if (value.regenerateJoinCode) {
          post.joinCode = nextUniqueJoinCode(draft);
        } else if (value.joinCodeProvided && value.joinCode) {
          post.joinCode = value.joinCode;
        } else if (!post.joinCode) {
          post.joinCode = nextUniqueJoinCode(draft);
        }
        return post;
      });

      res.json({ run: adminRunView(updated, store.readAll()) });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/admin/runs/:id', async (req, res, next) => {
    try {
      requireAdmin(req);
      await store.mutate((draft) => {
        const index = draft.posts.findIndex((post) => post.id === req.params.id);
        if (index === -1) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        draft.posts.splice(index, 1);
      });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/runs/:id/participants', async (req, res, next) => {
    try {
      requireAdmin(req);
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (typeof body.userId !== 'string' || !body.userId) {
        throw new ApiError(400, 'กรุณาเลือกผู้ใช้ที่จะเพิ่มเข้าสู่กิจกรรม', {
          fields: { userId: 'กรุณาเลือกผู้ใช้' },
        });
      }
      const now = new Date().toISOString();
      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === req.params.id);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        const target = draft.users[body.userId];
        if (!target) {
          throw new ApiError(400, 'ไม่พบผู้ใช้นี้', {
            fields: { userId: 'ไม่พบผู้ใช้ที่จะเพิ่ม' },
          });
        }
        if (post.participants.some((participant) => participant.id === target.id)) {
          throw new ApiError(409, 'ผู้ใช้นี้อยู่ในรายชื่อผู้เข้าร่วมแล้ว');
        }
        post.participants.push({
          id: target.id,
          name: target.username,
          joinedAt: now,
          isHost: post.ownerId === target.id,
        });
        return post;
      });
      res.json({ run: adminRunView(updated, store.readAll()) });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/admin/runs/:id/participants/:participantKey', async (req, res, next) => {
    try {
      requireAdmin(req);
      const { id: runId, participantKey } = req.params;
      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === runId);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        const index = post.participants.findIndex((participant) => participant.id === participantKey);
        if (index === -1) throw new ApiError(404, 'ไม่พบผู้เข้าร่วมนี้ในกิจกรรม');
        const participant = post.participants[index];
        if (
          participant.isHost &&
          post.ownerId === participant.id &&
          Boolean(draft.users[post.ownerId])
        ) {
          throw new ApiError(
            400,
            'ไม่สามารถลบเจ้าของกิจกรรมออกจากรายชื่อผู้เข้าร่วมได้ กรุณาโอนเจ้าของหรือลบกิจกรรมก่อน',
          );
        }
        post.participants.splice(index, 1);
        return post;
      });
      res.json({ run: adminRunView(updated, store.readAll()) });
    } catch (error) {
      next(error);
    }
  });

  // ------------------------------------------------------------------------
  // Public feed and event details
  // ------------------------------------------------------------------------
  app.get('/api/posts', (req, res) => {
    const now = Date.now();
    const userId = req.authUser?.id ?? null;
    const posts = store
      .readAll()
      .posts.slice()
      .filter(
        (post) =>
          post.visibility === 'public' ||
          (Boolean(userId) &&
            (post.ownerId === userId ||
              post.participants.some((participant) => participant.id === userId))),
      )
      .sort(compareUpcoming)
      .map((post) => toPublicPost(post, userId, now));
    res.json({ posts });
  });

  app.get('/api/posts/:id', (req, res, next) => {
    try {
      const post = store.findPost(req.params.id);
      if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
      res.json({ post: toPublicPost(post, req.authUser?.id ?? null) });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/posts/:id', async (req, res, next) => {
    try {
      const user = requireUser(req);
      const postId = req.params.id;
      const existing = store.findPost(postId);
      if (!existing) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
      if (existing.ownerId !== user.id) {
        throw new ApiError(403, 'เฉพาะเจ้าของกิจกรรมเท่านั้นที่แก้ไขได้');
      }
      const { value, errors } = validateOwnerRunUpdate(req.body, existing);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบข้อมูลกิจกรรมอีกครั้ง', { fields: errors });
      }
      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === postId);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        if (post.ownerId !== user.id) {
          throw new ApiError(403, 'เฉพาะเจ้าของกิจกรรมเท่านั้นที่แก้ไขได้');
        }
        post.title = value.title;
        post.startsAt = value.startsAt;
        post.details = value.details;
        post.pace = value.pace;
        post.distanceKm = value.distanceKm;
        post.durationMin = value.durationMin;
        post.location = {
          name: value.locationName,
          address: value.locationAddress,
          lat: value.lat,
          lng: value.lng,
        };
        post.visibility = value.visibility;
        post.timeZone = value.timeZone;
        post.hostName = draft.users[user.id]?.username ?? post.hostName;
        if (post.visibility === 'public') {
          delete post.joinCode;
        } else if (!post.joinCode) {
          post.joinCode = nextUniqueJoinCode(draft);
        }
        return post;
      });
      res.json({ post: toPublicPost(updated, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/posts', async (req, res, next) => {
    try {
      const user = requireUser(req);
      const { value, errors } = validateCreatePost(req.body);
      if (Object.keys(errors).length) {
        throw new ApiError(400, 'กรุณาตรวจสอบข้อมูลอีกครั้ง', { fields: errors });
      }

      const now = new Date().toISOString();
      const post = {
        id: randomUUID(),
        title: value.title,
        startsAt: value.startsAt,
        details: value.details,
        pace: value.pace,
        distanceKm: value.distanceKm,
        durationMin: value.durationMin,
        location: {
          name: value.locationName,
          address: value.locationAddress,
          lat: value.lat,
          lng: value.lng,
        },
        visibility: value.visibility,
        timeZone: value.timeZone,
        hostName: user.username,
        ownerId: user.id,
        createdAt: now,
        participants: [
          {
            id: user.id,
            name: user.username,
            joinedAt: now,
            isHost: true,
          },
        ],
      };

      if (value.visibility === 'private') {
        post.joinCode = nextUniqueJoinCode(store.readAll());
      }

      await store.mutate((draft) => {
        draft.posts.push(post);
        return post;
      });
      res.status(201).json({ post: toPublicPost(post, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/posts/join-by-code', async (req, res, next) => {
    const attemptKey = `${req.authUser?.id ?? req.ip}:join-by-code`;
    try {
      const user = requireUser(req);
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const code = normalizeJoinCode(body.code);
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        throw new ApiError(400, 'กรุณากรอกรหัส 4–12 ตัวอักษรหรือตัวเลข', {
          fields: { code: 'กรุณากรอกรหัส 4–12 ตัวอักษรหรือตัวเลข' },
        });
      }
      const attempt = failedCodeAttempts.get(attemptKey);
      if (attempt && attempt.resetAt > Date.now() && attempt.count >= MAX_CODE_ATTEMPTS) {
        throw new ApiError(429, 'ลองรหัสผิดหลายครั้งเกินไป กรุณารอประมาณ 10 นาทีแล้วลองใหม่');
      }

      const state = store.readAll();
      const matches = state.posts.filter(
        (post) =>
          post.visibility === 'private' &&
          typeof post.joinCode === 'string' &&
          verifyJoinCode(code, post.joinCode),
      );
      const match = matches.find((post) => !isPast(post)) ?? matches[0];
      if (!match) {
        const previous = failedCodeAttempts.get(attemptKey);
        const current =
          previous && previous.resetAt > Date.now()
            ? previous
            : { count: 0, resetAt: Date.now() + CODE_ATTEMPT_WINDOW };
        current.count += 1;
        failedCodeAttempts.set(attemptKey, current);
        throw new ApiError(403, 'ไม่พบกิจกรรมส่วนตัวจากรหัสนี้ กรุณาตรวจสอบรหัสอีกครั้ง', {
          code: 'INVALID_JOIN_CODE',
          fields: { code: 'รหัสเข้าร่วมไม่ถูกต้อง ลองตรวจสอบอีกครั้งหรือถามผู้ชวน' },
        });
      }
      if (isPast(match)) throw new ApiError(409, 'กิจกรรมนี้จบไปแล้ว');

      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === match.id);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        if (isPast(post)) throw new ApiError(409, 'กิจกรรมนี้จบไปแล้ว');
        if (post.participants.some((participant) => participant.id === user.id)) {
          return post;
        }
        const currentUser = draft.users?.[user.id];
        if (!currentUser) {
          throw new ApiError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน', { code: 'AUTH_REQUIRED' });
        }
        post.participants.push({
          id: currentUser.id,
          name: currentUser.username,
          joinedAt: new Date().toISOString(),
          isHost: false,
        });
        return post;
      });
      failedCodeAttempts.delete(attemptKey);
      res.json({ post: toPublicPost(updated, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/posts/:id/join', async (req, res, next) => {
    const postId = req.params.id;
    const attemptKey = `${req.authUser?.id ?? req.ip}:${postId}`;
    try {
      const user = requireUser(req);
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const existing = store.findPost(postId);
      if (!existing) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');

      if (existing.visibility === 'private') {
        const attempt = failedCodeAttempts.get(attemptKey);
        if (attempt && attempt.resetAt > Date.now() && attempt.count >= MAX_CODE_ATTEMPTS) {
          throw new ApiError(429, 'ลองรหัสผิดหลายครั้งเกินไป กรุณารอประมาณ 10 นาทีแล้วลองใหม่');
        }
      }

      let updated;
      try {
        updated = await store.mutate((draft) => {
          const post = draft.posts.find((item) => item.id === postId);
          if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
          if (isPast(post)) throw new ApiError(409, 'กิจกรรมนี้จบไปแล้ว');
          if (post.participants.some((participant) => participant.id === user.id)) {
            throw new ApiError(409, 'คุณเข้าร่วมกิจกรรมนี้แล้ว');
          }
          if (
            post.visibility === 'private' &&
            !verifyJoinCode(body.code, post.joinCode)
          ) {
            throw new ApiError(403, 'รหัสเข้าร่วมไม่ถูกต้อง', { code: 'INVALID_JOIN_CODE' });
          }
          const currentUser = draft.users?.[user.id];
          if (!currentUser) {
            throw new ApiError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน', { code: 'AUTH_REQUIRED' });
          }

          post.participants.push({
            id: currentUser.id,
            name: currentUser.username,
            joinedAt: new Date().toISOString(),
            isHost: false,
          });
          return post;
        });
        failedCodeAttempts.delete(attemptKey);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'INVALID_JOIN_CODE') {
          const previous = failedCodeAttempts.get(attemptKey);
          const current =
            previous && previous.resetAt > Date.now()
              ? previous
              : { count: 0, resetAt: Date.now() + CODE_ATTEMPT_WINDOW };
          current.count += 1;
          failedCodeAttempts.set(attemptKey, current);
        }
        throw error;
      }

      res.json({ post: toPublicPost(updated, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/posts/:id/leave', async (req, res, next) => {
    try {
      const user = requireUser(req);
      const updated = await store.mutate((draft) => {
        const post = draft.posts.find((item) => item.id === req.params.id);
        if (!post) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        if (post.ownerId === user.id) {
          throw new ApiError(400, 'เจ้าของกิจกรรมออกจากกิจกรรมไม่ได้');
        }
        const index = post.participants.findIndex((participant) => participant.id === user.id);
        if (index === -1) throw new ApiError(409, 'คุณไม่ได้เข้าร่วมกิจกรรมนี้');
        post.participants.splice(index, 1);
        return post;
      });
      res.json({ post: toPublicPost(updated, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/posts/:id', async (req, res, next) => {
    try {
      const user = requireUser(req);
      await store.mutate((draft) => {
        const index = draft.posts.findIndex((item) => item.id === req.params.id);
        if (index === -1) throw new ApiError(404, 'ไม่พบกิจกรรมนี้');
        if (draft.posts[index].ownerId !== user.id) {
          throw new ApiError(403, 'เฉพาะเจ้าของกิจกรรมเท่านั้นที่ลบได้');
        }
        draft.posts.splice(index, 1);
      });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'ไม่พบข้อมูลที่เรียก' });
  });

  // ------------------------------------------------------------------------
  // Static frontend + SPA fallback
  // ------------------------------------------------------------------------
  const indexPath = distDir ? path.join(distDir, 'index.html') : '';
  if (indexPath && existsSync(indexPath)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexPath);
    });
  } else {
    app.get('/', (req, res) => {
      res
        .status(503)
        .type('text/plain; charset=utf-8')
        .send('ยังไม่ได้ build หน้าเว็บ — รัน npm run build แล้วเริ่มเซิร์ฟเวอร์อีกครั้ง');
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: 'ไม่พบหน้าที่เรียก' });
  });

  // Express recognizes error middleware by its four parameters.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        error: error.message,
        fields: error.fields,
        ...(error.code ? { code: error.code } : {}),
      });
    }
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'ข้อมูลที่ส่งมาไม่ใช่ JSON ที่ถูกต้อง' });
    }
    if (error?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'ข้อมูลที่ส่งมามีขนาดใหญ่เกินไป' });
    }
    console.error(error);
    return res.status(500).json({ error: 'ยังโหลดข้อมูลไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง' });
  });

  return { app, store };
}
