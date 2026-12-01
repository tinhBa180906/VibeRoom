import { Prisma, QueueItemStatus, QueueSourceType } from '@prisma/client';
import { prisma } from '../config/prisma';

const QUEUE_ITEM_INCLUDE = {
  user: {
    select: {
      id: true,
      username: true,
      avatarUrl: true,
    },
  },
  votes: {
    select: {
      userId: true,
    },
  },
} as const;

export type QueueItemWithMeta = Prisma.QueueItemGetPayload<{
  include: typeof QUEUE_ITEM_INCLUDE;
}>;

export class QueueRepository {
  async listByRoom(roomId: string): Promise<QueueItemWithMeta[]> {
    return prisma.queueItem.findMany({
      where: {
        roomId,
        status: { in: ['PLAYING', 'WAITING'] },
      },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: [{ status: 'asc' }, { orderIndex: 'asc' }, { upvotesCount: 'desc' }],
    });
  }

  async countWaitingByUser(roomId: string, userId: string): Promise<number> {
    return prisma.queueItem.count({
      where: {
        roomId,
        addedBy: userId,
        status: 'WAITING',
      },
    });
  }

  async getNextOrderIndex(roomId: string): Promise<number> {
    const agg = await prisma.queueItem.aggregate({
      where: { roomId },
      _max: { orderIndex: true },
    });
    return (agg._max.orderIndex ?? -1) + 1;
  }

  async addItem(data: {
    roomId: string;
    addedBy: string;
    sourceType: QueueSourceType;
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
    durationSec: number;
    status?: QueueItemStatus;
    orderIndex: number;
  }): Promise<QueueItemWithMeta> {
    return prisma.queueItem.create({
      data: {
        roomId: data.roomId,
        addedBy: data.addedBy,
        sourceType: data.sourceType,
        trackUrl: data.trackUrl,
        trackTitle: data.trackTitle,
        thumbnailUrl: data.thumbnailUrl ?? null,
        durationSec: data.durationSec,
        status: data.status ?? 'WAITING',
        orderIndex: data.orderIndex,
      },
      include: QUEUE_ITEM_INCLUDE,
    });
  }

  async findById(queueItemId: string): Promise<QueueItemWithMeta | null> {
    return prisma.queueItem.findUnique({
      where: { id: queueItemId },
      include: QUEUE_ITEM_INCLUDE,
    });
  }

  async toggleVote(queueItemId: string, userId: string): Promise<QueueItemWithMeta> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.queueVote.findUnique({
        where: { queueItemId_userId: { queueItemId, userId } },
      });

      if (existing) {
        await tx.queueVote.delete({
          where: { id: existing.id },
        });
        return tx.queueItem.update({
          where: { id: queueItemId },
          data: { upvotesCount: { decrement: 1 } },
          include: QUEUE_ITEM_INCLUDE,
        });
      }

      await tx.queueVote.create({
        data: { queueItemId, userId },
      });
      return tx.queueItem.update({
        where: { id: queueItemId },
        data: { upvotesCount: { increment: 1 } },
        include: QUEUE_ITEM_INCLUDE,
      });
    });
  }

  async updateStatus(queueItemId: string, status: QueueItemStatus): Promise<QueueItemWithMeta> {
    return prisma.queueItem.update({
      where: { id: queueItemId },
      data: { status },
      include: QUEUE_ITEM_INCLUDE,
    });
  }

  async reorderItems(roomId: string, orderedItemIds: string[]): Promise<void> {
    await prisma.$transaction(
      orderedItemIds.map((id, index) =>
        prisma.queueItem.updateMany({
          where: { id, roomId },
          data: { orderIndex: index },
        }),
      ),
    );
  }

  async removeItem(roomId: string, queueItemId: string): Promise<boolean> {
    const res = await prisma.queueItem.deleteMany({
      where: { id: queueItemId, roomId },
    });
    return res.count > 0;
  }
}

export const queueRepository = new QueueRepository();
