import { Prisma, Report, ReportStatus, ReportTargetType } from '@prisma/client';
import { prisma } from '../config/prisma';

const REPORT_USER_SELECT = {
  id: true,
  username: true,
  avatarUrl: true,
} as const;

export const REPORT_WITH_USERS_INCLUDE = {
  reporter: { select: REPORT_USER_SELECT },
  resolver: { select: REPORT_USER_SELECT },
} as const;

export type ReportWithUsers = Prisma.ReportGetPayload<{
  include: typeof REPORT_WITH_USERS_INCLUDE;
}>;

export class ReportRepository {
  async findPendingDuplicate(
    reporterId: string,
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<Report | null> {
    return prisma.report.findFirst({
      where: {
        reporterId,
        targetType,
        targetId,
        status: 'PENDING',
      },
    });
  }

  async create(data: {
    reporterId: string;
    targetType: ReportTargetType;
    targetId: string;
    reason: string;
  }): Promise<ReportWithUsers> {
    return prisma.report.create({
      data: {
        reporterId: data.reporterId,
        targetType: data.targetType,
        targetId: data.targetId,
        reason: data.reason,
        status: 'PENDING',
      },
      include: REPORT_WITH_USERS_INCLUDE,
    });
  }

  async findById(id: string): Promise<ReportWithUsers | null> {
    return prisma.report.findUnique({
      where: { id },
      include: REPORT_WITH_USERS_INCLUDE,
    });
  }

  async list(status?: ReportStatus): Promise<ReportWithUsers[]> {
    return prisma.report.findMany({
      where: status ? { status } : undefined,
      include: REPORT_WITH_USERS_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async resolve(id: string, resolvedBy: string, status: ReportStatus): Promise<ReportWithUsers> {
    return prisma.report.update({
      where: { id },
      data: {
        status,
        resolvedBy,
      },
      include: REPORT_WITH_USERS_INCLUDE,
    });
  }
}

export const reportRepository = new ReportRepository();
