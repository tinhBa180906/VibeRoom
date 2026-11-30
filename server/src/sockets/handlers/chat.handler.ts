import { messageRepository } from '../../repositories/message.repository';
import { roomRepository } from '../../repositories/room.repository';
import { RoomStateStore } from '../state.store';
import {
  AppServer,
  AppSocket,
  chatSendSchema,
  emitSocketError,
  reactionSendSchema,
  sanitizeChatContent,
  SocketAck,
} from '../types';

const CHAT_MAX_MESSAGES = 5;
const CHAT_WINDOW_MS = 10_000;

const REACTION_MAX_EVENTS = 10;
const REACTION_WINDOW_MS = 5_000;

export function registerChatHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore,
): void {
  // Live chat send (mute check, BR-07 5 msg / 10s, XSS filter)
  socket.on('chat:send', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = chatSendSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Tin nhắn không hợp lệ', ack);
        return;
      }

      const { roomId, content } = parsed.data;
      const user = socket.data.user;

      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      const participant = room.participants.find((p) => p.userId === user.id);
      if (!participant) {
        emitSocketError(socket, 'NOT_IN_ROOM', 'Bạn không ở trong phòng này', ack);
        return;
      }

      if (participant.isMuted) {
        emitSocketError(socket, 'USER_MUTED', 'Bạn đang bị Chủ phòng tắt quyền trò chuyện', ack);
        return;
      }

      // BR-07: Max 5 messages / 10 seconds per account
      const allowed = await store.checkRateLimit(
        `chat:${user.id}`,
        CHAT_MAX_MESSAGES,
        CHAT_WINDOW_MS,
      );
      if (!allowed) {
        emitSocketError(
          socket,
          'RATE_LIMITED',
          'Bạn gửi tin nhắn quá nhanh (tối đa 5 tin / 10 giây)',
          ack,
        );
        return;
      }

      const cleanContent = sanitizeChatContent(content);
      if (!cleanContent) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Nội dung tin nhắn không hợp lệ', ack);
        return;
      }

      const saved = await messageRepository.createMessage({
        roomId,
        userId: user.id,
        messageType: 'TEXT',
        content: cleanContent,
      });

      io.to(roomId).emit('chat:message', saved);
      if (typeof ack === 'function') {
        ack({ ok: true, data: saved });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi gửi tin nhắn', ack);
    }
  });

  // Floating reactions (BR-07: max 10 reactions / 5s per account)
  socket.on('reaction:send', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = reactionSendSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Loại biểu cảm không hợp lệ', ack);
        return;
      }

      const { roomId, reactionType } = parsed.data;
      const user = socket.data.user;

      const allowed = await store.checkRateLimit(
        `reaction:${user.id}`,
        REACTION_MAX_EVENTS,
        REACTION_WINDOW_MS,
      );
      if (!allowed) {
        emitSocketError(
          socket,
          'RATE_LIMITED',
          'Bạn thả biểu cảm quá nhanh (tối đa 10 lần / 5 giây)',
          ack,
        );
        return;
      }

      const payload = {
        roomId,
        userId: user.id,
        username: user.username,
        reactionType,
        serverTimestamp: Date.now(),
      };

      io.to(roomId).emit('reaction:broadcast', payload);
      if (typeof ack === 'function') {
        ack({ ok: true, data: payload });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi thả biểu cảm', ack);
    }
  });
}
