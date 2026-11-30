import { QueueSourceType } from '@prisma/client';
import { queueRepository } from '../../repositories/queue.repository';
import { roomRepository } from '../../repositories/room.repository';
import {
  AppServer,
  AppSocket,
  emitSocketError,
  queueAddSchema,
  queueRemoveSchema,
  queueReorderSchema,
  queueUpvoteSchema,
  SocketAck,
} from '../types';

const MAX_WAITING_TRACKS_PER_USER = 3;

function detectSourceType(rawUrl: string): QueueSourceType | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be' ||
      host === 'music.youtube.com'
    ) {
      return 'YOUTUBE';
    }
    if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
      return 'SOUNDCLOUD';
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchTrackMetadata(
  trackUrl: string,
  sourceType: QueueSourceType,
): Promise<{ title: string; durationSec: number }> {
  const fallbackTitle =
    sourceType === 'YOUTUBE' ? 'YouTube Track' : 'SoundCloud Track';

  // Skip outbound oEmbed lookup during unit/integration tests
  if (process.env.NODE_ENV === 'test') {
    return { title: fallbackTitle, durationSec: 180 };
  }

  try {
    const endpoint =
      sourceType === 'YOUTUBE'
        ? `https://www.youtube.com/oembed?url=${encodeURIComponent(trackUrl)}&format=json`
        : `https://soundcloud.com/oembed?url=${encodeURIComponent(trackUrl)}&format=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) return { title: fallbackTitle, durationSec: 180 };
    const data = (await res.json()) as { title?: unknown };
    const title =
      typeof data.title === 'string' && data.title.trim().length > 0
        ? data.title.trim().slice(0, 200)
        : fallbackTitle;

    return { title, durationSec: 180 };
  } catch {
    return { title: fallbackTitle, durationSec: 180 };
  }
}

export function registerQueueHandlers(io: AppServer, socket: AppSocket): void {
  // Add track to collaborative queue (BR-03: max 3 WAITING per user)
  socket.on('queue:add', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = queueAddSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Đường dẫn bài hát không hợp lệ', ack);
        return;
      }

      const { roomId, trackUrl } = parsed.data;
      const sourceType = detectSourceType(trackUrl);
      if (!sourceType) {
        emitSocketError(
          socket,
          'UNSUPPORTED_SOURCE',
          'Chỉ hỗ trợ đường dẫn nhạc từ YouTube hoặc SoundCloud',
          ack,
        );
        return;
      }

      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      const userId = socket.data.user.id;
      const waitingCount = await queueRepository.countWaitingByUser(roomId, userId);
      if (waitingCount >= MAX_WAITING_TRACKS_PER_USER) {
        emitSocketError(
          socket,
          'QUEUE_LIMIT_REACHED',
          'Mỗi thành viên chỉ được có tối đa 3 bài đang chờ trong hàng đợi',
          ack,
        );
        return;
      }

      const [{ title, durationSec }, orderIndex] = await Promise.all([
        fetchTrackMetadata(trackUrl, sourceType),
        queueRepository.getNextOrderIndex(roomId),
      ]);

      const added = await queueRepository.addItem({
        roomId,
        addedBy: userId,
        sourceType,
        trackUrl,
        trackTitle: title,
        durationSec,
        status: 'WAITING',
        orderIndex,
      });

      const items = await queueRepository.listByRoom(roomId);
      io.to(roomId).emit('queue:updated', { roomId, items });

      if (typeof ack === 'function') {
        ack({ ok: true, data: { item: added, items } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi thêm bài hát vào hàng chờ', ack);
    }
  });

  // Toggle upvote using QueueVote table
  socket.on('queue:upvote', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = queueUpvoteSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu bình chọn không hợp lệ', ack);
        return;
      }

      const { roomId, queueItemId } = parsed.data;
      const item = await queueRepository.findById(queueItemId);
      if (!item || item.roomId !== roomId) {
        emitSocketError(socket, 'QUEUE_ITEM_NOT_FOUND', 'Bài hát không tồn tại trong phòng', ack);
        return;
      }

      await queueRepository.toggleVote(queueItemId, socket.data.user.id);
      const items = await queueRepository.listByRoom(roomId);
      io.to(roomId).emit('queue:updated', { roomId, items });

      if (typeof ack === 'function') {
        ack({ ok: true, data: { items } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi bình chọn bài hát', ack);
    }
  });

  // Host-only reorder (BR-01)
  socket.on('queue:reorder', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = queueReorderSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Danh sách sắp xếp không hợp lệ', ack);
        return;
      }

      const { roomId, orderedItemIds } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(socket, 'HOST_ONLY', 'Chỉ Chủ phòng mới có quyền sắp xếp hàng chờ', ack);
        return;
      }

      await queueRepository.reorderItems(roomId, orderedItemIds);
      const items = await queueRepository.listByRoom(roomId);
      io.to(roomId).emit('queue:updated', { roomId, items });

      if (typeof ack === 'function') {
        ack({ ok: true, data: { items } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi sắp xếp hàng chờ', ack);
    }
  });

  // Host-only remove (BR-01)
  socket.on('queue:remove', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = queueRemoveSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu xóa bài hát không hợp lệ', ack);
        return;
      }

      const { roomId, queueItemId } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(socket, 'HOST_ONLY', 'Chỉ Chủ phòng mới có quyền xóa bài khỏi hàng chờ', ack);
        return;
      }

      await queueRepository.removeItem(roomId, queueItemId);
      const items = await queueRepository.listByRoom(roomId);
      io.to(roomId).emit('queue:updated', { roomId, items });

      if (typeof ack === 'function') {
        ack({ ok: true, data: { items } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi xóa bài hát khỏi hàng chờ', ack);
    }
  });
}
