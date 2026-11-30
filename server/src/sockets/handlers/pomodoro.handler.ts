import { roomRepository } from '../../repositories/room.repository';
import { RoomStateStore } from '../state.store';
import {
  AppServer,
  AppSocket,
  emitSocketError,
  pomodoroControlSchema,
  PomodoroMode,
  PomodoroState,
  SocketAck,
} from '../types';

function getFocusSeconds(mode: PomodoroMode): number {
  return mode === '50_10' ? 50 * 60 : 25 * 60;
}

export function registerPomodoroHandlers(
  io: AppServer,
  socket: AppSocket,
  store: RoomStateStore,
): void {
  // BR-01 & BR-05: Host-only shared Pomodoro control
  socket.on('pomodoro:control', async (rawPayload: unknown, ack?: SocketAck) => {
    try {
      const parsed = pomodoroControlSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitSocketError(socket, 'VALIDATION_ERROR', 'Lệnh điều khiển Pomodoro không hợp lệ', ack);
        return;
      }

      const { roomId, action, mode } = parsed.data;
      const room = await roomRepository.findById(roomId);
      if (!room || room.status !== 'ACTIVE') {
        emitSocketError(socket, 'ROOM_NOT_FOUND', 'Phòng không tồn tại hoặc đã đóng', ack);
        return;
      }

      if (room.hostId !== socket.data.user.id) {
        emitSocketError(
          socket,
          'HOST_ONLY',
          'Chỉ Chủ phòng mới có quyền điều khiển đồng hồ Pomodoro',
          ack,
        );
        return;
      }

      const current = await store.getPomodoroState(roomId);
      const now = Date.now();
      let nextState: PomodoroState;

      if (action === 'RESET') {
        nextState = {
          mode,
          phase: 'FOCUS',
          status: 'IDLE',
          remainingSec: getFocusSeconds(mode),
          serverTimestamp: now,
        };
      } else if (action === 'PAUSE') {
        const elapsedSec =
          current.status === 'RUNNING'
            ? Math.floor((now - current.serverTimestamp) / 1000)
            : 0;
        nextState = {
          ...current,
          mode,
          status: 'PAUSED',
          remainingSec: Math.max(0, current.remainingSec - elapsedSec),
          serverTimestamp: now,
        };
      } else {
        // START
        const baseRemaining =
          current.mode !== mode || current.status === 'IDLE' || current.remainingSec <= 0
            ? getFocusSeconds(mode)
            : current.remainingSec;
        nextState = {
          mode,
          phase: current.mode !== mode ? 'FOCUS' : current.phase,
          status: 'RUNNING',
          remainingSec: baseRemaining,
          serverTimestamp: now,
        };
      }

      await store.setPomodoroState(roomId, nextState);
      io.to(roomId).emit('pomodoro:state_updated', nextState);

      if (typeof ack === 'function') {
        ack({ ok: true, data: nextState });
      }
    } catch {
      emitSocketError(socket, 'INTERNAL_ERROR', 'Lỗi điều khiển đồng hồ Pomodoro', ack);
    }
  });
}
