import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { userRepository, UserWithoutPassword } from '../repositories/user.repository';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';
import { signAccessToken } from '../utils/jwt';
import { LoginInput, RegisterInput } from '../validators/auth.validator';

export interface AuthResult {
  user: UserWithoutPassword;
  token: string;
}

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID || undefined);

// Dummy hash used when user is not found so password comparison timing stays consistent
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6v7b0nX5G5G5G5G5G5G5G5G5G5G5G5G';

function sanitizeUser<T extends { passwordHash?: unknown }>(user: T): UserWithoutPassword {
  const { passwordHash: _removed, ...safeUser } = user;
  return safeUser as unknown as UserWithoutPassword;
}

function buildGoogleUsername(email: string): string {
  const prefix = email
    .split('@')[0]
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .slice(0, 20);
  const base = prefix.length >= 3 ? prefix : `vibe_${prefix}`;
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}_${suffix}`.slice(0, 30);
}

export class AuthService {
  async register(input: RegisterInput): Promise<AuthResult> {
    const existingEmail = await userRepository.findByEmail(input.email);
    if (existingEmail) {
      throw new ConflictError('Email đã được sử dụng', 'EMAIL_ALREADY_EXISTS');
    }

    const existingUsername = await userRepository.findByUsername(input.username);
    if (existingUsername) {
      throw new ConflictError('Tên người dùng đã tồn tại', 'USERNAME_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);

    const user = await userRepository.createUser({
      email: input.email,
      username: input.username,
      passwordHash,
    });

    const token = signAccessToken(user.id, user.role);
    return { user, token };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await userRepository.findByEmailOrUsername(input.login);

    if (!user || !user.passwordHash) {
      await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedError(
        'Email/tên người dùng hoặc mật khẩu không chính xác',
        'INVALID_CREDENTIALS',
      );
    }

    const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedError(
        'Email/tên người dùng hoặc mật khẩu không chính xác',
        'INVALID_CREDENTIALS',
      );
    }

    if (user.accountStatus === 'BANNED') {
      throw new ForbiddenError('Tài khoản của bạn đã bị khóa', 'ACCOUNT_BANNED');
    }

    const token = signAccessToken(user.id, user.role);
    return { user: sanitizeUser(user), token };
  }

  async loginWithGoogle(idToken: string): Promise<AuthResult> {
    if (!env.GOOGLE_CLIENT_ID) {
      throw new BadRequestError(
        'Google OAuth chưa được cấu hình trên máy chủ',
        'GOOGLE_OAUTH_NOT_CONFIGURED',
      );
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedError('Google ID token không hợp lệ hoặc đã hết hạn', 'INVALID_GOOGLE_TOKEN');
    }

    if (
      !payload ||
      !payload.email ||
      !payload.email_verified ||
      payload.aud !== env.GOOGLE_CLIENT_ID
    ) {
      throw new UnauthorizedError(
        'Tài khoản Google chưa xác minh email hoặc sai ứng dụng cấp phép',
        'GOOGLE_EMAIL_NOT_VERIFIED',
      );
    }

    const existing = await userRepository.findByEmail(payload.email);

    if (existing) {
      if (existing.accountStatus === 'BANNED') {
        throw new ForbiddenError('Tài khoản của bạn đã bị khóa', 'ACCOUNT_BANNED');
      }

      const safeUser =
        !existing.avatarUrl && payload.picture
          ? await userRepository.updateAvatar(existing.id, payload.picture)
          : sanitizeUser(existing);

      const token = signAccessToken(safeUser.id, safeUser.role);
      return { user: safeUser, token };
    }

    let username = buildGoogleUsername(payload.email);
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await userRepository.findByUsername(username);
      if (!taken) break;
      username = buildGoogleUsername(payload.email);
    }

    const createdUser = await userRepository.createUser({
      email: payload.email,
      username,
      passwordHash: null,
      avatarUrl: payload.picture ?? null,
    });

    const token = signAccessToken(createdUser.id, createdUser.role);
    return { user: createdUser, token };
  }

  async getMe(userId: string): Promise<UserWithoutPassword> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('Không tìm thấy người dùng', 'USER_NOT_FOUND');
    }
    return user;
  }

  async updateStatusNote(userId: string, statusNote?: string | null): Promise<UserWithoutPassword> {
    return userRepository.updateUserStatusNote(userId, statusNote);
  }
}

export const authService = new AuthService();
