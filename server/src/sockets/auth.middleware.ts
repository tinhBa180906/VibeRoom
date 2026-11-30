import { userRepository } from '../repositories/user.repository';
import { verifyAccessToken } from '../utils/jwt';
import { AppSocket } from './types';

function parseCookieToken(cookieHeader?: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const [rawKey, ...rawVal] = pair.trim().split('=');
    if (rawKey === 'viberoom_token') {
      const value = rawVal.join('=').trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function extractHandshakeToken(socket: AppSocket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0 && authToken.length <= 8192) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }

  const headerAuth = socket.handshake.headers.authorization;
  if (typeof headerAuth === 'string' && headerAuth.length <= 8192) {
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(headerAuth);
    if (match) return match[1];
  }

  return parseCookieToken(socket.handshake.headers.cookie);
}

export async function socketAuthMiddleware(
  socket: AppSocket,
  next: (err?: Error) => void,
): Promise<void> {
  try {
    const token = extractHandshakeToken(socket);
    if (!token) {
      next(new Error('AUTH_TOKEN_MISSING'));
      return;
    }

    let claims;
    try {
      claims = verifyAccessToken(token);
    } catch {
      next(new Error('AUTH_TOKEN_INVALID'));
      return;
    }

    const user = await userRepository.findById(claims.sub);
    if (!user) {
      next(new Error('AUTH_USER_NOT_FOUND'));
      return;
    }

    if (user.accountStatus === 'BANNED') {
      next(new Error('ACCOUNT_BANNED'));
      return;
    }

    socket.data.user = {
      id: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      role: user.role,
    };

    next();
  } catch {
    next(new Error('AUTH_INTERNAL_ERROR'));
  }
}
