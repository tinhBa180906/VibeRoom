import { api } from './api';

export interface RoomHost {
  id: string;
  username: string;
  avatarUrl: string | null;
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

export function getRoomThemeGradient(themeId: string): string {
  return ROOM_THEME_GRADIENTS[themeId] ?? ROOM_THEME_GRADIENTS['midnight-rain'];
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
