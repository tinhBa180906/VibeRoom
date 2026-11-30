import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

const SAFE_USER_SELECT = {
  id: true,
  username: true,
  avatarUrl: true,
} as const;

export const ROOM_WITH_DETAILS_INCLUDE = {
  host: { select: SAFE_USER_SELECT },
  participants: {
    where: { leftAt: null },
    orderBy: { joinedAt: 'asc' as const },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  },
} as const;

export type RoomWithDetails = Prisma.RoomGetPayload<{
  include: typeof ROOM_WITH_DETAILS_INCLUDE;
}>;

export class RoomRepository {
  async createRoom(data: {
    roomCode: string;
    hostId: string;
    title: string;
    genreTag: string;
    themeId: string;
    isPrivate: boolean;
    inviteCode: string | null;
  }): Promise<RoomWithDetails> {
    return prisma.room.create({
      data: {
        roomCode: data.roomCode,
        hostId: data.hostId,
        title: data.title,
        genreTag: data.genreTag,
        themeId: data.themeId,
        isPrivate: data.isPrivate,
        inviteCode: data.inviteCode,
        status: 'ACTIVE',
        participants: {
          create: {
            userId: data.hostId,
            isMuted: false,
          },
        },
      },
      include: ROOM_WITH_DETAILS_INCLUDE,
    });
  }

  async findByCode(roomCode: string): Promise<RoomWithDetails | null> {
    return prisma.room.findUnique({
      where: { roomCode },
      include: ROOM_WITH_DETAILS_INCLUDE,
    });
  }

  async listPublicActiveRooms(params: {
    search?: string;
    genre?: string;
    page: number;
    limit: number;
  }): Promise<{ rooms: RoomWithDetails[]; total: number }> {
    const where: Prisma.RoomWhereInput = {
      status: 'ACTIVE',
      isPrivate: false,
      ...(params.genre ? { genreTag: params.genre } : {}),
      ...(params.search
        ? {
            OR: [
              { title: { contains: params.search, mode: 'insensitive' } },
              { roomCode: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rooms, total] = await Promise.all([
      prisma.room.findMany({
        where,
        include: ROOM_WITH_DETAILS_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      prisma.room.count({ where }),
    ]);

    return { rooms, total };
  }

  async findPublicActiveRoomsForQuickMatch(): Promise<RoomWithDetails[]> {
    return prisma.room.findMany({
      where: {
        status: 'ACTIVE',
        isPrivate: false,
      },
      include: ROOM_WITH_DETAILS_INCLUDE,
      take: 50,
    });
  }

  async updateRoomByHost(
    roomId: string,
    hostId: string,
    data: {
      title?: string;
      genreTag?: string;
      themeId?: string;
      isPrivate?: boolean;
      inviteCode?: string | null;
    },
  ): Promise<RoomWithDetails | null> {
    const updated = await prisma.room.updateMany({
      where: { id: roomId, hostId, status: 'ACTIVE' },
      data,
    });

    if (updated.count === 0) return null;

    return prisma.room.findUnique({
      where: { id: roomId },
      include: ROOM_WITH_DETAILS_INCLUDE,
    });
  }
}

export const roomRepository = new RoomRepository();
