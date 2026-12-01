import { messageRepository } from '../../repositories/message.repository';
import { roomRepository } from '../../repositories/room.repository';
import { RoomStateStore, stateStore } from '../state.store';
import {
  AppServer,
  AppSocket,
  emitSocketError,
  kickMemberSchema,
  muteMemberSchema,
  SocketAck,
  transferHostSchema,
} from '../types';

export function registerModerationHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore = stateStore,
): void {
  // BR-01: Host transfers host role manually
  socket.on('room:transfer_host', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = transferHostSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu chuyển quyền Host không hợp lệ', ack);
        return;
      }

      const { roomId, targetUserId } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(socket, 'HOST_ONLY', 'Chỉ Chủ phòng mới có quyền chuyển giao Host', ack);
        return;
      }

      const target = room.participants.find((p) => p.userId === targetUserId);
      if (!target) {
        emitSocketError(socket, 'TARGET_NOT_IN_ROOM', 'Thành viên mục tiêu không có trong phòng', ack);
        return;
      }

      const updated = await roomRepository.transferHost(roomId, targetUserId);
      if (!updated) return;

      const sysMsg = await messageRepository.createMessage({
        roomId,
        messageType: 'SYSTEM',
        content: `Chủ phòng đã chuyển quyền quản trị cho @${target.user.username}.`,
      });

      io.to(roomId).emit('room:host_changed', {
        roomId,
        newHostId: targetUserId,
        newHostUsername: target.user.username,
        participants: updated.participants.map((p) => ({
          id: p.id,
          userId: p.user.id,
          username: p.user.username,
          avatarUrl: p.user.avatarUrl,
          isMuted: p.isMuted,
          joinedAt: p.joinedAt,
          isHost: p.user.id === updated.hostId,
        })),
      });
      io.to(roomId).emit('chat:message', sysMsg);

      if (typeof ack === 'function') ack({ ok: true });
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi chuyển quyền Host', ack);
    }
  });

  // BR-01: Host mutes/unmutes a member's chat
  socket.on('room:mute_member', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = muteMemberSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu tắt chat không hợp lệ', ack);
        return;
      }

      const { roomId, targetUserId, isMuted } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(socket, 'HOST_ONLY', 'Chỉ Chủ phòng mới có quyền tắt chat thành viên', ack);
        return;
      }

      const updated = await roomRepository.setParticipantMuted(roomId, targetUserId, isMuted);
      if (!updated) return;

      io.to(roomId).emit('room:member_muted', {
        roomId,
        targetUserId,
        isMuted,
        participants: updated.participants.map((p) => ({
          id: p.id,
          userId: p.user.id,
          username: p.user.username,
          avatarUrl: p.user.avatarUrl,
          isMuted: p.isMuted,
          joinedAt: p.joinedAt,
          isHost: p.user.id === updated.hostId,
        })),
      });

      if (typeof ack === 'function') ack({ ok: true });
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi cập nhật trạng thái chat thành viên', ack);
    }
  });

  // BR-01: Host kicks a member out of the room
  socket.on('room:kick_member', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = kickMemberSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu mời ra khỏi phòng không hợp lệ', ack);
        return;
      }

      const { roomId, targetUserId } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(socket, 'HOST_ONLY', 'Chỉ Chủ phòng mới có quyền mời thành viên ra khỏi phòng', ack);
        return;
      }

      if (targetUserId === room.hostId) {
        emitSocketError(socket, 'CANNOT_KICK_HOST', 'Không thể tự kick Chủ phòng', ack);
        return;
      }

      const target = room.participants.find((p) => p.userId === targetUserId);
      const updated = await roomRepository.markParticipantLeft(roomId, targetUserId);

      // Force all sockets of targetUserId to leave Socket.IO room
      const socketsInRoom = await io.in(roomId).fetchSockets();
      for (const s of socketsInRoom) {
        if (s.data.user.id === targetUserId) {
          s.emit('room:kicked', {
            roomId,
            reason: 'Bạn đã bị Chủ phòng mời ra khỏi phòng.',
          });
          s.leave(roomId);
          s.data.currentRoomId = undefined;
          s.data.currentRoomCode = undefined;
        }
      }

      if (updated) {
        const presenceCleanup = store.removeUserPresence(roomId, targetUserId);
        if (presenceCleanup.removed) {
          io.to(roomId).emit('room:presence_updated', {
            roomId,
            presences: presenceCleanup.presences,
          });
        }
        const sysMsg = await messageRepository.createMessage({
          roomId,
          messageType: 'SYSTEM',
          content: `@${target?.user.username ?? 'thành viên'} đã bị mời ra khỏi phòng.`,
        });
        io.to(roomId).emit('room:member_left', {
          roomId,
          userId: targetUserId,
          username: target?.user.username ?? '',
          participants: updated.participants.map((p) => ({
            id: p.id,
            userId: p.user.id,
            username: p.user.username,
            avatarUrl: p.user.avatarUrl,
            isMuted: p.isMuted,
            joinedAt: p.joinedAt,
            isHost: p.user.id === updated.hostId,
          })),
        });
        io.to(roomId).emit('chat:message', sysMsg);
      }

      if (typeof ack === 'function') ack({ ok: true });
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi mời thành viên ra khỏi phòng', ack);
    }
  });
}
