import crypto from 'crypto';
import { presetRepository } from '../repositories/preset.repository';
import { queueRepository } from '../repositories/queue.repository';
import { roomRepository, RoomWithDetails } from '../repositories/room.repository';
import { stateStore } from '../sockets/state.store';
import { PlaybackState } from '../sockets/types';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { CreateRoomInput, ListRoomsQuery, UpdateRoomInput } from '../validators/room.validator';
import {
  buildYouTubeMaxResThumbnail,
  detectTrackSource,
  extractYouTubeVideoId,
  upgradeSoundCloudArtwork,
} from './trackMetadata.service';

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

export interface RoomCurrentTrackDto {
  title: string;
  thumbnailUrl: string | null;
  trackUrl: string;
  source: 'YOUTUBE' | 'SOUNDCLOUD';
  isPlaying: boolean;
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
  currentTrack: RoomCurrentTrackDto | null;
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

function normalizeSource(sourceType: string, trackUrl: string): 'YOUTUBE' | 'SOUNDCLOUD' {
  if (sourceType === 'SOUNDCLOUD') return 'SOUNDCLOUD';
  if (sourceType === 'YOUTUBE') return 'YOUTUBE';
  return detectTrackSource(trackUrl) === 'SOUNDCLOUD' ? 'SOUNDCLOUD' : 'YOUTUBE';
}

function resolveDisplayThumbnail(
  rawThumbnail: string | null | undefined,
  source: 'YOUTUBE' | 'SOUNDCLOUD',
  trackUrl: string,
): string | null {
  if (rawThumbnail && rawThumbnail.trim().length > 0) {
    return source === 'SOUNDCLOUD' ? upgradeSoundCloudArtwork(rawThumbnail) : rawThumbnail.trim();
  }
  if (source === 'YOUTUBE') {
    const videoId = extractYouTubeVideoId(trackUrl);
    if (videoId) return buildYouTubeMaxResThumbnail(videoId);
  }
  return null;
}

function resolveCurrentTrack(
  room: RoomWithDetails,
  playbackState?: PlaybackState | null,
): RoomCurrentTrackDto | null {
  const items = Array.isArray(room.queueItems) ? room.queueItems : [];
  if (items.length === 0) return null;

  const matchedByPlayback =
    playbackState?.trackId ? items.find((q) => q.id === playbackState.trackId) : undefined;
  const activeItem =
    matchedByPlayback ?? items.find((q) => q.status === 'PLAYING') ?? items[0];

  if (!activeItem) return null;

  const source = normalizeSource(activeItem.sourceType, activeItem.trackUrl);
  const thumbnailUrl = resolveDisplayThumbnail(
    activeItem.thumbnailUrl,
    source,
    activeItem.trackUrl,
  );
  const isPlaying =
    playbackState && playbackState.trackId
      ? playbackState.status === 'PLAYING'
      : activeItem.status === 'PLAYING';

  return {
    title: activeItem.trackTitle,
    thumbnailUrl,
    trackUrl: activeItem.trackUrl,
    source,
    isPlaying,
  };
}

function toRoomSummary(
  room: RoomWithDetails,
  playbackState?: PlaybackState | null,
): RoomSummaryDto {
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
    currentTrack: resolveCurrentTrack(room, playbackState),
  };
}

function toRoomDetail(
  room: RoomWithDetails,
  currentUserId: string,
  playbackState?: PlaybackState | null,
): RoomDetailDto {
  const isHost = room.hostId === currentUserId;
  return {
    ...toRoomSummary(room, playbackState),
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
    let presetToSeed: Awaited<ReturnType<typeof presetRepository.findById>> = null;
    if (input.presetTrackId) {
      const preset = await presetRepository.findById(input.presetTrackId);
      if (!preset || !preset.isActive) {
        throw new NotFoundError('Không tìm thấy bài nhạc mẫu khả dụng', 'PRESET_NOT_FOUND');
      }
      presetToSeed = preset;
    }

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

    if (presetToSeed) {
      const source = normalizeSource(presetToSeed.sourceType, presetToSeed.trackUrl);
      const seededThumb = resolveDisplayThumbnail(
        presetToSeed.thumbnailUrl,
        source,
        presetToSeed.trackUrl,
      );

      const addedItem = await queueRepository.addItem({
        roomId: created.id,
        addedBy: userId,
        sourceType: presetToSeed.sourceType,
        trackUrl: presetToSeed.trackUrl,
        trackTitle: presetToSeed.title,
        thumbnailUrl: seededThumb,
        durationSec: 180,
        status: 'PLAYING',
        orderIndex: 0,
      });

      const initialPlayback: PlaybackState = {
        trackId: addedItem.id,
        status: 'PLAYING',
        position: 0,
        serverTimestamp: Date.now(),
      };
      await stateStore.setPlaybackState(created.id, initialPlayback);

      const roomWithSeededTrack: RoomWithDetails = {
        ...created,
        queueItems: [
          {
            id: addedItem.id,
            trackTitle: addedItem.trackTitle,
            trackUrl: addedItem.trackUrl,
            thumbnailUrl: addedItem.thumbnailUrl,
            sourceType: addedItem.sourceType,
            status: addedItem.status,
            orderIndex: addedItem.orderIndex,
          },
        ],
      };

      return toRoomDetail(roomWithSeededTrack, userId, initialPlayback);
    }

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

    const playbackStates = await Promise.all(
      rooms.map((room) => stateStore.getPlaybackState(room.id)),
    );

    return {
      rooms: rooms.map((room, idx) => toRoomSummary(room, playbackStates[idx])),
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
    const playback = await stateStore.getPlaybackState(chosen.id);
    return toRoomSummary(chosen, playback);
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

    const playback = await stateStore.getPlaybackState(room.id);
    return toRoomDetail(room, currentUserId, playback);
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

    const playback = await stateStore.getPlaybackState(updated.id);
    return toRoomDetail(updated, currentUserId, playback);
  }
}

export const roomService = new RoomService();
