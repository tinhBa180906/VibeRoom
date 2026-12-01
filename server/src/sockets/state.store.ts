import Redis from 'ioredis';
import { env } from '../config/env';
import {
  ActivityIcon,
  PresenceUserIdentity,
  RoomSeatId,
  RoomUserPresence,
  sanitizeActivityText,
} from '../constants/roomSeats';
import { PlaybackState, PomodoroState } from './types';

export const DEFAULT_PLAYBACK_STATE: PlaybackState = {
  trackId: null,
  status: 'PAUSED',
  position: 0,
  serverTimestamp: Date.now(),
};

export const DEFAULT_POMODORO_STATE: PomodoroState = {
  mode: '25_5',
  phase: 'FOCUS',
  status: 'IDLE',
  remainingSec: 25 * 60,
  serverTimestamp: Date.now(),
};

export class RoomStateStore {
  private redis: Redis | null = null;
  private redisReady = false;

  // In-memory fallback stores
  private readonly playbackMap = new Map<string, PlaybackState>();
  private readonly pomodoroMap = new Map<string, PomodoroState>();
  private readonly rateLimitMap = new Map<string, number[]>();
  private readonly presenceMap = new Map<string, Map<string, RoomUserPresence>>();

  // Lifecycle timers (always process-local)
  private readonly hostTransferTimers = new Map<string, NodeJS.Timeout>();
  private readonly roomCloseTimers = new Map<string, NodeJS.Timeout>();
  private readonly errorSkipTimers = new Map<string, NodeJS.Timeout>();

  constructor(redisUrl?: string) {
    const targetUrl = redisUrl ?? env.REDIS_URL;
    if (targetUrl && env.NODE_ENV !== 'test') {
      this.initRedis(targetUrl);
    }
  }

  private initRedis(url: string): void {
    try {
      const client = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      });

      client.on('ready', () => {
        this.redisReady = true;
      });

      client.on('error', () => {
        this.redisReady = false;
      });

      client.on('close', () => {
        this.redisReady = false;
      });

      this.redis = client;
      void client.connect().catch(() => {
        this.redisReady = false;
      });
    } catch {
      this.redis = null;
      this.redisReady = false;
    }
  }

  isUsingRedis(): boolean {
    return this.redis !== null && this.redisReady;
  }

  // --- Playback Sync State ---

  async getPlaybackState(roomId: string): Promise<PlaybackState> {
    if (this.isUsingRedis() && this.redis) {
      try {
        const raw = await this.redis.get(`viberoom:playback:${roomId}`);
        if (raw) return JSON.parse(raw) as PlaybackState;
      } catch {
        // Fallback to memory
      }
    }
    return this.playbackMap.get(roomId) ?? { ...DEFAULT_PLAYBACK_STATE, serverTimestamp: Date.now() };
  }

  async setPlaybackState(roomId: string, state: PlaybackState): Promise<void> {
    this.playbackMap.set(roomId, state);
    if (this.isUsingRedis() && this.redis) {
      try {
        await this.redis.set(`viberoom:playback:${roomId}`, JSON.stringify(state), 'EX', 86400);
      } catch {
        // Already saved in memory fallback
      }
    }
  }

  // --- Pomodoro State ---

  async getPomodoroState(roomId: string): Promise<PomodoroState> {
    if (this.isUsingRedis() && this.redis) {
      try {
        const raw = await this.redis.get(`viberoom:pomodoro:${roomId}`);
        if (raw) return JSON.parse(raw) as PomodoroState;
      } catch {
        // Fallback to memory
      }
    }
    return this.pomodoroMap.get(roomId) ?? { ...DEFAULT_POMODORO_STATE, serverTimestamp: Date.now() };
  }

  async setPomodoroState(roomId: string, state: PomodoroState): Promise<void> {
    this.pomodoroMap.set(roomId, state);
    if (this.isUsingRedis() && this.redis) {
      try {
        await this.redis.set(`viberoom:pomodoro:${roomId}`, JSON.stringify(state), 'EX', 86400);
      } catch {
        // Already saved in memory fallback
      }
    }
  }

  // --- Sliding-Window Rate Limiter (BR-07) ---

  async checkRateLimit(key: string, maxRequests: number, windowMs: number): Promise<boolean> {
    const now = Date.now();
    if (this.isUsingRedis() && this.redis) {
      try {
        const redisKey = `viberoom:rl:${key}`;
        const count = await this.redis.incr(redisKey);
        if (count === 1) {
          await this.redis.pexpire(redisKey, windowMs);
        }
        return count <= maxRequests;
      } catch {
        // Fall through to in-memory limiter
      }
    }

    const timestamps = (this.rateLimitMap.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      this.rateLimitMap.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    this.rateLimitMap.set(key, timestamps);
    return true;
  }

  // --- Room Lifecycle Timers ---

  scheduleHostTransfer(roomId: string, delayMs: number, callback: () => void | Promise<void>): void {
    this.cancelHostTransfer(roomId);
    const timer = setTimeout(() => {
      this.hostTransferTimers.delete(roomId);
      void callback();
    }, delayMs);
    this.hostTransferTimers.set(roomId, timer);
  }

  cancelHostTransfer(roomId: string): void {
    const existing = this.hostTransferTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.hostTransferTimers.delete(roomId);
    }
  }

  scheduleRoomClose(roomId: string, delayMs: number, callback: () => void | Promise<void>): void {
    this.cancelRoomClose(roomId);
    const timer = setTimeout(() => {
      this.roomCloseTimers.delete(roomId);
      void callback();
    }, delayMs);
    this.roomCloseTimers.set(roomId, timer);
  }

  cancelRoomClose(roomId: string): void {
    const existing = this.roomCloseTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.roomCloseTimers.delete(roomId);
    }
  }

  scheduleErrorSkip(roomId: string, delayMs: number, callback: () => void | Promise<void>): void {
    this.cancelErrorSkip(roomId);
    const timer = setTimeout(() => {
      this.errorSkipTimers.delete(roomId);
      void callback();
    }, delayMs);
    this.errorSkipTimers.set(roomId, timer);
  }

  cancelErrorSkip(roomId: string): void {
    const existing = this.errorSkipTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.errorSkipTimers.delete(roomId);
    }
  }

  // --- Room Seat & Activity Presence ---

  getRoomPresence(roomId: string): RoomUserPresence[] {
    const roomPresences = this.presenceMap.get(roomId);
    return roomPresences ? Array.from(roomPresences.values()) : [];
  }

  selectSeat(
    roomId: string,
    user: PresenceUserIdentity,
    seatId: RoomSeatId | null,
  ):
    | { ok: true; presences: RoomUserPresence[] }
    | { ok: false; code: 'SEAT_OCCUPIED'; message: string } {
    let roomPresences = this.presenceMap.get(roomId);
    if (!roomPresences) {
      roomPresences = new Map<string, RoomUserPresence>();
      this.presenceMap.set(roomId, roomPresences);
    }

    if (seatId !== null) {
      for (const occupant of roomPresences.values()) {
        if (occupant.seatId === seatId && occupant.userId !== user.id) {
          return {
            ok: false,
            code: 'SEAT_OCCUPIED',
            message: 'Chỗ ngồi này đã có người chọn',
          };
        }
      }
    }

    const existing = roomPresences.get(user.id);
    const nextActivity = existing?.activity ?? null;
    const nextActivityIcon = existing?.activityIcon ?? null;

    if (seatId === null && nextActivity === null) {
      roomPresences.delete(user.id);
      if (roomPresences.size === 0) {
        this.presenceMap.delete(roomId);
      }
    } else {
      roomPresences.set(user.id, {
        userId: user.id,
        username: user.username,
        avatarUrl: user.avatarUrl,
        seatId,
        activity: nextActivity,
        activityIcon: nextActivity ? nextActivityIcon : null,
      });
    }

    return { ok: true, presences: this.getRoomPresence(roomId) };
  }

  setUserActivity(
    roomId: string,
    user: PresenceUserIdentity,
    activity: string | null | undefined,
    activityIcon?: ActivityIcon | null,
  ): RoomUserPresence[] {
    let roomPresences = this.presenceMap.get(roomId);
    if (!roomPresences) {
      roomPresences = new Map<string, RoomUserPresence>();
      this.presenceMap.set(roomId, roomPresences);
    }

    const existing = roomPresences.get(user.id);
    const currentSeat = existing?.seatId ?? null;
    const cleanedActivity = sanitizeActivityText(activity);

    if (cleanedActivity === null) {
      if (currentSeat === null) {
        roomPresences.delete(user.id);
        if (roomPresences.size === 0) {
          this.presenceMap.delete(roomId);
        }
      } else {
        roomPresences.set(user.id, {
          userId: user.id,
          username: user.username,
          avatarUrl: user.avatarUrl,
          seatId: currentSeat,
          activity: null,
          activityIcon: null,
        });
      }
    } else {
      const resolvedIcon: ActivityIcon =
        activityIcon ?? existing?.activityIcon ?? 'sparkles';

      roomPresences.set(user.id, {
        userId: user.id,
        username: user.username,
        avatarUrl: user.avatarUrl,
        seatId: currentSeat,
        activity: cleanedActivity,
        activityIcon: resolvedIcon,
      });
    }

    return this.getRoomPresence(roomId);
  }

  removeUserPresence(
    roomId: string,
    userId: string,
  ): { removed: boolean; presences: RoomUserPresence[] } {
    const roomPresences = this.presenceMap.get(roomId);
    if (!roomPresences || !roomPresences.has(userId)) {
      return { removed: false, presences: this.getRoomPresence(roomId) };
    }

    roomPresences.delete(userId);
    if (roomPresences.size === 0) {
      this.presenceMap.delete(roomId);
    }

    return { removed: true, presences: this.getRoomPresence(roomId) };
  }

  clearAll(): void {
    for (const t of this.hostTransferTimers.values()) clearTimeout(t);
    for (const t of this.roomCloseTimers.values()) clearTimeout(t);
    for (const t of this.errorSkipTimers.values()) clearTimeout(t);
    this.hostTransferTimers.clear();
    this.roomCloseTimers.clear();
    this.errorSkipTimers.clear();
    this.playbackMap.clear();
    this.pomodoroMap.clear();
    this.rateLimitMap.clear();
    this.presenceMap.clear();
  }

  async disconnect(): Promise<void> {
    this.clearAll();
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redis = null;
      this.redisReady = false;
    }
  }
}

export const stateStore = new RoomStateStore();
