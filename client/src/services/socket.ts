import { io, Socket } from 'socket.io-client';
import { AUTH_TOKEN_STORAGE_KEY } from './api';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001';

export type ReactionType = 'HEART' | 'FIRE' | 'COFFEE' | 'HEADPHONES' | 'CLAP';

export interface SocketAckResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export function createRoomSocket(token?: string | null): Socket {
  const resolvedToken = token ?? localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ?? undefined;

  return io(SOCKET_URL, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
    auth: resolvedToken ? { token: resolvedToken } : {},
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
