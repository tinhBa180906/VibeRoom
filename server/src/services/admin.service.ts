import { AccountStatus, PresetTrack, ReportStatus } from '@prisma/client';
import { adminRepository, AdminStatsDto } from '../repositories/admin.repository';
import { presetRepository } from '../repositories/preset.repository';
import { reportRepository, ReportWithUsers } from '../repositories/report.repository';
import { roomRepository } from '../repositories/room.repository';
import { userRepository, UserWithoutPassword } from '../repositories/user.repository';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { trackMetadataService } from './trackMetadata.service';
import {
  CreatePresetInput,
  ListAdminUsersQuery,
  ResolveReportInput,
  UpdatePresetInput,
} from '../validators/admin.validator';

export class AdminService {
  async getStats(): Promise<AdminStatsDto> {
    return adminRepository.getStats();
  }

  async listReports(status?: ReportStatus): Promise<ReportWithUsers[]> {
    return reportRepository.list(status);
  }

  async resolveReport(
    reportId: string,
    adminId: string,
    input: ResolveReportInput,
  ): Promise<ReportWithUsers> {
    const report = await reportRepository.findById(reportId);
    if (!report) {
      throw new NotFoundError('Không tìm thấy báo cáo vi phạm', 'REPORT_NOT_FOUND');
    }

    if (input.action === 'BAN_USER') {
      if (report.targetType !== 'USER') {
        throw new BadRequestError('Hành động BAN_USER chỉ áp dụng cho báo cáo tài khoản', 'INVALID_ACTION');
      }
      await this.updateUserStatus(report.targetId, adminId, 'BANNED');
    } else if (input.action === 'CLOSE_ROOM') {
      if (report.targetType !== 'ROOM') {
        throw new BadRequestError('Hành động CLOSE_ROOM chỉ áp dụng cho báo cáo phòng', 'INVALID_ACTION');
      }
      await this.closeRoom(report.targetId);
    }

    return reportRepository.resolve(reportId, adminId, input.status);
  }

  async listUsers(query: ListAdminUsersQuery): Promise<{
    users: UserWithoutPassword[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const { users, total } = await adminRepository.listUsers({
      search: query.search || undefined,
      status: query.status,
      page: query.page,
      limit: query.limit,
    });

    return {
      users,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async updateUserStatus(
    targetUserId: string,
    adminId: string,
    accountStatus: AccountStatus,
  ): Promise<UserWithoutPassword> {
    if (targetUserId === adminId) {
      throw new ForbiddenError('Không thể tự khóa hoặc thay đổi trạng thái chính mình', 'CANNOT_BAN_SELF');
    }

    const target = await userRepository.findAuthStatusById(targetUserId);
    if (!target) {
      throw new NotFoundError('Không tìm thấy người dùng', 'USER_NOT_FOUND');
    }

    if (target.role === 'ADMIN') {
      throw new ForbiddenError('Không thể thay đổi trạng thái tài khoản Quản trị viên khác', 'CANNOT_BAN_ADMIN');
    }

    return adminRepository.updateUserAccountStatus(targetUserId, accountStatus);
  }

  async closeRoom(roomId: string): Promise<void> {
    const room = await roomRepository.findById(roomId);
    if (!room) {
      throw new NotFoundError('Không tìm thấy phòng nghe nhạc', 'ROOM_NOT_FOUND');
    }
    await roomRepository.closeRoom(roomId);
  }

  async listAllPresets(): Promise<PresetTrack[]> {
    return presetRepository.listAll();
  }

  async createPreset(adminId: string, input: CreatePresetInput): Promise<PresetTrack> {
    let thumbnailUrl = input.thumbnailUrl ?? null;
    if (!thumbnailUrl && process.env.NODE_ENV !== 'test') {
      const meta = await trackMetadataService.resolveTrackMetadata(input.trackUrl);
      thumbnailUrl = meta?.thumbnailUrl ?? null;
    }

    return presetRepository.create({
      createdBy: adminId,
      title: input.title,
      genreTag: input.genreTag,
      sourceType: input.sourceType,
      trackUrl: input.trackUrl,
      thumbnailUrl,
      isActive: input.isActive,
    });
  }

  async updatePreset(id: string, input: UpdatePresetInput): Promise<PresetTrack> {
    const existing = await presetRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Không tìm thấy bài nhạc mẫu', 'PRESET_NOT_FOUND');
    }
    return presetRepository.updateById(id, input);
  }

  async deletePreset(id: string): Promise<void> {
    const deleted = await presetRepository.deleteById(id);
    if (!deleted) {
      throw new NotFoundError('Không tìm thấy bài nhạc mẫu', 'PRESET_NOT_FOUND');
    }
  }
}

export const adminService = new AdminService();
