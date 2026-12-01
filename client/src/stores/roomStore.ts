import { create } from 'zustand';
import { ReactionType } from '@/services/socket';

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
  emoji: string;
  username: string;
  leftPct: number;
}

export const REACTION_EMOJI_MAP: Record<ReactionType, string> = {
  HEART: '💜',
  FIRE: '🔥',
  COFFEE: '☕',
  HEADPHONES: '🎧',
  CLAP: '👏',
};

interface RoomStoreState {
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  room: RealtimeRoomMeta | null;
  participants: RoomParticipantState[];
  isHost: boolean;
  isMuted: boolean;
  playbackState: PlaybackState;
  pomodoroState: PomodoroState;
  queueItems: RealtimeQueueItem[];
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
      queueItems: RealtimeQueueItem[];
      messages: RealtimeMessage[];
    },
    currentUserId?: string,
  ) => void;
  setParticipants: (participants: RoomParticipantState[], currentUserId?: string) => void;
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
  status: 'PAUSED',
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

export const useRoomStore = create<RoomStoreState>((set) => ({
  connectionStatus: 'idle',
  room: null,
  participants: [],
  isHost: false,
  isMuted: false,
  playbackState: initialPlayback,
  pomodoroState: initialPomodoro,
  queueItems: [],
  messages: [],
  floatingReactions: [],
  toastError: null,

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  applyRoomState: (payload, currentUserId) => {
    const me = currentUserId
      ? payload.participants.find((p) => p.userId === currentUserId)
      : undefined;
    set({
      room: payload.room,
      participants: payload.participants,
      isHost: currentUserId ? payload.room.hostId === currentUserId : payload.room.isHost,
      isMuted: me?.isMuted ?? false,
      playbackState: payload.playbackState,
      pomodoroState: payload.pomodoroState,
      queueItems: payload.queueItems,
      messages: payload.messages,
    });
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

  setPlaybackState: (playbackState) => set({ playbackState }),
  setPomodoroState: (pomodoroState) => set({ pomodoroState }),
  setQueueItems: (queueItems) => set({ queueItems }),

  appendMessage: (msg) =>
    set((state) => {
      if (state.messages.some((m) => m.id === msg.id)) return state;
      return { messages: [...state.messages.slice(-99), msg] };
    }),

  pushFloatingReaction: (reactionType, username) =>
    set((state) => {
      const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: FloatingReactionItem = {
        id,
        emoji: REACTION_EMOJI_MAP[reactionType] ?? '✨',
        username,
        leftPct: 12 + Math.floor(Math.random() * 76),
      };
      return { floatingReactions: [...state.floatingReactions.slice(-19), item] };
    }),

  removeFloatingReaction: (id) =>
    set((state) => ({
      floatingReactions: state.floatingReactions.filter((r) => r.id !== id),
    })),

  setToastError: (toastError) => set({ toastError }),

  resetRoomState: () =>
    set({
      connectionStatus: 'idle',
      room: null,
      participants: [],
      isHost: false,
      isMuted: false,
      playbackState: { ...initialPlayback, serverTimestamp: Date.now() },
      pomodoroState: { ...initialPomodoro, serverTimestamp: Date.now() },
      queueItems: [],
      messages: [],
      floatingReactions: [],
      toastError: null,
    }),
}));
