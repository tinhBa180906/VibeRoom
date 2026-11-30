import { NextFunction, Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { userRepository } from '../repositories/user.repository';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../utils/jwt';

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.length <= 8192) {
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authHeader);
    if (match) return match[1];
  }

  const cookieToken = req.cookies?.viberoom_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0 && cookieToken.length <= 8192) {
    return cookieToken;
  }

  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    throw new UnauthorizedError('Yêu cầu đăng nhập để tiếp tục', 'AUTH_TOKEN_MISSING');
  }

  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError('Phiên đăng nhập không hợp lệ hoặc đã hết hạn', 'AUTH_TOKEN_INVALID');
  }

  const user = await userRepository.findAuthStatusById(claims.sub);
  if (!user) {
    throw new UnauthorizedError('Tài khoản không tồn tại', 'AUTH_USER_NOT_FOUND');
  }

  if (user.accountStatus === 'BANNED') {
    throw new ForbiddenError('Tài khoản của bạn đã bị khóa', 'ACCOUNT_BANNED');
  }

  req.user = {
    id: user.id,
    role: user.role,
    accountStatus: user.accountStatus,
  };

  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để tiếp tục', 'AUTH_TOKEN_MISSING');
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError('Bạn không có quyền truy cập tài nguyên này', 'INSUFFICIENT_ROLE');
    }

    next();
  };
}
