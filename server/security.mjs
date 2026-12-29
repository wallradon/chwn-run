import {
  createHash,
  randomBytes,
  randomInt,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

// Human-friendly alphabet: no 0/O or 1/I/L, so codes are easy to read aloud.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

/**
 * Accept what a person is likely to type: spaces and dashes are ignored and
 * letters are case-insensitive. Stored generated codes use the normalized form.
 */
export function normalizeJoinCode(code) {
  if (typeof code !== 'string') return '';
  return code.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Generate an unpredictable, easy-to-read invitation code such as "K7M4QX9B". */
export function generateJoinCode(length = CODE_LENGTH) {
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

/** Split an 8-character generated code into two groups for display: "K7M4-QX9B". */
export function formatJoinCode(code) {
  const normalized = normalizeJoinCode(code);
  if (normalized.length === CODE_LENGTH) {
    return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

/** Compare with SHA-256 + timingSafeEqual so validation time does not leak the code. */
export function verifyJoinCode(input, expected) {
  const candidate = normalizeJoinCode(input);
  const stored = normalizeJoinCode(expected);
  if (!candidate || !stored) return false;
  const candidateDigest = createHash('sha256').update(candidate).digest();
  const storedDigest = createHash('sha256').update(stored).digest();
  return timingSafeEqual(candidateDigest, storedDigest);
}

/** Hash a user password with a unique salt. Never store the plaintext. */
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: Buffer.from(derived).toString('hex') };
}

/** Verify a password against its stored scrypt salt/hash in constant time. */
export async function verifyPassword(password, salt, expectedHash) {
  if (typeof password !== 'string' || typeof salt !== 'string' || typeof expectedHash !== 'string') {
    return false;
  }
  try {
    const derived = Buffer.from(await scrypt(password, salt, 64));
    const expected = Buffer.from(expectedHash, 'hex');
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
