import { env } from '../../config/env';
import { messageRepository } from '../../repositories/message.repository';
import { queueRepository } from '../../repositories/queue.repository';
import { roomRepository, RoomWithDetails } from '../../repositories/room.repository';
import { MAX_ROOM_PARTICIPANTS } from '../../services/room.service';
import { RoomStateStore } from '../state.store';
import {
  activityUpdateSchema,
  AppServer,
  AppSocket,
  emitSocketError,
  roomJoinSchema,
  roomLeaveSchema,
  seatSelectSchema,
  SocketAck,
} from '../types';

function formatParticipants(room: RoomWithDetails) {
  return room.participants.map((p) => ({
    id: p.id,
    userId: p.user.id,
    username: p.user.username,
    avatarUrl: p.user.avatarUrl,
    isMuted: p.isMuted,
    joinedAt: p.joinedAt,
    isHost: p.user.id === room.hostId,
  }));
}

async function performHostTransferIfNeeded(
  io: AppServer,
  roomId: string,
  previousHostId: string,
): Promise<void> {
  const room = await roomRepository.findById(roomId);
  if (!room || room.status !== 'ACTIVE') return;
  if (room.hostId !== previousHostId) return;

  // Pick earliest joined active participant who is not the departing host
  const nextHost = room.participants.find((p) => p.userId !== previousHostId);
  if (!nextHost) return;

  const updated = await roomRepository.transferHost(roomId, nextHost.userId);
  if (!updated) return;

  const sysMsg = await messageRepository.createMessage({
    roomId,
    messageType: 'SYSTEM',
    content: `Quyền Chủ phòng đã được chuyển sang @${nextHost.user.username}.`,
  });

  io.to(roomId).emit('room:host_changed', {
    roomId,
    newHostId: nextHost.userId,
    newHostUsername: nextHost.user.username,
    participants: formatParticipants(updated),
  });
  io.to(roomId).emit('chat:message', sysMsg);
}

async function handleMemberDeparture(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore,
  roomId: string,
  isIntentionalLeave: boolean,
): Promise<void> {
  const user = socket.data.user;
  socket.leave(roomId);
  if (socket.data.currentRoomId === roomId) {
    socket.data.currentRoomId = undefined;
    socket.data.currentRoomCode = undefined;
  }

  // Always release any occupied seat / activity presence when leaving or disconnecting
  const presenceCleanup = store.removeUserPresence(roomId, user.id);
  if (presenceCleanup.removed) {
    io.to(roomId).emit('room:presence_updated', {
      roomId,
      presences: presenceCleanup.presences,
    });
  }

  const before = await roomRepository.findById(roomId);
  if (!before || before.status !== 'ACTIVE') return;

  const wasHost = before.hostId === user.id;
  const after = await roomRepository.markParticipantLeft(roomId, user.id);
  if (!after) return;

  const sysMsg = await messageRepository.createMessage({
    roomId,
    messageType: 'SYSTEM',
    content: `@${user.username} đã rời khỏi phòng.`,
  });

  io.to(roomId).emit('room:member_left', {
    roomId,
    userId: user.id,
    username: user.username,
    participants: formatParticipants(after),
  });
  io.to(roomId).emit('chat:message', sysMsg);

  // BR-02: Host transfer logic
  if (wasHost && after.participants.length > 0) {
    if (isIntentionalLeave) {
      store.cancelHostTransfer(roomId);
      await performHostTransferIfNeeded(io, roomId, user.id);
    } else {
      // Unintentional disconnect -> wait 30s (configurable) for host reconnection
      store.scheduleHostTransfer(roomId, env.HOST_DISCONNECT_GRACE_MS, async () => {
        const latest = await roomRepository.findById(roomId);
        if (!latest || latest.status !== 'ACTIVE') return;
        const hostStillOnline = latest.participants.some((p) => p.userId === user.id);
        if (!hostStillOnline) {
          await performHostTransferIfNeeded(io, roomId, user.id);
        }
      });
    }
  }

  // BR-02: Auto-close room if 0 active participants continuously for 5 minutes (configurable)
  if (after.participants.length === 0) {
    store.scheduleRoomClose(roomId, env.EMPTY_ROOM_CLOSE_MS, async () => {
      const latest = await roomRepository.findById(roomId);
      if (latest && latest.status === 'ACTIVE' && latest.participants.length === 0) {
        await roomRepository.closeRoom(roomId);
        io.to(roomId).emit('room:closed', { roomId, reason: 'EMPTY_TIMEOUT' });
      }
    });
  }
}

export function registerRoomHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore,
): void {
  socket.on('room:join', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = roomJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu tham gia phòng không hợp lệ', ack);
        return;
      }

      const { roomCode, inviteCode } = parsed.data;
      const user = socket.data.user;
      const room = await roomRepository.findByCode(roomCode.toUpperCase());

      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng nghe nhạc không tồn tại hoặc đã đóng', ack);
        return;
      }

      const isHost = room.hostId === user.id;
      const isAlreadyIn = room.participants.some((p) => p.userId === user.id);

      // BR-06: Private room invite code enforcement
      if (room.isPrivate && !isHost && !isAlreadyIn) {
        const normalized = inviteCode?.trim().toUpperCase();
        if (!normalized || !room.inviteCode || normalized !== room.inviteCode.toUpperCase()) {
          emitSocketError(
            socket,
            'INVALID_INVITE_CODE',
            'Phòng riêng tư yêu cầu mã mời hợp lệ',
            ack,
          );
          return;
        }
      }

      // Max 50 participants check
      if (!isAlreadyIn && room.participants.length >= MAX_ROOM_PARTICIPANTS) {
        emitSocketError(socket, 'ROOM_FULL', 'Phòng đã đạt giới hạn tối đa 50 thành viên', ack);
        return;
      }

      // Leave previous room if switching
      if (socket.data.currentRoomId && socket.data.currentRoomId !== room.id) {
        await handleMemberDeparture(io, socket, store, socket.data.currentRoomId, true);
      }

      // Cancel pending auto-close or host-transfer timers if rejoining
      store.cancelRoomClose(room.id);
      if (isHost) {
        store.cancelHostTransfer(room.id);
      }

      const updatedRoom = await roomRepository.upsertParticipantJoin(room.id, user.id);
      if (!updatedRoom) {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Không thể tham gia phòng', ack);
        return;
      }

      await socket.join(updatedRoom.id);
      socket.data.currentRoomId = updatedRoom.id;
      socket.data.currentRoomCode = updatedRoom.roomCode;

      const [playbackState, pomodoroState, queueItems, messages] = await Promise.all([
        store.getPlaybackState(updatedRoom.id),
        store.getPomodoroState(updatedRoom.id),
        queueRepository.listByRoom(updatedRoom.id),
        messageRepository.listRecentByRoom(updatedRoom.id, 50),
      ]);

      const statePayload = {
        room: {
          id: updatedRoom.id,
          roomCode: updatedRoom.roomCode,
          title: updatedRoom.title,
          genreTag: updatedRoom.genreTag,
          themeId: updatedRoom.themeId,
          isPrivate: updatedRoom.isPrivate,
          status: updatedRoom.status,
          hostId: updatedRoom.hostId,
          host: updatedRoom.host,
          isHost: updatedRoom.hostId === user.id,
          ...(updatedRoom.hostId === user.id ? { inviteCode: updatedRoom.inviteCode } : {}),
        },
        playbackState,
        pomodoroState,
        participants: formatParticipants(updatedRoom),
        presences: store.getRoomPresence(updatedRoom.id),
        queueItems,
        messages,
      };

      socket.emit('room:state', statePayload);
      if (typeof ack === 'function') {
        ack({ ok: true, data: statePayload });
      }

      const sysMsg = await messageRepository.createMessage({
        roomId: updatedRoom.id,
        messageType: 'SYSTEM',
        content: `@${user.username} đã tham gia phòng.`,
      });

      socket.to(updatedRoom.id).emit('room:member_joined', {
        roomId: updatedRoom.id,
        user: { id: user.id, username: user.username, avatarUrl: user.avatarUrl },
        participants: formatParticipants(updatedRoom),
      });
      io.to(updatedRoom.id).emit('chat:message', sysMsg);
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi tham gia phòng', ack);
    }
  });

  socket.on('room:seat_select', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = seatSelectSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Dữ liệu chọn chỗ ngồi không hợp lệ', ack);
        return;
      }

      const { roomId, seatId } = parsed.data;
      const user = socket.data.user;

      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      const isInRoom = room.participants.some((p) => p.userId === user.id);
      if (!isInRoom) {
        emitSocketError(socket, 'NOT_IN_ROOM', 'Bạn không ở trong phòng này', ack);
        return;
      }

      const result = store.selectSeat(roomId, user, seatId);
      if (!result.ok) {
        emitSocketError(socket, result.code, result.message, ack);
        return;
      }

      const payload = { roomId, presences: result.presences };
      io.to(roomId).emit('room:presence_updated', payload);
      if (typeof ack === 'function') {
        ack({ ok: true, data: payload });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi cập nhật chỗ ngồi', ack);
    }
  });

  socket.on('room:activity_update', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = activityUpdateSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Trạng thái hoạt động không hợp lệ', ack);
        return;
      }

      const { roomId, activity, activityIcon } = parsed.data;
      const user = socket.data.user;

      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      const isInRoom = room.participants.some((p) => p.userId === user.id);
      if (!isInRoom) {
        emitSocketError(socket, 'NOT_IN_ROOM', 'Bạn không ở trong phòng này', ack);
        return;
      }

      const presences = store.setUserActivity(roomId, user, activity, activityIcon);
      const payload = { roomId, presences };
      io.to(roomId).emit('room:presence_updated', payload);
      if (typeof ack === 'function') {
        ack({ ok: true, data: payload });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi cập nhật trạng thái hoạt động', ack);
    }
  });

  socket.on('room:leave', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = roomLeaveSchema.safeParse(rawPayload ?? {});
      const targetRoomId = (parsed.success && parsed.data.roomId) || socket.data.currentRoomId;
      if (!targetRoomId) {
        if (typeof ack === 'function') ack({ ok: true });
        return;
      }

      await handleMemberDeparture(io, socket, store, targetRoomId, true);
      if (typeof ack === 'function') ack({ ok: true });
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi khi rời phòng', ack);
    }
  });

  socket.on('disconnect', async () => {
    try {
      const roomId = socket.data.currentRoomId;
      if (roomId) {
        await handleMemberDeparture(io, socket, store, roomId, false);
      }
    } catch {
      // Ignore cleanup errors on disconnect
    }
  });
}
