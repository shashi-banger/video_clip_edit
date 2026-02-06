/**
 * Get first N words from a string
 */
export function getFirstNWords(text: string, n: number): string {
  const words = text.trim().split(/\s+/);
  return words.slice(0, n).join(' ');
}

/**
 * Format timestamp as decimal seconds
 */
export function formatTimestamp(seconds: number): string {
  return `${seconds.toFixed(1)}s`;
}

/**
 * Format timestamp as hh:mm:ss.sss
 */
export function formatTimestampHMS(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toFixed(3).padStart(6, '0')}`;
}

/**
 * Clamp a value between min and max
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
