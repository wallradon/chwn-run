export const PENDING_JOIN_CODE_KEY = 'chuanwing:pending-join-code';

export function normalizeJoinCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function isValidJoinCode(value: string): boolean {
  return /^[A-Z0-9]{4,12}$/.test(value);
}
