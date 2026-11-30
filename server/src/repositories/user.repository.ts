import { AccountStatus, Prisma, User, UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';

export type UserWithoutPassword = Omit<User, 'passwordHash'>;

const USER_PUBLIC_SELECT = {
  id: true,
  username: true,
  email: true,
  avatarUrl: true,
  role: true,
  accountStatus: true,
  favoriteGenres: true,
  statusNote: true,
  statusExpiresAt: true,
  createdAt: true,
} as const;

export class UserRepository {
  async findById(id: string): Promise<UserWithoutPassword | null> {
    return prisma.user.findUnique({
      where: { id },
      select: USER_PUBLIC_SELECT,
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
  }

  async findByUsername(username: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { username },
    });
  }

  async findByEmailOrUsername(identifier: string): Promise<User | null> {
    const isEmail = identifier.includes('@');
    if (isEmail) {
      return this.findByEmail(identifier);
    }
    return this.findByUsername(identifier);
  }

  async findAuthStatusById(id: string): Promise<{ id: string; role: UserRole; accountStatus: AccountStatus } | null> {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        accountStatus: true,
      },
    });
  }

  async createUser(data: {
    email: string;
    username: string;
    passwordHash?: string | null;
    avatarUrl?: string | null;
    favoriteGenres?: Prisma.InputJsonValue;
  }): Promise<UserWithoutPassword> {
    return prisma.user.create({
      data: {
        email: data.email.toLowerCase(),
        username: data.username,
        passwordHash: data.passwordHash ?? null,
        avatarUrl: data.avatarUrl ?? null,
        favoriteGenres: data.favoriteGenres ?? [],
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async updateUserStatusNote(userId: string, statusNote?: string | null): Promise<UserWithoutPassword> {
    const expiresAt = statusNote ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;
    return prisma.user.update({
      where: { id: userId },
      data: {
        statusNote: statusNote ?? null,
        statusExpiresAt: expiresAt,
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async updateAvatar(userId: string, avatarUrl: string): Promise<UserWithoutPassword> {
    return prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
      select: USER_PUBLIC_SELECT,
    });
  }
}

export const userRepository = new UserRepository();
