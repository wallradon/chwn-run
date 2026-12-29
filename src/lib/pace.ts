/** Mirrors server/pace.mjs for the create/edit form's live preview. */
export function paceFromDurationAndDistance(
  durationMin: number | null,
  distanceKm: number | null,
): string | null {
  if (
    durationMin === null ||
    distanceKm === null ||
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
