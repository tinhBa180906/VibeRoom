import { friendRepository, FriendshipWithUsers } from '../repositories/friend.repository';
import { userRepository } from '../repositories/user.repository';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors';

export interface FriendRoomPresence {
  roomCode: string;
  title: string;
  genreTag: string;
}

export interface FriendItemDto {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  statusNote: string | null;
  currentRoom: FriendRoomPresence | null;
}

export interface FriendRequestDto {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  updatedAt: Date;
}

export type RelationStatus =
  | 'NONE'
  | 'ACCEPTED'
  | 'PENDING_SENT'
  | 'PENDING_RECEIVED'
  | 'BLOCKED';

export interface SearchUserResultDto {
  id: string;
  username: string;
  avatarUrl: string | null;
  statusNote: string | null;
  relationStatus: RelationStatus;
  friendshipId: string | null;
}

function getActiveStatusNote(statusNote: string | null, statusExpiresAt: Date | null): string | null {
  if (!statusNote) return null;
  if (statusExpiresAt && new Date(statusExpiresAt).getTime() <= Date.now()) {
    return null;
  }
  return statusNote;
}

function extractPublicCurrentRoom(
  participations?: Array<{
    room: {
      roomCode: string;
      title: string;
      genreTag: string;
      isPrivate: boolean;
      status: string;
    };
  }>,
): FriendRoomPresence | null {
  if (!participations || participations.length === 0) return null;
  const room = participations[0].room;
  // BR-06: Strictly never expose private or closed rooms
  if (!room || room.isPrivate || room.status !== 'ACTIVE') {
    return null;
  }
  return {
    roomCode: room.roomCode,
    title: room.title,
    genreTag: room.genreTag,
  };
}

export class FriendService {
  async searchUsers(currentUserId: string, query: string): Promise<SearchUserResultDto[]> {
    const [users, friendships] = await Promise.all([
      friendRepository.searchActiveUsers(query, currentUserId, 10),
      friendRepository.listByUser(currentUserId),
    ]);

    const relationByUserId = new Map<
      string,
      { status: RelationStatus; friendshipId: string }
    >();

    for (const f of friendships) {
      const otherId = f.requesterId === currentUserId ? f.addresseeId : f.requesterId;
      let status: RelationStatus = 'NONE';
      if (f.status === 'ACCEPTED') status = 'ACCEPTED';
      else if (f.status === 'BLOCKED') status = 'BLOCKED';
      else if (f.status === 'PENDING') {
        status = f.requesterId === currentUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED';
      }
      relationByUserId.set(otherId, { status, friendshipId: f.id });
    }

    return users.map((u) => {
      const rel = relationByUserId.get(u.id);
      return {
        id: u.id,
        username: u.username,
        avatarUrl: u.avatarUrl,
        statusNote: getActiveStatusNote(u.statusNote, u.statusExpiresAt),
        relationStatus: rel?.status ?? 'NONE',
        friendshipId: rel?.friendshipId ?? null,
      };
    });
  }

  async getFriendsOverview(currentUserId: string): Promise<{
    friends: FriendItemDto[];
    incomingRequests: FriendRequestDto[];
    outgoingRequests: FriendRequestDto[];
  }> {
    const records = await friendRepository.listByUser(currentUserId);

    const friends: FriendItemDto[] = [];
    const incomingRequests: FriendRequestDto[] = [];
    const outgoingRequests: FriendRequestDto[] = [];

    for (const rec of records) {
      const isRequester = rec.requesterId === currentUserId;
      const peer = isRequester ? rec.addressee : rec.requester;

      if (rec.status === 'ACCEPTED') {
        friends.push({
          friendshipId: rec.id,
          userId: peer.id,
          username: peer.username,
          avatarUrl: peer.avatarUrl,
          statusNote: getActiveStatusNote(peer.statusNote, peer.statusExpiresAt),
          currentRoom: extractPublicCurrentRoom(peer.roomParticipations),
        });
      } else if (rec.status === 'PENDING') {
        const reqDto: FriendRequestDto = {
          friendshipId: rec.id,
          userId: peer.id,
          username: peer.username,
          avatarUrl: peer.avatarUrl,
          updatedAt: rec.updatedAt,
        };
        if (isRequester) {
          outgoingRequests.push(reqDto);
        } else {
          incomingRequests.push(reqDto);
        }
      }
    }

    return { friends, incomingRequests, outgoingRequests };
  }

  async sendRequest(requesterId: string, addresseeId: string): Promise<FriendshipWithUsers> {
    if (requesterId === addresseeId) {
      throw new BadRequestError('Không thể tự gửi lời mời kết bạn cho chính mình', 'CANNOT_ADD_SELF');
    }

    const target = await userRepository.findAuthStatusById(addresseeId);
    if (!target || target.accountStatus !== 'ACTIVE') {
      throw new NotFoundError('Không tìm thấy người dùng mục tiêu', 'USER_NOT_FOUND');
    }

    const existing = await friendRepository.findBetweenUsers(requesterId, addresseeId);
    if (existing) {
      if (existing.status === 'BLOCKED') {
        throw new ForbiddenError('Không thể gửi lời mời kết bạn tới người dùng này', 'USER_BLOCKED');
      }
      if (existing.status === 'ACCEPTED') {
        throw new ConflictError('Hai bạn đã là bạn bè', 'ALREADY_FRIENDS');
      }
      throw new ConflictError('Lời mời kết bạn giữa hai người đã tồn tại', 'REQUEST_ALREADY_EXISTS');
    }

    return friendRepository.createRequest(requesterId, addresseeId);
  }

  async acceptRequest(friendshipId: string, currentUserId: string): Promise<FriendshipWithUsers> {
    const existing = await friendRepository.findById(friendshipId);
    if (!existing) {
      throw new NotFoundError('Không tìm thấy lời mời kết bạn', 'FRIENDSHIP_NOT_FOUND');
    }

    if (existing.addresseeId !== currentUserId) {
      throw new ForbiddenError(
        'Chỉ người nhận lời mời mới có quyền chấp nhận kết bạn',
        'NOT_ADDRESSEE',
      );
    }

    if (existing.status !== 'PENDING') {
      throw new BadRequestError('Lời mời kết bạn này không còn ở trạng thái chờ', 'INVALID_STATE');
    }

    const updated = await friendRepository.acceptRequest(friendshipId, currentUserId);
    if (!updated) {
      throw new NotFoundError('Không thể chấp nhận lời mời kết bạn', 'FRIENDSHIP_NOT_FOUND');
    }
    return updated;
  }

  async removeFriendship(friendshipId: string, currentUserId: string): Promise<void> {
    const deleted = await friendRepository.deleteByIdAndParticipant(friendshipId, currentUserId);
    if (!deleted) {
      throw new NotFoundError(
        'Không tìm thấy quan hệ bạn bè hoặc bạn không có quyền thao tác',
        'FRIENDSHIP_NOT_FOUND',
      );
    }
  }
}

export const friendService = new FriendService();
