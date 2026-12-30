/** A named moment of an audio, seen only by the person who created it. */
export interface VoiceMark {
  seconds: number;
  name: string;
}

export const maxMarks = 5;
export const maxMarkNameLength = 50;

/** Counts characters as a person sees them, so that an emoji is not two. */
export function markNameLength(name: string): number {
  return Array.from(name).length;
}

export function limitMarkName(name: string): string {
  return Array.from(name).slice(0, maxMarkNameLength).join('');
}
