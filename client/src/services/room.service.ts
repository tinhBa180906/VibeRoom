import { api } from './api';

export interface RoomHost {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export interface RoomCurrentTrack {
  title: string;
  thumbnailUrl: string | null;
  trackUrl: string;
  source: 'YOUTUBE' | 'SOUNDCLOUD';
  isPlaying: boolean;
}

export interface RoomSummary {
  id: string;
  roomCode: string;
  title: string;
  genreTag: string;
  themeId: string;
  isPrivate: boolean;
  status: string;
  createdAt: string;
  host: RoomHost;
  participantCount: number;
  maxParticipants: number;
  currentTrack?: RoomCurrentTrack | null;
}

export interface RoomParticipantDto {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  isMuted: boolean;
  joinedAt: string;
  isHost: boolean;
}

export interface RoomDetail extends RoomSummary {
  inviteCode?: string | null;
  isHost: boolean;
  participants: RoomParticipantDto[];
}

export interface ListRoomsParams {
  search?: string;
  genre?: string;
  page?: number;
  limit?: number;
}

export interface ListRoomsResponse {
  rooms: RoomSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateRoomRequest {
  title: string;
  genreTag: string;
  themeId: string;
  isPrivate: boolean;
  presetTrackId?: string;
}

export interface UpdateRoomRequest {
  title?: string;
  genreTag?: string;
  themeId?: string;
  isPrivate?: boolean;
}

export const ROOM_THEME_GRADIENTS: Record<string, string> = {
  'midnight-rain': 'from-violet-950/60 via-surface to-indigo-950/50',
  'saigon-night': 'from-amber-950/40 via-surface to-rose-950/30',
  'focus-blue': 'from-sky-950/50 via-surface to-slate-900',
  'dalat-campfire': 'from-orange-950/40 via-surface to-stone-900',
  'cafe-jazz': 'from-purple-950/40 via-surface to-amber-950/30',
};

export const GENRE_GRADIENT_MESH: Record<
  string,
  { gradient: string; orbClass: string; themeId: string }
> = {
  'Lo-fi': {
    gradient: 'from-indigo-950/85 via-[#0b0d17] to-fuchsia-950/55',
    orbClass: 'bg-indigo-500/25',
    themeId: 'midnight-rain',
  },
  Indie: {
    gradient: 'from-amber-950/75 via-[#110d12] to-rose-950/55',
    orbClass: 'bg-rose-500/20',
    themeId: 'saigon-night',
  },
  Chillhop: {
    gradient: 'from-emerald-950/75 via-[#091214] to-cyan-950/55',
    orbClass: 'bg-teal-400/20',
    themeId: 'cafe-jazz',
  },
  Acoustic: {
    gradient: 'from-orange-950/75 via-[#120e0b] to-amber-900/45',
    orbClass: 'bg-amber-500/20',
    themeId: 'dalat-campfire',
  },
  'Deep Focus': {
    gradient: 'from-sky-950/85 via-[#090e18] to-blue-950/60',
    orbClass: 'bg-sky-400/25',
    themeId: 'focus-blue',
  },
};

export function getRoomThemeGradient(themeId: string): string {
  return ROOM_THEME_GRADIENTS[themeId] ?? ROOM_THEME_GRADIENTS['midnight-rain'];
}

export function getGenreGradientStyle(genreTag: string): {
  gradient: string;
  orbClass: string;
  themeId: string;
} {
  return GENRE_GRADIENT_MESH[genreTag] ?? GENRE_GRADIENT_MESH['Lo-fi'];
}

export function extractYouTubeIdClient(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
      return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveTrackArtworkUrl(
  thumbnailUrl: string | null | undefined,
  trackUrl: string,
): string | null {
  if (thumbnailUrl && thumbnailUrl.trim().length > 0) {
    return thumbnailUrl.trim();
  }
  const ytId = extractYouTubeIdClient(trackUrl);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
  }
  return null;
}

export const roomService = {
  async listRooms(params: ListRoomsParams = {}): Promise<ListRoomsResponse> {
    const res = await api.get<{ success: true; data: ListRoomsResponse }>('/rooms', {
      params: {
        ...(params.search ? { search: params.search } : {}),
        ...(params.genre && params.genre !== 'Tất cả' ? { genre: params.genre } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    });
    return res.data.data;
  },

  async quickMatch(): Promise<RoomSummary> {
    const res = await api.get<{ success: true; data: { room: RoomSummary } }>('/rooms/quick-match');
    return res.data.data.room;
  },

  async createRoom(payload: CreateRoomRequest): Promise<RoomDetail> {
    const res = await api.post<{ success: true; data: { room: RoomDetail } }>('/rooms', payload);
    return res.data.data.room;
  },

  async getRoomByCode(roomCode: string, inviteCode?: string): Promise<RoomDetail> {
    const res = await api.get<{ success: true; data: { room: RoomDetail } }>(
      `/rooms/${encodeURIComponent(roomCode)}`,
      {
        params: inviteCode ? { inviteCode } : undefined,
      },
    );
    return res.data.data.room;
  },

  async updateRoom(roomCode: string, payload: UpdateRoomRequest): Promise<RoomDetail> {
    const res = await api.patch<{ success: true; data: { room: RoomDetail } }>(
      `/rooms/${encodeURIComponent(roomCode)}`,
      payload,
    );
    return res.data.data.room;
  },
};
