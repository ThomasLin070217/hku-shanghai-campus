export const CDS1_KEYBOARD_CHANNEL = 'hku.cds1.keyboard';
export const CDS1_KEYBOARD_KEYS = 'ILOVECDS';

export interface Cds1KeyboardProgress {
  seated: string[];
  online: boolean;
}

export function parseCds1KeyboardProgress(value: unknown): Cds1KeyboardProgress | null {
  if (!value || typeof value !== 'object') return null;
  const {seated, online} = value as Partial<Cds1KeyboardProgress>;
  if (!Array.isArray(seated) || typeof online !== 'boolean') return null;
  if (seated.some(key => typeof key !== 'string' || key.length !== 1 || !CDS1_KEYBOARD_KEYS.includes(key))) return null;
  if (new Set(seated).size !== seated.length || (online && seated.length !== CDS1_KEYBOARD_KEYS.length)) return null;
  return {seated: [...seated], online};
}
