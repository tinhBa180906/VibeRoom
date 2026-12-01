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

export const ACTIVITY_STATUSES = ['CODING', 'STUDYING', 'CHILLING', 'BREAK'] as const;

export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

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
  activity: ActivityStatus | null;
}
