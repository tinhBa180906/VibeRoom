import { UserRole } from '@prisma/client';
import { DefaultEventsMap, Server, Socket } from 'socket.io';
import { z } from 'zod';
import {
  ACTIVITY_ICONS,
  MAX_ACTIVITY_LENGTH,
  ROOM_SEAT_IDS,
} from '../constants/roomSeats';

export interface SocketUser {
  id: string;
  username: string;
  avatarUrl: string | null;
  role: UserRole;
}

export interface SocketData {
  user: SocketUser;
  currentRoomId?: string;
  currentRoomCode?: string;
}

export type AppSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

export type AppServer = Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

export interface PlaybackState {
  trackId: string | null;
  status: 'PLAYING' | 'PAUSED';
  position: number;
  serverTimestamp: number;
}

export type PomodoroMode = '25_5' | '50_10';
export type PomodoroPhase = 'FOCUS' | 'BREAK';
export type PomodoroStatus = 'IDLE' | 'RUNNING' | 'PAUSED';

export interface PomodoroState {
  mode: PomodoroMode;
  phase: PomodoroPhase;
  status: PomodoroStatus;
  remainingSec: number;
  serverTimestamp: number;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
}

export type SocketAck = (response: {
  ok: boolean;
  data?: unknown;
  error?: SocketErrorPayload;
}) => void;

export function emitSocketError(
  socket: AppSocket,
  code: string,
  message: string,
  ack?: SocketAck,
): void {
  const payload: SocketErrorPayload = { code, message };
  socket.emit('socket:error', payload);
  if (typeof ack === 'function') {
    ack({ ok: false, error: payload });
  }
}

export function sanitizeChatContent(raw: string): string {
  return raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .trim();
}

// ----------------------------------------------------------------------------
// Zod Schemas for Client -> Server Socket Events
// ----------------------------------------------------------------------------

export const roomJoinSchema = z.object({
  roomCode: z.string().trim().min(1).max(12),
  inviteCode: z.string().trim().max(16).optional(),
});

export const roomLeaveSchema = z.object({
  roomId: z.string().uuid().optional(),
});

export const playerSyncSchema = z.object({
  roomId: z.string().uuid(),
  trackId: z.string().min(1).max(500),
  status: z.enum(['PLAYING', 'PAUSED']),
  position: z.number().min(0),
  clientTimestamp: z.number().finite(),
});

export const playerResyncSchema = z.object({
  roomId: z.string().uuid(),
});

export const playerErrorSchema = z.object({
  roomId: z.string().uuid(),
  queueItemId: z.string().uuid(),
  errorCode: z.union([z.string(), z.number()]),
});

export const playerAdvanceSchema = z.object({
  roomId: z.string().uuid(),
  trackId: z.string().uuid().optional().nullable(),
});

export const queueAddSchema = z.object({
  roomId: z.string().uuid(),
  trackUrl: z.string().trim().url('Đường dẫn bài hát không hợp lệ').max(2048),
  trackTitle: z.string().trim().min(1).max(200).optional(),
  thumbnailUrl: z.string().trim().url().max(2048).nullable().optional(),
  durationSec: z.number().int().min(1).max(10800).optional(),
});

export const queueUpvoteSchema = z.object({
  roomId: z.string().uuid(),
  queueItemId: z.string().uuid(),
});

export const queueReorderSchema = z.object({
  roomId: z.string().uuid(),
  orderedItemIds: z.array(z.string().uuid()).min(1).max(1000),
});

export const queueRemoveSchema = z.object({
  roomId: z.string().uuid(),
  queueItemId: z.string().uuid(),
});

export const chatSendSchema = z.object({
  roomId: z.string().uuid(),
  content: z.string().min(1, 'Nội dung tin nhắn không được trống').max(500),
});

export const REACTION_TYPES = ['HEART', 'FIRE', 'COFFEE', 'HEADPHONES', 'CLAP'] as const;

export const reactionSendSchema = z.object({
  roomId: z.string().uuid(),
  reactionType: z.enum(REACTION_TYPES),
});

export const pomodoroControlSchema = z.object({
  roomId: z.string().uuid(),
  action: z.enum(['START', 'PAUSE', 'RESET']),
  mode: z.enum(['25_5', '50_10']).default('25_5'),
});

export const transferHostSchema = z.object({
  roomId: z.string().uuid(),
  targetUserId: z.string().uuid(),
});

export const muteMemberSchema = z.object({
  roomId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  isMuted: z.boolean(),
});

export const kickMemberSchema = z.object({
  roomId: z.string().uuid(),
  targetUserId: z.string().uuid(),
});

export const seatSelectSchema = z.object({
  roomId: z.string().uuid(),
  seatId: z.enum(ROOM_SEAT_IDS).nullable(),
});

export const activityUpdateSchema = z
  .object({
    roomId: z.string().trim().min(1),
    activity: z
      .string()
      .max(MAX_ACTIVITY_LENGTH, `Trạng thái tối đa ${MAX_ACTIVITY_LENGTH} ký tự`)
      .nullable(),
    activityIcon: z.enum(ACTIVITY_ICONS).nullable().optional(),
  })
  .strict();
