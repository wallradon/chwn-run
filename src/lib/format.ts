import { DEFAULT_TIME_ZONE, isValidTimeZone } from './timezone';

const HOUR = 60 * 60 * 1000;

export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const THAI_MONTHS_LONG = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export const THAI_WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
}

export type BangkokParts = ZonedParts;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Calendar fields in the supplied IANA time zone (not the viewer's zone). */
export function zonedParts(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): ZonedParts {
  const date = iso instanceof Date ? iso : new Date(iso);
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  const fields: Record<string, number> = {};
  for (const part of partsFormatter(zone).formatToParts(date)) {
    if (part.type !== 'literal') fields[part.type] = Number(part.value);
  }
  const weekday = new Date(Date.UTC(fields.year, fields.month - 1, fields.day)).getUTCDay();
  return {
    year: fields.year,
    month: fields.month - 1,
    day: fields.day,
    weekday,
    hour: fields.hour,
    minute: fields.minute,
  };
}

export function bangkokParts(iso: string | number | Date): BangkokParts {
  return zonedParts(iso, 'Asia/Bangkok');
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatTime(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const parts = zonedParts(iso, timeZone);
  return `${pad(parts.hour)}:${pad(parts.minute)} น.`;
}

export function formatDateLong(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const parts = zonedParts(iso, timeZone);
  return `วัน${THAI_WEEKDAYS[parts.weekday]}ที่ ${parts.day} ${THAI_MONTHS_LONG[parts.month]} ${parts.year + 543}`;
}

export function formatDateShort(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const parts = zonedParts(iso, timeZone);
  return `${parts.day} ${THAI_MONTHS_SHORT[parts.month]}`;
}

export function formatDateNumber(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  return String(zonedParts(iso, timeZone).day);
}

export function formatMonthShort(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  return THAI_MONTHS_SHORT[zonedParts(iso, timeZone).month];
}

function startOfZonedDay(iso: string | number | Date, timeZone: string): number {
  const parts = zonedParts(iso, timeZone);
  return Date.UTC(parts.year, parts.month, parts.day);
}

export function formatRelativeDay(
  iso: string | number | Date,
  timeZone: string = DEFAULT_TIME_ZONE,
  now: Date = new Date(),
): string {
  const diff = Math.round(
    (startOfZonedDay(iso, timeZone) - startOfZonedDay(now, timeZone)) / (24 * HOUR),
  );
  if (diff === 0) return 'วันนี้';
  if (diff === 1) return 'พรุ่งนี้';
  if (diff === 2) return 'มะรืนนี้';
  if (diff > 2 && diff <= 14) return `อีก ${diff} วัน`;
  if (diff > 14) return `อีก ${Math.ceil(diff / 7)} สัปดาห์`;
  if (diff === -1) return 'เมื่อวาน';
  return 'จบแล้ว';
}

export function formatDistance(km: number | null): string {
  if (km === null) return 'ไม่กำหนดระยะทาง';
  return `${km.toLocaleString('th-TH', { maximumFractionDigits: 1 })} กม.`;
}

export function formatDistanceCompact(km: number | null): string {
  if (km === null) return '';
  return `${km.toLocaleString('th-TH', { maximumFractionDigits: 1 })} กม.`;
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return 'ไม่กำหนดเวลา';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} นาที`;
  if (rest === 0) return `${hours} ชม.`;
  return `${hours} ชม. ${rest} นาที`;
}

export function formatDurationCompact(minutes: number | null): string {
  if (minutes === null) return '';
  return formatDuration(minutes);
}

/** A compact "5 กม. · 45 นาที" measure string for cards and previews. */
export function formatMeasure(post: { distanceKm: number | null; durationMin: number | null }): string {
  const parts: string[] = [];
  if (post.distanceKm !== null) parts.push(formatDistanceCompact(post.distanceKm));
  if (post.durationMin !== null) parts.push(formatDurationCompact(post.durationMin));
  return parts.join(' · ');
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  const chars = Array.from(clean);
  return chars[0]?.toUpperCase() ?? '?';
}

/** Format a generated 8-character invite code as "ABCD-EFGH". */
export function formatJoinCodeForDisplay(code: string): string {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length === 8) return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  return normalized;
}

export function calculateAge(birthDate: string | null, now: Date = new Date()): number | null {
  if (!birthDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return null;
  const today = bangkokParts(now);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  let age = today.year - year;
  if (today.month + 1 < month || (today.month + 1 === month && today.day < day)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function formatBirthDate(birthDate: string | null): string {
  if (!birthDate) return 'ยังไม่ระบุวันเกิด';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return birthDate;
  return `${Number(match[3])} ${THAI_MONTHS_LONG[Number(match[2]) - 1]} ${Number(match[1]) + 543}`;
}

export function formatMemberSince(iso: string): string {
  const parts = bangkokParts(iso);
  return `${THAI_MONTHS_LONG[parts.month]} ${parts.year + 543}`;
}

export function toZonedInputValue(
  date: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${pad(parts.month + 1)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function toBangkokInputValue(date: Date): string {
  return toZonedInputValue(date, 'Asia/Bangkok');
}

/** Interpret a datetime-local value as wall-clock time in the supplied IANA zone. */
export function zonedInputToIso(
  value: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const targetUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  if (!Number.isFinite(targetUtc)) return null;
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  let timestamp = targetUtc;
  // Iterate the UTC-offset guess twice so DST changes converge to the offset
  // that actually applies at the requested local time.
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const parts = zonedParts(new Date(timestamp), zone);
    const localAsUtc = Date.UTC(parts.year, parts.month, parts.day, parts.hour, parts.minute);
    const offset = localAsUtc - timestamp;
    const next = targetUtc - offset;
    if (next === timestamp) break;
    timestamp = next;
  }
  const check = zonedParts(new Date(timestamp), zone);
  if (
    check.year !== Number(year) ||
    check.month !== Number(month) - 1 ||
    check.day !== Number(day) ||
    check.hour !== Number(hour) ||
    check.minute !== Number(minute)
  ) {
    return null;
  }
  return new Date(timestamp).toISOString();
}

/** Interpret a datetime-local value as Thailand wall-clock time (UTC+7). */
export function bangkokInputToIso(value: string): string | null {
  return zonedInputToIso(value, 'Asia/Bangkok');
}

/** Default to 06:30 the following morning in Thailand (Asia/Bangkok). */
export function defaultRunStartValue(now: Date = new Date()): string {
  const parts = bangkokParts(now);
  const tomorrowMorning = new Date(Date.UTC(parts.year, parts.month, parts.day + 1, 6 - 7, 30));
  return toBangkokInputValue(tomorrowMorning);
}

export function googleMapsDirectionsUrl(lat: number, lng: number): string {
  const destination = encodeURIComponent(`${lat},${lng}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=walking`;
}

export function googleMapsPlaceUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
