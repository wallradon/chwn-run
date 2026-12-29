import { normalizeJoinCode } from './security.mjs';
import { paceFromDurationAndDistance } from './pace.mjs';
import { timeZoneForPoint } from './timezone.mjs';

export class ApiError extends Error {
  constructor(status, message, { fields, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

export const PACE_KEYS = ['easy', 'long', 'tempo', 'interval', 'recovery'];
export const USER_ROLES = ['user', 'admin'];
const USERNAME_PATTERN = /^[\p{L}\p{N}._-]{3,24}$/u;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

function optionalInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isInteger(value) ? value : Number.NaN;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

export function normalizeUsername(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

export function emptyRunningStats() {
  return {
    paces: { easy: '', long: '', tempo: '', interval: '', recovery: '' },
    heartRateZones: Array.from({ length: 5 }, () => ({ min: null, max: null })),
    details: '',
  };
}

function validateBirthDateValue(value) {
  if (value === null || value === undefined || value === '') return { value: null, error: null };
  const normalized = typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!match) return { value: null, error: 'วันเกิดต้องอยู่ในรูปแบบ YYYY-MM-DD' };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { value: null, error: 'วันเกิดไม่ใช่วันที่ที่ถูกต้อง' };
  }
  const todayInBangkok = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  if (normalized > todayInBangkok) {
    return { value: null, error: 'วันเกิดต้องไม่เป็นวันที่ในอนาคต' };
  }
  if (year < 1900) return { value: null, error: 'ปีเกิดต้องอยู่ตั้งแต่ ค.ศ. 1900 ขึ้นไป' };
  return { value: normalized, error: null };
}

/**
 * Registration requires username + password. Date of birth is optional and may
 * be an empty string/null when the person prefers not to provide it.
 */
export function validateRegistration(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const username = typeof input.username === 'string' ? input.username.normalize('NFKC').trim() : '';
  if (!USERNAME_PATTERN.test(username)) {
    errors.username = 'username ต้องมี 3–24 ตัวอักษร ใช้ตัวอักษร ตัวเลข จุด ขีดล่าง หรือขีดกลาง';
  }

  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 8 || password.length > 128 || !password.trim()) {
    errors.password = 'รหัสผ่านต้องมี 8–128 ตัวอักษร';
  }

  const birthDate = validateBirthDateValue(input.birthDate);
  if (birthDate.error) errors.birthDate = birthDate.error;

  return {
    value: { username, password, birthDate: birthDate.value },
    errors,
  };
}

export function validateLogin(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const username = normalizeUsername(input.username);
  const password = typeof input.password === 'string' ? input.password : '';
  if (!username) errors.username = 'กรุณากรอก username';
  if (!password) errors.password = 'กรุณากรอกรหัสผ่าน';
  return { value: { username, password }, errors };
}

/**
 * Admin user editing: every field is optional, but supplied values use the same
 * rules as the public registration/profile endpoints.
 */
export function validateAdminUserUpdate(body, existingUser) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const value = {};

  if (Object.hasOwn(input, 'username')) {
    const username = typeof input.username === 'string' ? input.username.normalize('NFKC').trim() : '';
    if (!USERNAME_PATTERN.test(username)) {
      errors.username = 'username ต้องมี 3–24 ตัวอักษร ใช้ตัวอักษร ตัวเลข จุด ขีดล่าง หรือขีดกลาง';
    } else {
      value.username = username;
    }
  }

  if (Object.hasOwn(input, 'role')) {
    if (!USER_ROLES.includes(input.role)) errors.role = 'role ต้องเป็น user หรือ admin';
    else value.role = input.role;
  }

  if (Object.hasOwn(input, 'password') && input.password !== '' && input.password != null) {
    if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128 || !input.password.trim()) {
      errors.password = 'รหัสผ่านต้องมี 8–128 ตัวอักษร';
    } else {
      value.password = input.password;
    }
  }

  const profile = validateRunningProfile({
    birthDate: Object.hasOwn(input, 'birthDate') ? input.birthDate : existingUser.birthDate,
    running: Object.hasOwn(input, 'running') ? input.running : existingUser.running,
  });
  Object.assign(errors, profile.errors);
  value.birthDate = profile.value.birthDate;
  value.running = profile.value.running;

  return { value, errors };
}

/**
 * Admin run editing: accepts a partial run payload, merges it with the current
 * run, validates the full result, and validates the admin-only ownership and
 * join-code controls.
 */
export function validateAdminRunUpdate(body, existingPost) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const has = (key) => Object.hasOwn(input, key);
  const merged = mergeRunInput(input, existingPost);
  const base = validateCreatePost(merged, new Date(), { allowPast: true });
  Object.assign(errors, base.errors);

  const value = {
    ...base.value,
    ownerIdProvided: has('ownerId'),
    ownerId: undefined,
    hostNameProvided: has('hostName'),
    hostName: undefined,
    joinCodeProvided: has('joinCode'),
    joinCode: undefined,
    regenerateJoinCode: false,
  };

  if (has('ownerId')) {
    if (input.ownerId !== null && typeof input.ownerId !== 'string') {
      errors.ownerId = 'ownerId ต้องเป็นรหัสผู้ใช้หรือ null';
    } else {
      value.ownerId = input.ownerId;
    }
  }

  if (has('hostName')) {
    const hostName = typeof input.hostName === 'string' ? input.hostName.trim() : '';
    if (hostName.length < 2 || hostName.length > 40) {
      errors.hostName = 'ชื่อผู้ชวนต้องมีความยาว 2–40 ตัวอักษร';
    } else {
      value.hostName = hostName;
    }
  }

  if (has('joinCode')) {
    if (input.joinCode === null || input.joinCode === '') {
      value.joinCode = null;
    } else {
      const normalized = normalizeJoinCode(input.joinCode);
      if (!/^[A-Z0-9]{4,12}$/.test(normalized)) {
        errors.joinCode = 'รหัสเข้าร่วมต้องเป็นตัวอักษรหรือตัวเลข 4–12 ตัว';
      } else {
        value.joinCode = normalized;
      }
    }
  }

  if (has('regenerateJoinCode')) {
    if (typeof input.regenerateJoinCode !== 'boolean') errors.regenerateJoinCode = 'regenerateJoinCode ต้องเป็น true หรือ false';
    else value.regenerateJoinCode = input.regenerateJoinCode;
  }

  return { value, errors };
}

function mergeRunInput(input, existingPost) {
  const has = (key) => Object.hasOwn(input, key);
  return {
    title: has('title') ? input.title : existingPost.title,
    startsAt: has('startsAt') ? input.startsAt : existingPost.startsAt,
    details: has('details') ? input.details : existingPost.details,
    pace: has('pace') ? input.pace : existingPost.pace,
    distanceKm: has('distanceKm') ? input.distanceKm : existingPost.distanceKm,
    durationMin: has('durationMin') ? input.durationMin : existingPost.durationMin,
    locationName: has('locationName') ? input.locationName : existingPost.location.name,
    locationAddress: has('locationAddress') ? input.locationAddress : existingPost.location.address,
    lat: has('lat') ? input.lat : existingPost.location.lat,
    lng: has('lng') ? input.lng : existingPost.location.lng,
    visibility: has('visibility') ? input.visibility : existingPost.visibility,
  };
}

/**
 * A run owner may edit the event's own details (not ownership, host name, or
 * the join-code directly). Unknown/privileged fields are ignored here; the
 * admin endpoints remain the only route for those controls.
 */
export function validateOwnerRunUpdate(body, existingPost) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  return validateCreatePost(mergeRunInput(input, existingPost), new Date(), { allowPast: true });
}

/** Validate the optional running profile: paces by run type, HR zones 1–5, notes, DOB. */
export function validateRunningProfile(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const runningInput =
    input.running && typeof input.running === 'object' && !Array.isArray(input.running)
      ? input.running
      : {};
  const errors = {};

  const birthDate = validateBirthDateValue(input.birthDate);
  if (birthDate.error) errors.birthDate = birthDate.error;

  const pacesInput =
    runningInput.paces && typeof runningInput.paces === 'object' && !Array.isArray(runningInput.paces)
      ? runningInput.paces
      : {};
  const paces = {};
  for (const key of PACE_KEYS) {
    const value = text(pacesInput[key]);
    paces[key] = value;
    if (value.length > 30) {
      const field = `pace${key.charAt(0).toUpperCase()}${key.slice(1)}`;
      errors[field] = 'ความเร็วต้องไม่เกิน 30 ตัวอักษร';
    }
  }

  const zonesInput = Array.isArray(runningInput.heartRateZones) ? runningInput.heartRateZones : [];
  const heartRateZones = [];
  for (let index = 0; index < 5; index += 1) {
    const zoneInput =
      zonesInput[index] && typeof zonesInput[index] === 'object' && !Array.isArray(zonesInput[index])
        ? zonesInput[index]
        : {};
    let min = optionalInteger(zoneInput.min);
    let max = optionalInteger(zoneInput.max);
    let minInvalid = false;
    let maxInvalid = false;
    const prefix = `zone${index + 1}`;

    if (min !== null && (!Number.isInteger(min) || min < 30 || min > 250)) {
      errors[`${prefix}Min`] = 'ค่าต่ำสุดต้องเป็นจำนวนเต็ม 30–250 bpm';
      min = null;
      minInvalid = true;
    }
    if (max !== null && (!Number.isInteger(max) || max < 30 || max > 250)) {
      errors[`${prefix}Max`] = 'ค่าสูงสุดต้องเป็นจำนวนเต็ม 30–250 bpm';
      max = null;
      maxInvalid = true;
    }
    if (!minInvalid && !maxInvalid) {
      if ((min === null) !== (max === null)) {
        errors[`${prefix}${min === null ? 'Min' : 'Max'}`] =
          'กรอกช่วงต่ำสุดและสูงสุดให้ครบ หรือเว้นว่างทั้งคู่';
      } else if (min !== null && max !== null && min >= max) {
        errors[`${prefix}Max`] = 'ค่าสูงสุดต้องมากกว่าค่าต่ำสุด';
      }
    }

    heartRateZones.push({
      min: Number.isInteger(min) ? min : null,
      max: Number.isInteger(max) ? max : null,
    });
  }

  const details = text(runningInput.details);
  if (details.length > 1000) errors.details = 'รายละเอียดเกี่ยวกับการวิ่งต้องไม่เกิน 1,000 ตัวอักษร';

  return {
    value: {
      birthDate: birthDate.value,
      running: { paces, heartRateZones, details },
    },
    errors,
  };
}

export function validateCreatePost(body, now = new Date(), { allowPast = false } = {}) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};

  const title = text(input.title);
  if (title.length < 3 || title.length > 80) {
    errors.title = 'ชื่อกิจกรรมต้องมีความยาว 3–80 ตัวอักษร';
  }

  const details = text(input.details);
  if (details.length < 10 || details.length > 1200) {
    errors.details = 'รายละเอียดต้องมีความยาว 10–1,200 ตัวอักษร';
  }

  const paceInput = text(input.pace);
  if (paceInput.length > 40) {
    errors.pace = 'ความเร็วต้องไม่เกิน 40 ตัวอักษร';
  }

  const startsAtRaw = text(input.startsAt);
  const startsAtMs = Date.parse(startsAtRaw);
  if (!startsAtRaw || Number.isNaN(startsAtMs)) {
    errors.startsAt = 'กรุณาเลือกวันและเวลาที่จะวิ่ง';
  } else if (!allowPast && startsAtMs <= now.getTime() + 60_000) {
    errors.startsAt = 'เวลากิจกรรมต้องอยู่หลังเวลาปัจจุบัน';
  }

  let distanceKm = optionalNumber(input.distanceKm);
  if (distanceKm !== null) {
    if (!Number.isFinite(distanceKm) || distanceKm < 0.1 || distanceKm > 500) {
      errors.distanceKm = 'ระยะทางต้องอยู่ระหว่าง 0.1–500 กม.';
      distanceKm = null;
    } else {
      distanceKm = Math.round(distanceKm * 10) / 10;
    }
  }

  let durationMin = optionalNumber(input.durationMin);
  if (durationMin !== null) {
    if (!Number.isFinite(durationMin) || durationMin < 5 || durationMin > 1440) {
      errors.durationMin = 'ระยะเวลาต้องอยู่ระหว่าง 5–1,440 นาที';
      durationMin = null;
    } else {
      durationMin = Math.round(durationMin);
    }
  }

  if (!errors.distanceKm && !errors.durationMin && distanceKm === null && durationMin === null) {
    errors.distanceKm = 'กรุณาระบุระยะทางหรือระยะเวลาอย่างน้อยหนึ่งอย่าง';
  }

  // Pace is optional only when both duration and distance are present; in
  // that case it is derived from those two numbers. A typed pace still wins.
  let pace = paceInput;
  if (!pace && !errors.pace) {
    const autoPace = paceFromDurationAndDistance(durationMin, distanceKm);
    if (autoPace && !errors.distanceKm && !errors.durationMin) {
      pace = autoPace;
    } else {
      errors.pace = 'กรุณาระบุความเร็วที่ใช้ หรือระบุทั้งระยะทางและระยะเวลาเพื่อคำนวณให้อัตโนมัติ';
    }
  }

  const locationName = text(input.locationName);
  if (locationName.length < 2 || locationName.length > 120) {
    errors.locationName = 'กรุณาระบุชื่อสถานที่นัดพบ (2–120 ตัวอักษร)';
  }

  const locationAddress = text(input.locationAddress);
  if (locationAddress.length > 200) {
    errors.locationAddress = 'รายละเอียดที่อยู่ต้องไม่เกิน 200 ตัวอักษร';
  }

  const lat = optionalNumber(input.lat);
  const lng = optionalNumber(input.lng);
  if (lat === null || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.lat = 'กรุณาปักหมุดสถานที่บนแผนที่';
  }
  if (lng === null || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.lng = 'กรุณาปักหมุดสถานที่บนแผนที่';
  }

  const visibility = input.visibility === 'private' ? 'private' : 'public';
  if (input.visibility !== 'public' && input.visibility !== 'private') {
    errors.visibility = 'กรุณาเลือกประเภทกิจกรรม';
  }

  const value = {
    title,
    details,
    pace,
    startsAt: Number.isNaN(startsAtMs) ? '' : new Date(startsAtMs).toISOString(),
    distanceKm,
    durationMin,
    locationName,
    locationAddress,
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    visibility,
    timeZone: timeZoneForPoint(
      Number.isFinite(lat) ? lat : null,
      Number.isFinite(lng) ? lng : null,
    ),
  };

  return { value, errors };
}
