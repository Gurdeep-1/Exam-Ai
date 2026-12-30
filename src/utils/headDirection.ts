// Estimate head turns by projecting nose displacement onto the eye line.
export function headDirection(points?: number[][]): 'centered' | 'turned' | 'unavailable' {
  if (
    !points ||
    points.length < 3 ||
    !points.slice(0, 3).every((p) => p?.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  )
    return 'unavailable';
  const [right, left, nose] = points;
  const dx = left[0] - right[0];
  const dy = left[1] - right[1];
  const spanSquared = dx * dx + dy * dy;
  if (spanSquared < 16) return 'unavailable';
  const x = nose[0] - (left[0] + right[0]) / 2;
  const y = nose[1] - (left[1] + right[1]) / 2;
  const deviation = Math.abs(x * dx + y * dy) / spanSquared;
  return deviation > 0.45 ? 'turned' : 'centered';
}
