/**
 * Derive a pace string from the total duration and distance when the creator
 * leaves the pace field blank. Returns e.g. "8:00 นาที/กม.".
 */
export function paceFromDurationAndDistance(durationMin, distanceKm) {
  if (
    typeof durationMin !== 'number' ||
    typeof distanceKm !== 'number' ||
    !Number.isFinite(durationMin) ||
    !Number.isFinite(distanceKm) ||
    durationMin <= 0 ||
    distanceKm <= 0
  ) {
    return null;
  }
  const totalSeconds = Math.round((durationMin * 60) / distanceKm);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')} นาที/กม.`;
}
