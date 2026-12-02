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

/**
 * Strict FIFO ordering:
 * - In PostgreSQL enum `QueueItemStatus` (`WAITING`, `PLAYING`, `PLAYED`, `ERROR`),
 *   `status: 'desc'` places the single `PLAYING` item first, followed by all `WAITING`
 *   items strictly in ascending `orderIndex` order (never re-sorted by upvotesCount).
 */
const STRICT_FIFO_ORDER_BY: Prisma.QueueItemOrderByWithRelationInput[] = [
  { status: 'desc' },
  { orderIndex: 'asc' },
  { id: 'asc' },
];

export class QueueRepository {
  async listByRoom(roomId: string): Promise<QueueItemWithMeta[]> {
    return prisma.queueItem.findMany({
      where: {
        roomId,
        status: { in: ['PLAYING', 'WAITING'] },
      },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: STRICT_FIFO_ORDER_BY,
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

  /**
   * Appends a new track at the tail (`maxOrderIndex + 1`) inside a transaction.
   * If the room currently has no active track playing, automatically starts playing
   * the head track (the newly added track when the queue was empty).
   */
  async addItemCircularFifo(data: {
    roomId: string;
    addedBy: string;
    sourceType: QueueSourceType;
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
    durationSec: number;
    activeTrackIdFromState?: string | null;
  }): Promise<{
    added: QueueItemWithMeta;
    autoStarted: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }> {
    return prisma.$transaction(async (tx) => {
      const [agg, existingActive] = await Promise.all([
        tx.queueItem.aggregate({
          where: { roomId: data.roomId },
          _max: { orderIndex: true },
        }),
        tx.queueItem.findMany({
          where: {
            roomId: data.roomId,
            status: { in: ['PLAYING', 'WAITING'] },
          },
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        }),
      ]);

      const nextOrderIndex = (agg._max.orderIndex ?? -1) + 1;
      const hasPlayingTrack = existingActive.some(
        (item) =>
          item.status === 'PLAYING' ||
          (Boolean(data.activeTrackIdFromState) && item.id === data.activeTrackIdFromState),
      );

      // Empty room -> play newly added track immediately
      const shouldPlayAddedImmediately = existingActive.length === 0;

      const added = await tx.queueItem.create({
        data: {
          roomId: data.roomId,
          addedBy: data.addedBy,
          sourceType: data.sourceType,
          trackUrl: data.trackUrl,
          trackTitle: data.trackTitle,
          thumbnailUrl: data.thumbnailUrl ?? null,
          durationSec: data.durationSec,
          status: shouldPlayAddedImmediately ? 'PLAYING' : 'WAITING',
          orderIndex: nextOrderIndex,
        },
        include: QUEUE_ITEM_INCLUDE,
      });

      let autoStarted: QueueItemWithMeta | null = shouldPlayAddedImmediately ? added : null;

      // Edge case: waiting items existed with none marked PLAYING -> start the earliest FIFO head
      if (!shouldPlayAddedImmediately && !hasPlayingTrack && existingActive.length > 0) {
        const headWaiting = existingActive[0];
        autoStarted = await tx.queueItem.update({
          where: { id: headWaiting.id },
          data: { status: 'PLAYING' },
          include: QUEUE_ITEM_INCLUDE,
        });
      }

      const items = await tx.queueItem.findMany({
        where: {
          roomId: data.roomId,
          status: { in: ['PLAYING', 'WAITING'] },
        },
        include: QUEUE_ITEM_INCLUDE,
        orderBy: STRICT_FIFO_ORDER_BY,
      });

      return { added, autoStarted, items };
    });
  }

  /**
   * Rotates the finished/skipped track to the tail (`maxOrderIndex + 1`, `WAITING`)
   * and promotes the lowest-`orderIndex` waiting track to `PLAYING` atomically.
   * Handles 0-track, 1-track (self-loop), and multi-track queues safely.
   */
  async rotateCircularQueue(params: {
    roomId: string;
    currentTrackId?: string | null;
  }): Promise<{
    previousTrackId: string | null;
    nextPlaying: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }> {
    return prisma.$transaction(async (tx) => {
      const activeItems = await tx.queueItem.findMany({
        where: {
          roomId: params.roomId,
          status: { in: ['PLAYING', 'WAITING'] },
        },
        include: QUEUE_ITEM_INCLUDE,
        orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
      });

      if (activeItems.length === 0) {
        return { previousTrackId: null, nextPlaying: null, items: [] };
      }

      const agg = await tx.queueItem.aggregate({
        where: { roomId: params.roomId },
        _max: { orderIndex: true },
      });
      const nextTailOrderIndex = (agg._max.orderIndex ?? 0) + 1;

      const currentItem =
        (params.currentTrackId
          ? activeItems.find((i) => i.id === params.currentTrackId)
          : undefined) ??
        activeItems.find((i) => i.status === 'PLAYING') ??
        activeItems[0];

      // Single-track room: rotate orderIndex to tail and keep status = PLAYING to loop from 0:00
      if (activeItems.length === 1) {
        const looped = await tx.queueItem.update({
          where: { id: currentItem.id },
          data: {
            orderIndex: nextTailOrderIndex,
            status: 'PLAYING',
          },
          include: QUEUE_ITEM_INCLUDE,
        });

        return {
          previousTrackId: currentItem.id,
          nextPlaying: looped,
          items: [looped],
        };
      }

      // Multi-track room (>= 2 items):
      // 1. Move finished/skipped track to the very end of the queue as WAITING
      await tx.queueItem.updateMany({
        where: {
          roomId: params.roomId,
          status: 'PLAYING',
        },
        data: {
          status: 'WAITING',
        },
      });

      await tx.queueItem.update({
        where: { id: currentItem.id },
        data: {
          status: 'WAITING',
          orderIndex: nextTailOrderIndex,
        },
      });

      // 2. Pick the remaining item with the smallest orderIndex as the new PLAYING track
      const remainingSorted = activeItems
        .filter((i) => i.id !== currentItem.id)
        .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));

      const nextHead = remainingSorted[0];
      const nextPlaying = await tx.queueItem.update({
        where: { id: nextHead.id },
        data: { status: 'PLAYING' },
        include: QUEUE_ITEM_INCLUDE,
      });

      const items = await tx.queueItem.findMany({
        where: {
          roomId: params.roomId,
          status: { in: ['PLAYING', 'WAITING'] },
        },
        include: QUEUE_ITEM_INCLUDE,
        orderBy: STRICT_FIFO_ORDER_BY,
      });

      return {
        previousTrackId: currentItem.id,
        nextPlaying,
        items,
      };
    });
  }

  /**
   * Permanently removes a track from the room queue. If the removed track was
   * currently playing, promotes the next FIFO head track (or stops playback if empty).
   */
  async removeItemCircularFifo(params: {
    roomId: string;
    queueItemId: string;
    currentTrackId?: string | null;
  }): Promise<{
    removed: boolean;
    removedPlayingTrack: boolean;
    nextPlaying: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }> {
    return prisma.$transaction(async (tx) => {
      const target = await tx.queueItem.findFirst({
        where: { id: params.queueItemId, roomId: params.roomId },
      });

      if (!target) {
        const items = await tx.queueItem.findMany({
          where: { roomId: params.roomId, status: { in: ['PLAYING', 'WAITING'] } },
          include: QUEUE_ITEM_INCLUDE,
          orderBy: STRICT_FIFO_ORDER_BY,
        });
        return {
          removed: false,
          removedPlayingTrack: false,
          nextPlaying: items.find((i) => i.status === 'PLAYING') ?? null,
          items,
        };
      }

      const wasPlaying =
        target.status === 'PLAYING' ||
        (Boolean(params.currentTrackId) && target.id === params.currentTrackId);

      await tx.queueItem.delete({
        where: { id: target.id },
      });

      let nextPlaying: QueueItemWithMeta | null = null;

      if (wasPlaying) {
        const nextHead = await tx.queueItem.findFirst({
          where: {
            roomId: params.roomId,
            status: { in: ['PLAYING', 'WAITING'] },
          },
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        });

        if (nextHead) {
          nextPlaying = await tx.queueItem.update({
            where: { id: nextHead.id },
            data: { status: 'PLAYING' },
            include: QUEUE_ITEM_INCLUDE,
          });
        }
      }

      const items = await tx.queueItem.findMany({
        where: {
          roomId: params.roomId,
          status: { in: ['PLAYING', 'WAITING'] },
        },
        include: QUEUE_ITEM_INCLUDE,
        orderBy: STRICT_FIFO_ORDER_BY,
      });

      if (!wasPlaying) {
        nextPlaying = items.find((i) => i.status === 'PLAYING') ?? null;
      }

      return {
        removed: true,
        removedPlayingTrack: wasPlaying,
        nextPlaying,
        items,
      };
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

  /**
   * Atomically reorders WAITING items in a room without touching any PLAYING item.
   * Any newly added WAITING items not present in `orderedItemIds` are preserved at the tail
   * in their existing FIFO order so no track is ever dropped or misordered.
   */
  async reorderWaitingItemsCircularFifo(
    roomId: string,
    orderedItemIds: string[],
  ): Promise<QueueItemWithMeta[]> {
    return prisma.$transaction(async (tx) => {
      const [playingMaxAgg, waitingItems] = await Promise.all([
        tx.queueItem.aggregate({
          where: { roomId, status: 'PLAYING' },
          _max: { orderIndex: true },
        }),
        tx.queueItem.findMany({
          where: { roomId, status: 'WAITING' },
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
          select: { id: true },
        }),
      ]);

      if (waitingItems.length === 0) {
        return tx.queueItem.findMany({
          where: { roomId, status: { in: ['PLAYING', 'WAITING'] } },
          include: QUEUE_ITEM_INCLUDE,
          orderBy: STRICT_FIFO_ORDER_BY,
        });
      }

      const waitingIdSet = new Set(waitingItems.map((i) => i.id));
      const seen = new Set<string>();
      const finalOrderedIds: string[] = [];

      for (const id of orderedItemIds) {
        if (waitingIdSet.has(id) && !seen.has(id)) {
          seen.add(id);
          finalOrderedIds.push(id);
        }
      }

      // Preserve any concurrent WAITING items not present in client's payload at the tail
      for (const w of waitingItems) {
        if (!seen.has(w.id)) {
          seen.add(w.id);
          finalOrderedIds.push(w.id);
        }
      }

      const baseOrderIndex = (playingMaxAgg._max.orderIndex ?? -1) + 1;
      for (let idx = 0; idx < finalOrderedIds.length; idx++) {
        await tx.queueItem.update({
          where: { id: finalOrderedIds[idx] },
          data: { orderIndex: baseOrderIndex + idx },
        });
      }

      return tx.queueItem.findMany({
        where: { roomId, status: { in: ['PLAYING', 'WAITING'] } },
        include: QUEUE_ITEM_INCLUDE,
        orderBy: STRICT_FIFO_ORDER_BY,
      });
    });
  }

  async reorderItems(roomId: string, orderedItemIds: string[]): Promise<void> {
    await this.reorderWaitingItemsCircularFifo(roomId, orderedItemIds);
  }

  async removeItem(roomId: string, queueItemId: string): Promise<boolean> {
    const res = await prisma.queueItem.deleteMany({
      where: { id: queueItemId, roomId },
    });
    return res.count > 0;
  }
}

export const queueRepository = new QueueRepository();
