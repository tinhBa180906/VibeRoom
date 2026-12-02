import { create } from 'zustand';
import { ambientAudio, RoomSeatId } from '@/lib/ambientAudio';
import { ReactionType } from '@/services/socket';

export type { RoomSeatId };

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

export const ACTIVITY_ICON_CHOICES: Array<{
  icon: ActivityIcon;
  label: string;
}> = [
  { icon: 'sparkles', label: 'Cảm hứng' },
  { icon: 'code', label: 'Lập trình' },
  { icon: 'book', label: 'Đọc & Học' },
  { icon: 'headphones', label: 'Thưởng nhạc' },
  { icon: 'coffee', label: 'Cà phê' },
  { icon: 'moon', label: 'Đêm khuya' },
  { icon: 'flame', label: 'Tập trung cao' },
  { icon: 'music', label: 'Giai điệu' },
];

export const QUICK_VIBE_SPARKS: Array<{
  label: string;
  icon: ActivityIcon;
}> = [
  { label: 'Đang code', icon: 'code' },
  { label: 'Chạy deadline', icon: 'flame' },
  { label: 'Đọc sách', icon: 'book' },
  { label: 'Nghe mưa', icon: 'headphones' },
  { label: 'Thức khuya', icon: 'moon' },
  { label: 'Nghỉ tay', icon: 'coffee' },
];

export function getSeatZoneLabel(seatId: RoomSeatId | null | undefined): string | null {
  if (!seatId) return null;
  if (seatId.startsWith('window-')) return 'Cửa sổ mưa';
  if (seatId.startsWith('fireplace-')) return 'Góc lò sưởi';
  if (seatId.startsWith('cafe-')) return 'Quầy cà phê';
  return 'Bàn tập trung';
}

export interface RoomPresence {
  userId: string;
  username: string;
  avatarUrl: string | null;
  seatId: RoomSeatId | null;
  activity: string | null;
  activityIcon: ActivityIcon | null;
}

export interface RoomParticipantState {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  isMuted: boolean;
  joinedAt: string;
  isHost: boolean;
}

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

export interface RealtimeQueueItem {
  id: string;
  roomId: string;
  addedBy: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD' | 'PRESET';
  trackUrl: string;
  trackTitle: string;
  thumbnailUrl?: string | null;
  durationSec: number;
  upvotesCount: number;
  status: 'WAITING' | 'PLAYING' | 'PLAYED' | 'ERROR';
  orderIndex: number;
  user?: {
    id: string;
    username: string;
    avatarUrl: string | null;
  };
  votes?: Array<{ userId: string }>;
}

export interface RealtimeMessage {
  id: string;
  roomId: string;
  userId: string | null;
  messageType: 'TEXT' | 'SYSTEM';
  content: string;
  createdAt: string;
  user?: {
    id: string;
    username: string;
    avatarUrl: string | null;
  } | null;
}

export interface RealtimeRoomMeta {
  id: string;
  roomCode: string;
  title: string;
  genreTag: string;
  themeId: string;
  isPrivate: boolean;
  status: string;
  hostId: string;
  host: {
    id: string;
    username: string;
    avatarUrl: string | null;
  };
  isHost: boolean;
  inviteCode?: string | null;
}

export interface FloatingReactionItem {
  id: string;
  reactionType: ReactionType | string;
  username: string;
  leftPct: number;
  swayPx: number;
  tiltDeg: number;
  durationMs: number;
}

interface RoomStoreState {
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  room: RealtimeRoomMeta | null;
  participants: RoomParticipantState[];
  presences: RoomPresence[];
  isHost: boolean;
  isMuted: boolean;
  playbackState: PlaybackState;
  pomodoroState: PomodoroState;
  queueItems: RealtimeQueueItem[];
  previousTrack: RealtimeQueueItem | null;
  messages: RealtimeMessage[];
  floatingReactions: FloatingReactionItem[];
  toastError: string | null;

  setConnectionStatus: (status: RoomStoreState['connectionStatus']) => void;
  applyRoomState: (
    payload: {
      room: RealtimeRoomMeta;
      playbackState: PlaybackState;
      pomodoroState: PomodoroState;
      participants: RoomParticipantState[];
      presences?: RoomPresence[];
      queueItems: RealtimeQueueItem[];
      messages: RealtimeMessage[];
    },
    currentUserId?: string,
  ) => void;
  setParticipants: (participants: RoomParticipantState[], currentUserId?: string) => void;
  setPresences: (presences: RoomPresence[], currentUserId?: string) => void;
  applyHostChanged: (
    newHostId: string,
    newHostUsername: string,
    participants: RoomParticipantState[],
    currentUserId?: string,
  ) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setPomodoroState: (state: PomodoroState) => void;
  setQueueItems: (items: RealtimeQueueItem[]) => void;
  appendMessage: (msg: RealtimeMessage) => void;
  pushFloatingReaction: (reactionType: ReactionType, username: string) => void;
  removeFloatingReaction: (id: string) => void;
  setToastError: (message: string | null) => void;
  resetRoomState: () => void;
}

const initialPlayback: PlaybackState = {
  trackId: null,
  status: 'PLAYING',
  position: 0,
  serverTimestamp: Date.now(),
};

const initialPomodoro: PomodoroState = {
  mode: '25_5',
  phase: 'FOCUS',
  status: 'IDLE',
  remainingSec: 25 * 60,
  serverTimestamp: Date.now(),
};

function syncMySpatialSeat(presences: RoomPresence[], currentUserId?: string): void {
  if (!currentUserId) return;
  const mine = presences.find((p) => p.userId === currentUserId);
  const targetSeat = mine?.seatId ?? null;
  if (ambientAudio.getCurrentSeat() !== targetSeat) {
    ambientAudio.setSpatialSeat(targetSeat);
  }
}

function resolveActiveTrackFromStore(
  queueItems: RealtimeQueueItem[],
  playbackState: PlaybackState,
): RealtimeQueueItem | null {
  return (
    (playbackState.trackId
      ? queueItems.find((q) => q.id === playbackState.trackId)
      : undefined) ??
    queueItems.find((q) => q.status === 'PLAYING') ??
    queueItems.find((q) => q.status === 'WAITING') ??
    null
  );
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  connectionStatus: 'idle',
  room: null,
  participants: [],
  presences: [],
  isHost: false,
  isMuted: false,
  playbackState: { ...initialPlayback, status: 'PAUSED' },
  pomodoroState: initialPomodoro,
  queueItems: [],
  previousTrack: null,
  messages: [],
  floatingReactions: [],
  toastError: null,

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  applyRoomState: (payload, currentUserId) => {
    const me = currentUserId
      ? payload.participants.find((p) => p.userId === currentUserId)
      : undefined;
    const nextPresences = payload.presences ?? [];
    syncMySpatialSeat(nextPresences, currentUserId);

    set((state) => ({
      room: payload.room,
      participants: payload.participants,
      presences: nextPresences,
      isHost: currentUserId ? payload.room.hostId === currentUserId : payload.room.isHost,
      isMuted: me?.isMuted ?? false,
      playbackState: payload.playbackState,
      pomodoroState: payload.pomodoroState,
      queueItems: payload.queueItems,
      previousTrack: state.room?.id === payload.room.id ? state.previousTrack : null,
      messages: payload.messages,
    }));
  },

  setParticipants: (participants, currentUserId) =>
    set((state) => {
      const me = currentUserId
        ? participants.find((p) => p.userId === currentUserId)
        : undefined;
      return {
        participants,
        isMuted: me ? me.isMuted : state.isMuted,
      };
    }),

  setPresences: (presences, currentUserId) => {
    syncMySpatialSeat(presences, currentUserId);
    set({ presences });
  },

  applyHostChanged: (newHostId, newHostUsername, participants, currentUserId) =>
    set((state) => {
      const isHost = currentUserId ? newHostId === currentUserId : false;
      const nextRoom = state.room
        ? {
            ...state.room,
            hostId: newHostId,
            host: { ...state.room.host, id: newHostId, username: newHostUsername },
            isHost,
          }
        : null;
      return {
        room: nextRoom,
        participants,
        isHost,
      };
    }),

  setPlaybackState: (playbackState) =>
    set((state) => {
      const prevActive = resolveActiveTrackFromStore(state.queueItems, state.playbackState);
      const nextActive = resolveActiveTrackFromStore(state.queueItems, playbackState);
      let nextPreviousTrack = state.previousTrack;
      if (!nextActive) {
        nextPreviousTrack = null;
      } else if (prevActive && prevActive.id !== nextActive.id) {
        nextPreviousTrack = prevActive;
      }
      return {
        playbackState,
        previousTrack: nextPreviousTrack,
      };
    }),
  setPomodoroState: (pomodoroState) => set({ pomodoroState }),
  setQueueItems: (queueItems) =>
    set((state) => {
      const prevActive = resolveActiveTrackFromStore(state.queueItems, state.playbackState);
      const nextActive = resolveActiveTrackFromStore(queueItems, state.playbackState);
      let nextPreviousTrack = state.previousTrack;
      if (!nextActive) {
        nextPreviousTrack = null;
      } else if (prevActive && prevActive.id !== nextActive.id) {
        nextPreviousTrack = prevActive;
      }
      return {
        queueItems,
        previousTrack: nextPreviousTrack,
      };
    }),

  appendMessage: (msg) =>
    set((state) => {
      if (state.messages.some((m) => m.id === msg.id)) return state;
      return { messages: [...state.messages.slice(-99), msg] };
    }),

  pushFloatingReaction: (reactionType, username) =>
    set((state) => {
      const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const direction = Math.random() < 0.5 ? -1 : 1;
      const swayMagnitude = 14 + Math.floor(Math.random() * 14);
      const item: FloatingReactionItem = {
        id,
        reactionType,
        username,
        leftPct: 18 + Math.floor(Math.random() * 64),
        swayPx: direction * swayMagnitude,
        tiltDeg: direction * (4 + Math.floor(Math.random() * 6)),
        durationMs: 2650 + Math.floor(Math.random() * 500),
      };
      return { floatingReactions: [...state.floatingReactions.slice(-19), item] };
    }),

  removeFloatingReaction: (id) =>
    set((state) => ({
      floatingReactions: state.floatingReactions.filter((r) => r.id !== id),
    })),

  setToastError: (toastError) => set({ toastError }),

  resetRoomState: () => {
    ambientAudio.setSpatialSeat(null);
    set({
      connectionStatus: 'idle',
      room: null,
      participants: [],
      presences: [],
      isHost: false,
      isMuted: false,
      playbackState: { ...initialPlayback, status: 'PAUSED', serverTimestamp: Date.now() },
      pomodoroState: { ...initialPomodoro, serverTimestamp: Date.now() },
      queueItems: [],
      previousTrack: null,
      messages: [],
      floatingReactions: [],
      toastError: null,
    });
  },
}));
