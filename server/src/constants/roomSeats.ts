export const ROOM_SEAT_IDS = [
  'window-1',
  'window-2',
  'fireplace-1',
  'fireplace-2',
  'cafe-1',
  'cafe-2',
  'center-1',
  'center-2',
] as const;

export type RoomSeatId = (typeof ROOM_SEAT_IDS)[number];

export const ACTIVITY_ICONS = [
  'sparkles',
  'code',
  'book',
  'headphones',
  'coffee',
  'moon',
  'flame',
  'music',
] as const;

export type ActivityIcon = (typeof ACTIVITY_ICONS)[number];

export const MAX_ACTIVITY_LENGTH = 36;

/**
 * Strips control characters, newlines, and HTML angle brackets, collapses
 * repeated whitespace, trims, and returns null when empty.
 */
export function sanitizeActivityText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || typeof raw !== 'string') return null;

  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length === 0) return null;
  return cleaned.slice(0, MAX_ACTIVITY_LENGTH);
}

export interface PresenceUserIdentity {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export interface RoomUserPresence {
  userId: string;
  username: string;
  avatarUrl: string | null;
  seatId: RoomSeatId | null;
  activity: string | null;
  activityIcon: ActivityIcon | null;
}
