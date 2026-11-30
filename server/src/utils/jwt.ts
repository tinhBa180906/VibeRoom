import jwt, { JwtPayload, SignOptions, VerifyOptions } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env';

const JWT_ISSUER = 'viberoom-api';
const JWT_AUDIENCE = 'viberoom-client';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export function signAccessToken(userId: string, role: UserRole): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    subject: userId,
  };

  return jwt.sign({ role }, env.JWT_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const verifyOptions: VerifyOptions & { complete?: false } = {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    complete: false,
  };

  const decoded = jwt.verify(token, env.JWT_SECRET, verifyOptions) as string | JwtPayload;
  if (
    !decoded ||
    typeof decoded !== 'object' ||
    typeof decoded.sub !== 'string' ||
    !decoded.sub ||
    typeof decoded.role !== 'string' ||
    !Number.isSafeInteger(decoded.exp) ||
    !Number.isSafeInteger(decoded.iat) ||
    (decoded.exp as number) <= (decoded.iat as number)
  ) {
    throw new Error('Invalid access token claims');
  }

  return {
    sub: decoded.sub,
    role: decoded.role as UserRole,
    iat: decoded.iat as number,
    exp: decoded.exp as number,
  };
}
