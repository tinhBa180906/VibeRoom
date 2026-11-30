import { AccountStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { UserWithoutPassword } from './user.repository';

const ADMIN_USER_SELECT = {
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

export interface AdminStatsDto {
  totalUsers: number;
  activeRooms: number;
  pendingReports: number;
  activePresets: number;
}

export class AdminRepository {
  async getStats(): Promise<AdminStatsDto> {
    const [totalUsers, activeRooms, pendingReports, activePresets] = await Promise.all([
      prisma.user.count(),
      prisma.room.count({ where: { status: 'ACTIVE' } }),
      prisma.report.count({ where: { status: 'PENDING' } }),
      prisma.presetTrack.count({ where: { isActive: true } }),
    ]);

    return { totalUsers, activeRooms, pendingReports, activePresets };
  }

  async listUsers(params: {
    search?: string;
    status?: AccountStatus;
    page: number;
    limit: number;
  }): Promise<{ users: UserWithoutPassword[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      ...(params.status ? { accountStatus: params.status } : {}),
      ...(params.search
        ? {
            OR: [
              { username: { contains: params.search, mode: 'insensitive' } },
              { email: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: ADMIN_USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      prisma.user.count({ where }),
    ]);

    return { users, total };
  }

  async updateUserAccountStatus(
    userId: string,
    accountStatus: AccountStatus,
  ): Promise<UserWithoutPassword> {
    return prisma.user.update({
      where: { id: userId },
      data: { accountStatus },
      select: ADMIN_USER_SELECT,
    });
  }
}

export const adminRepository = new AdminRepository();
