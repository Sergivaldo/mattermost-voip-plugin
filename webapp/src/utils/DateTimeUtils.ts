export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '00:00';
  const value = Math.floor(totalSeconds);
  const minutes = Math.floor(value / 60).toString().padStart(2, '0');
  const seconds = (value % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}
