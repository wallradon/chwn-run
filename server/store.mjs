import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

class JsonStore {
  #file;
  #state;
  #queue = Promise.resolve();

  constructor(file, state) {
    this.#file = file;
    this.#state = state;
  }

  #snapshot() {
    return structuredClone(this.#state);
  }

  async #persist(next) {
    const tempFile = `${this.#file}.tmp-${process.pid}-${randomUUID()}`;
    await writeFile(tempFile, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    await rename(tempFile, this.#file);
  }

  readAll() {
    return this.#snapshot();
  }

  findPost(id) {
    const post = this.#state.posts.find((item) => item.id === id);
    return post ? structuredClone(post) : null;
  }

  findUser(id) {
    const user = this.#state.users?.[id];
    return user ? structuredClone(user) : null;
  }

  /**
   * Run a mutation against a private draft. If the mutator throws, nothing is
   * written. Successful mutations are serialized and persisted atomically.
   */
  mutate(mutator) {
    const run = this.#queue.then(async () => {
      const draft = structuredClone(this.#state);
      const result = await mutator(draft);
      await this.#persist(draft);
      this.#state = draft;
      return structuredClone(result);
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }
}

export function normalizeState(raw) {
  if (!raw || !Array.isArray(raw.posts)) {
    throw new Error('ไฟล์ข้อมูลกิจกรรมไม่ถูกต้อง');
  }
  let changed = false;
  if (!raw.users || typeof raw.users !== 'object' || Array.isArray(raw.users)) {
    raw.users = {};
    changed = true;
  }
  for (const user of Object.values(raw.users)) {
    if (user.role !== 'admin' && user.role !== 'user') {
      user.role = 'user';
      changed = true;
    }
    if (!Number.isInteger(user.tokenVersion) || user.tokenVersion < 0) {
      user.tokenVersion = 0;
      changed = true;
    }
  }
  for (const post of raw.posts) {
    if (typeof post.timeZone !== 'string' || !post.timeZone.trim()) {
      post.timeZone = 'Asia/Bangkok';
      changed = true;
    }
  }
  if ('profiles' in raw) {
    // Version 2 stored name-only guest profiles. Version 3 uses real accounts
    // with username/password (JWT), so the old unauthenticated profiles are retired.
    delete raw.profiles;
    changed = true;
  }
  if (raw.version !== 3) {
    raw.version = 3;
    changed = true;
  }
  return { state: raw, changed };
}

export async function createStore({ file, seedPosts }) {
  await mkdir(path.dirname(file), { recursive: true });
  let state;
  let needsMigration = false;
  try {
    const normalized = normalizeState(JSON.parse(await readFile(file, 'utf8')));
    state = normalized.state;
    needsMigration = normalized.changed;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = normalizeState({ version: 3, users: {}, posts: await seedPosts() }).state;
    needsMigration = true;
  }

  if (needsMigration) {
    const tempFile = `${file}.tmp-${process.pid}-${randomUUID()}`;
    await writeFile(tempFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(tempFile, file);
  }

  return new JsonStore(file, state);
}
