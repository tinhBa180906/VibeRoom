import { Friendship, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

const FRIEND_USER_SELECT = {
  id: true,
  username: true,
  avatarUrl: true,
  statusNote: true,
  statusExpiresAt: true,
  roomParticipations: {
    where: {
      leftAt: null,
      room: {
        status: 'ACTIVE' as const,
        isPrivate: false,
      },
    },
    orderBy: { joinedAt: 'desc' as const },
    take: 1,
    select: {
      room: {
        select: {
          id: true,
          roomCode: true,
          title: true,
          genreTag: true,
          isPrivate: true,
          status: true,
        },
      },
    },
  },
} as const;

export const FRIENDSHIP_WITH_USERS_INCLUDE = {
  requester: { select: FRIEND_USER_SELECT },
  addressee: { select: FRIEND_USER_SELECT },
} as const;

export type FriendshipWithUsers = Prisma.FriendshipGetPayload<{
  include: typeof FRIENDSHIP_WITH_USERS_INCLUDE;
}>;

export interface SearchedUserRecord {
  id: string;
  username: string;
  avatarUrl: string | null;
  statusNote: string | null;
  statusExpiresAt: Date | null;
}

export class FriendRepository {
  async searchActiveUsers(
    query: string,
    excludeUserId: string,
    limit = 10,
  ): Promise<SearchedUserRecord[]> {
    return prisma.user.findMany({
      where: {
        accountStatus: 'ACTIVE',
        id: { not: excludeUserId },
        username: { contains: query, mode: 'insensitive' },
      },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        statusNote: true,
        statusExpiresAt: true,
      },
      orderBy: { username: 'asc' },
      take: limit,
    });
  }

  async findById(id: string): Promise<Friendship | null> {
    return prisma.friendship.findUnique({ where: { id } });
  }

  async findBetweenUsers(userA: string, userB: string): Promise<Friendship | null> {
    return prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId: userA, addresseeId: userB },
          { requesterId: userB, addresseeId: userA },
        ],
      },
    });
  }

  async listByUser(userId: string): Promise<FriendshipWithUsers[]> {
    return prisma.friendship.findMany({
      where: {
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      include: FRIENDSHIP_WITH_USERS_INCLUDE,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createRequest(requesterId: string, addresseeId: string): Promise<FriendshipWithUsers> {
    return prisma.friendship.create({
      data: {
        requesterId,
        addresseeId,
        status: 'PENDING',
      },
      include: FRIENDSHIP_WITH_USERS_INCLUDE,
    });
  }

  async acceptRequest(id: string, addresseeId: string): Promise<FriendshipWithUsers | null> {
    const res = await prisma.friendship.updateMany({
      where: { id, addresseeId, status: 'PENDING' },
      data: { status: 'ACCEPTED' },
    });
    if (res.count === 0) return null;

    return prisma.friendship.findUnique({
      where: { id },
      include: FRIENDSHIP_WITH_USERS_INCLUDE,
    });
  }

  async deleteByIdAndParticipant(id: string, userId: string): Promise<boolean> {
    const res = await prisma.friendship.deleteMany({
      where: {
        id,
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
    });
    return res.count > 0;
  }
}

export const friendRepository = new FriendRepository();
