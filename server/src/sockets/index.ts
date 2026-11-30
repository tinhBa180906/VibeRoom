import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { socketAuthMiddleware } from './auth.middleware';
import { registerChatHandlers } from './handlers/chat.handler';
import { registerModerationHandlers } from './handlers/moderation.handler';
import { registerPlayerHandlers } from './handlers/player.handler';
import { registerPomodoroHandlers } from './handlers/pomodoro.handler';
import { registerQueueHandlers } from './handlers/queue.handler';
import { registerRoomHandlers } from './handlers/room.handler';
import { RoomStateStore, stateStore } from './state.store';
import { AppServer, AppSocket } from './types';

export function createSocketServer(
  httpServer: HttpServer,
  customStore: RoomStateStore = stateStore,
): AppServer {
  const io: AppServer = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use((socket, next) => {
    void socketAuthMiddleware(socket as AppSocket, next);
  });

  io.on('connection', (socket: AppSocket) => {
    registerRoomHandlers(io, socket, customStore);
    registerPlayerHandlers(io, socket, customStore);
    registerQueueHandlers(io, socket);
    registerChatHandlers(io, socket, customStore);
    registerPomodoroHandlers(io, socket, customStore);
    registerModerationHandlers(io, socket);
  });

  return io;
}

export { stateStore };
