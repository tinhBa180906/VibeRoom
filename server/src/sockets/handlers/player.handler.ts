import { env } from '../../config/env';
import { messageRepository } from '../../repositories/message.repository';
import { queueRepository } from '../../repositories/queue.repository';
import { roomRepository } from '../../repositories/room.repository';
import { CircularQueueService } from '../../services/circularQueue.service';
import { RoomStateStore } from '../state.store';
import {
  AppServer,
  AppSocket,
  emitSocketError,
  PlaybackState,
  playerAdvanceSchema,
  playerErrorSchema,
  playerResyncSchema,
  playerSyncSchema,
  SocketAck,
} from '../types';

export function registerPlayerHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore,
  circularService = new CircularQueueService(queueRepository, store),
): void {
  // BR-01: Host-only playback sync (Play / Pause / Seek)
  socket.on('player:sync', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = playerSyncSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu đồng bộ nhạc không hợp lệ', ack);
        return;
      }

      const { roomId, trackId, status, position } = parsed.data;
      const room = await roomRepository.findById(roomId);

      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(
          socket,
          'HOST_ONLY',
          'Chỉ Chủ phòng mới có quyền điều khiển trình phát',
          ack,
        );
        return;
      }

      const nextState: PlaybackState = {
        trackId,
        status,
        position,
        serverTimestamp: Date.now(),
      };

      await store.setPlaybackState(roomId, nextState);
      socket.to(roomId).emit('player:state_updated', nextState);

      if (typeof ack === 'function') {
        ack({ ok: true, data: nextState });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi đồng bộ trình phát', ack);
    }
  });

  // Circular FIFO Advance: Track Ended or Host Skip -> push current to tail, play head
  const handleCircularAdvance = async (
    reason: 'ENDED' | 'SKIP',
    rawPayload: unknown,
    ack?: SocketAck,
  ) => {
    try {
      const parsed = playerAdvanceSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu chuyển bài không hợp lệ', ack);
        return;
      }

      const { roomId, trackId } = parsed.data;
      const room = await roomRepository.findById(roomId);

      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(
          socket,
          'HOST_ONLY',
          'Chỉ Chủ phòng mới có quyền chuyển bài hát',
          ack,
        );
        return;
      }

      const result = await circularService.advanceCircularQueue(roomId, {
        reason,
        expectedTrackId: trackId ?? null,
      });

      if (result.rotated) {
        io.to(roomId).emit('queue:updated', { roomId, items: result.items });
        io.to(roomId).emit('player:state_updated', result.playbackState);
      }

      if (typeof ack === 'function') {
        ack({ ok: true, data: result });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi xoay vòng hàng chờ nhạc', ack);
    }
  };

  socket.on('player:ended', (rawPayload: unknown, ack?: SocketAck) =>
    void handleCircularAdvance('ENDED', rawPayload, ack),
  );

  socket.on('player:skip', (rawPayload: unknown, ack?: SocketAck) =>
    void handleCircularAdvance('SKIP', rawPayload, ack),
  );

  // Listener requests latest sync state
  socket.on('player:resync', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = playerResyncSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Thiếu mã phòng để đồng bộ lại', ack);
        return;
      }

      const state = await store.getPlaybackState(parsed.data.roomId);
      socket.emit('player:state_updated', state);

      if (typeof ack === 'function') {
        ack({ ok: true, data: state });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi lấy trạng thái phát nhạc', ack);
    }
  });

  // BR-08: Track playback error -> mark ERROR (do NOT rotate broken track), auto-skip after 3s
  socket.on('player:error', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = playerErrorSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu báo lỗi bài hát không hợp lệ', ack);
        return;
      }

      const { roomId, queueItemId, errorCode } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      const item = await queueRepository.findById(queueItemId);
      if (!item || item.roomId !== roomId) {
        emitSocketError(
          socket,
          'QUEUE_ITEM_NOT_FOUND',
          'Không tìm thấy bài hát trong hàng chờ',
          ack,
        );
        return;
      }

      await queueRepository.updateStatus(queueItemId, 'ERROR');

      const sysMsg = await messageRepository.createMessage({
        roomId,
        messageType: 'SYSTEM',
        content: `Bài hát "${item.trackTitle}" gặp lỗi nguồn phát (mã ${String(errorCode)}). Tự động chuyển bài sau 3 giây...`,
      });
      io.to(roomId).emit('chat:message', sysMsg);

      const updatedQueue = await queueRepository.listByRoom(roomId);
      io.to(roomId).emit('queue:updated', { roomId, items: updatedQueue });

      store.scheduleErrorSkip(roomId, env.PLAYER_ERROR_SKIP_MS, async () => {
        const items = await queueRepository.listByRoom(roomId);
        const nextWaiting = items.find((q) => q.status === 'WAITING');
        if (!nextWaiting) {
          const pausedState: PlaybackState = {
            trackId: null,
            status: 'PAUSED',
            position: 0,
            serverTimestamp: Date.now(),
          };
          await store.setPlaybackState(roomId, pausedState);
          io.to(roomId).emit('player:state_updated', pausedState);
          return;
        }

        await queueRepository.updateStatus(nextWaiting.id, 'PLAYING');
        const nextQueue = await queueRepository.listByRoom(roomId);
        const nextState: PlaybackState = {
          trackId: nextWaiting.id,
          status: 'PLAYING',
          position: 0,
          serverTimestamp: Date.now(),
        };
        await store.setPlaybackState(roomId, nextState);
        io.to(roomId).emit('queue:updated', { roomId, items: nextQueue });
        io.to(roomId).emit('player:state_updated', nextState);
      });

      if (typeof ack === 'function') {
        ack({ ok: true });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi xử lý sự cố nguồn phát', ack);
    }
  });
}
