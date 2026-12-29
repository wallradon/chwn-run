import tzlookup from 'tz-lookup';

export const DEFAULT_TIME_ZONE = 'Asia/Bangkok';

export function isValidTimeZone(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve an IANA time zone from the event's meeting-point coordinates.
 * Events without usable coordinates fall back to Asia/Bangkok time.
 */
export function timeZoneForPoint(lat, lng) {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    const zone = tzlookup(lat, lng);
    return isValidTimeZone(zone) ? zone : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}
