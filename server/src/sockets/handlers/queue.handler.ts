import { queueRepository } from '../../repositories/queue.repository';
import { roomRepository } from '../../repositories/room.repository';
import { CircularQueueService } from '../../services/circularQueue.service';
import {
  buildYouTubeMaxResThumbnail,
  detectTrackSource,
  extractYouTubeVideoId,
  trackMetadataService,
  upgradeSoundCloudArtwork,
} from '../../services/trackMetadata.service';
import { RoomStateStore, stateStore } from '../state.store';
import {
  AppServer,
  AppSocket,
  emitSocketError,
  queueAddSchema,
  queueRemoveSchema,
  queueReorderSchema,
  queueUpvoteSchema,
  sanitizeChatContent,
  SocketAck,
} from '../types';

export const MAX_WAITING_TRACKS_PER_MEMBER = 3;

export function registerQueueHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore = stateStore,
  circularService = new CircularQueueService(queueRepository, store),
): void {
  // Add track to circular FIFO queue (BR-03: Host is unlimited; regular members max 3 WAITING)
  socket.on('queue:add', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = queueAddSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Đường dẫn bài hát không hợp lệ', ack);
        return;
      }

      const {
        roomId,
        trackUrl,
        trackTitle: providedTitle,
        thumbnailUrl: providedThumb,
        durationSec: providedDuration,
      } = parsed.data;
      const sourceType = detectTrackSource(trackUrl);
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
      const isHost = room.hostId === userId;
      if (!isHost) {
        const waitingCount = await queueRepository.countWaitingByUser(roomId, userId);
        if (waitingCount >= MAX_WAITING_TRACKS_PER_MEMBER) {
          emitSocketError(
            socket,
            'QUEUE_LIMIT_REACHED',
            'Mỗi thành viên chỉ được có tối đa 3 bài đang chờ trong hàng đợi',
            ack,
          );
          return;
        }
      }

      const sanitizedProvidedTitle = providedTitle
        ? sanitizeChatContent(providedTitle).slice(0, 200)
        : '';

      let finalSource = sourceType;
      let finalUrl = trackUrl;
      let finalTitle =
        sanitizedProvidedTitle ||
        (sourceType === 'YOUTUBE' ? 'YouTube Track' : 'SoundCloud Track');
      let finalThumb: string | null = providedThumb ?? null;
      let finalDuration = providedDuration ?? 180;

      if (sanitizedProvidedTitle.length > 0) {
        if (!finalThumb && sourceType === 'YOUTUBE') {
          const ytId = extractYouTubeVideoId(trackUrl);
          if (ytId) finalThumb = buildYouTubeMaxResThumbnail(ytId);
        } else if (finalThumb && sourceType === 'SOUNDCLOUD') {
          finalThumb = upgradeSoundCloudArtwork(finalThumb);
        }
      } else {
        const resolved = await trackMetadataService.resolveTrackMetadata(trackUrl);
        if (resolved) {
          finalSource = resolved.sourceType;
          finalUrl = resolved.canonicalUrl;
          finalTitle = resolved.title;
          finalThumb = resolved.thumbnailUrl;
          finalDuration = resolved.durationSec;
        }
      }

      const { added, items, playbackUpdated } = await circularService.addTrack({
        roomId,
        addedBy: userId,
        sourceType: finalSource,
        trackUrl: finalUrl,
        trackTitle: finalTitle,
        thumbnailUrl: finalThumb,
        durationSec: finalDuration,
      });

      io.to(roomId).emit('queue:updated', { roomId, items });
      if (playbackUpdated) {
        io.to(roomId).emit('player:state_updated', playbackUpdated);
      }

      if (typeof ack === 'function') {
        ack({ ok: true, data: { item: added, items, playbackState: playbackUpdated } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi thêm bài hát vào hàng chờ', ack);
    }
  });

  // Toggle upvote (preserves strict FIFO orderIndex, only updates visual upvotesCount)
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

  // Host-only manual reorder (BR-01)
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

  // Host-only permanent removal (BR-01) — if active track removed, promotes next FIFO head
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
        emitSocketError(
          socket,
          'HOST_ONLY',
          'Chỉ Chủ phòng mới có quyền xóa bài khỏi hàng chờ',
          ack,
        );
        return;
      }

      const { items, playbackUpdated } = await circularService.removeTrack(roomId, queueItemId);
      io.to(roomId).emit('queue:updated', { roomId, items });
      if (playbackUpdated) {
        io.to(roomId).emit('player:state_updated', playbackUpdated);
      }

      if (typeof ack === 'function') {
        ack({ ok: true, data: { items, playbackState: playbackUpdated } });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi xóa bài hát khỏi hàng chờ', ack);
    }
  });
}
