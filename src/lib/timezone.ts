import tzlookup from 'tz-lookup';

export const DEFAULT_TIME_ZONE = 'Asia/Bangkok';

export function isValidTimeZone(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Resolve the IANA time zone of the meeting point chosen on the map. */
export function timeZoneForPoint(lat: number | null, lng: number | null): string {
  if (
    lat === null ||
    lng === null ||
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

/** e.g. "UTC+07:00" for Asia/Bangkok. */
export function timeZoneOffsetLabel(timeZone: string): string {
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  try {
    const part = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    })
      .formatToParts(new Date())
      .find((item) => item.type === 'timeZoneName')?.value;
    if (part) return part.replace('GMT', 'UTC');
  } catch {
    // fall through
  }
  return timeZone === DEFAULT_TIME_ZONE ? 'UTC+07:00' : '';
}

/** e.g. "Asia/Bangkok (UTC+07:00)" */
export function displayTimeZone(timeZone: string): string {
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  const offset = timeZoneOffsetLabel(zone);
  return offset ? `${zone} (${offset})` : zone;
}
