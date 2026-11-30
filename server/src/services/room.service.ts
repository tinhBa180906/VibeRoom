import crypto from 'crypto';
import { roomRepository, RoomWithDetails } from '../repositories/room.repository';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { CreateRoomInput, ListRoomsQuery, UpdateRoomInput } from '../validators/room.validator';

export const MAX_ROOM_PARTICIPANTS = 50;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export interface RoomSummaryDto {
  id: string;
  roomCode: string;
  title: string;
  genreTag: string;
  themeId: string;
  isPrivate: boolean;
  status: string;
  createdAt: Date;
  host: {
    id: string;
    username: string;
    avatarUrl: string | null;
  };
  participantCount: number;
  maxParticipants: number;
}

export interface RoomDetailDto extends RoomSummaryDto {
  inviteCode?: string | null;
  isHost: boolean;
  participants: Array<{
    id: string;
    userId: string;
    username: string;
    avatarUrl: string | null;
    isMuted: boolean;
    joinedAt: Date;
    isHost: boolean;
  }>;
}

function toRoomSummary(room: RoomWithDetails): RoomSummaryDto {
  return {
    id: room.id,
    roomCode: room.roomCode,
    title: room.title,
    genreTag: room.genreTag,
    themeId: room.themeId,
    isPrivate: room.isPrivate,
    status: room.status,
    createdAt: room.createdAt,
    host: room.host,
    participantCount: room.participants.length,
    maxParticipants: MAX_ROOM_PARTICIPANTS,
  };
}

function toRoomDetail(room: RoomWithDetails, currentUserId: string): RoomDetailDto {
  const isHost = room.hostId === currentUserId;
  return {
    ...toRoomSummary(room),
    ...(isHost ? { inviteCode: room.inviteCode } : {}),
    isHost,
    participants: room.participants.map((p) => ({
      id: p.id,
      userId: p.user.id,
      username: p.user.username,
      avatarUrl: p.user.avatarUrl,
      isMuted: p.isMuted,
      joinedAt: p.joinedAt,
      isHost: p.user.id === room.hostId,
    })),
  };
}

export class RoomService {
  async createRoom(userId: string, input: CreateRoomInput): Promise<RoomDetailDto> {
    let roomCode = generateCode(8);
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await roomRepository.findByCode(roomCode);
      if (!existing) break;
      roomCode = generateCode(8);
    }

    const inviteCode = input.isPrivate ? generateCode(8) : null;

    const created = await roomRepository.createRoom({
      roomCode,
      hostId: userId,
      title: input.title,
      genreTag: input.genreTag,
      themeId: input.themeId,
      isPrivate: input.isPrivate,
      inviteCode,
    });

    return toRoomDetail(created, userId);
  }

  async listPublicRooms(query: ListRoomsQuery): Promise<{
    rooms: RoomSummaryDto[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const { rooms, total } = await roomRepository.listPublicActiveRooms({
      search: query.search || undefined,
      genre: query.genre || undefined,
      page: query.page,
      limit: query.limit,
    });

    return {
      rooms: rooms.map(toRoomSummary),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async quickMatchRoom(): Promise<RoomSummaryDto> {
    const candidates = await roomRepository.findPublicActiveRoomsForQuickMatch();
    const available = candidates.filter((r) => r.participants.length < MAX_ROOM_PARTICIPANTS);

    if (available.length === 0) {
      throw new NotFoundError(
        'Hiện không có phòng công khai nào còn chỗ trống',
        'NO_AVAILABLE_ROOM',
      );
    }

    const chosen = available[crypto.randomInt(0, available.length)];
    return toRoomSummary(chosen);
  }

  async getRoomByCode(
    roomCode: string,
    currentUserId: string,
    inviteCode?: string,
  ): Promise<RoomDetailDto> {
    const room = await roomRepository.findByCode(roomCode.toUpperCase());
    if (!room || room.status !== 'ACTIVE') {
      throw new NotFoundError('Phòng nghe nhạc không tồn tại hoặc đã đóng', 'ROOM_NOT_FOUND');
    }

    const isHost = room.hostId === currentUserId;
    const isAlreadyParticipant = room.participants.some((p) => p.userId === currentUserId);

    if (room.isPrivate && !isHost && !isAlreadyParticipant) {
      const normalizedInvite = inviteCode?.trim().toUpperCase();
      if (!normalizedInvite || !room.inviteCode || normalizedInvite !== room.inviteCode.toUpperCase()) {
        throw new ForbiddenError(
          'Phòng riêng tư yêu cầu mã mời hợp lệ để truy cập',
          'INVALID_INVITE_CODE',
        );
      }
    }

    return toRoomDetail(room, currentUserId);
  }

  async updateRoom(
    roomCode: string,
    currentUserId: string,
    input: UpdateRoomInput,
  ): Promise<RoomDetailDto> {
    const room = await roomRepository.findByCode(roomCode.toUpperCase());
    if (!room || room.status !== 'ACTIVE') {
      throw new NotFoundError('Phòng nghe nhạc không tồn tại hoặc đã đóng', 'ROOM_NOT_FOUND');
    }

    if (room.hostId !== currentUserId) {
      throw new ForbiddenError('Chỉ Chủ phòng mới có quyền cập nhật thông tin phòng', 'HOST_ONLY');
    }

    let nextInviteCode = room.inviteCode;
    if (input.isPrivate === true && !room.inviteCode) {
      nextInviteCode = generateCode(8);
    } else if (input.isPrivate === false) {
      nextInviteCode = null;
    }

    const updated = await roomRepository.updateRoomByHost(room.id, currentUserId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.genreTag !== undefined ? { genreTag: input.genreTag } : {}),
      ...(input.themeId !== undefined ? { themeId: input.themeId } : {}),
      ...(input.isPrivate !== undefined
        ? { isPrivate: input.isPrivate, inviteCode: nextInviteCode }
        : {}),
    });

    if (!updated) {
      throw new ForbiddenError('Chỉ Chủ phòng mới có quyền cập nhật thông tin phòng', 'HOST_ONLY');
    }

    return toRoomDetail(updated, currentUserId);
  }
}

export const roomService = new RoomService();
