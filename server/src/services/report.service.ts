import { reportRepository, ReportWithUsers } from '../repositories/report.repository';
import { roomRepository } from '../repositories/room.repository';
import { userRepository } from '../repositories/user.repository';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors';
import { CreateReportInput } from '../validators/admin.validator';

export class ReportService {
  async createReport(reporterId: string, input: CreateReportInput): Promise<ReportWithUsers> {
    if (input.targetType === 'USER') {
      if (input.targetId === reporterId) {
        throw new BadRequestError('Không thể tự báo cáo chính mình', 'SELF_REPORT');
      }
      const targetUser = await userRepository.findAuthStatusById(input.targetId);
      if (!targetUser) {
        throw new NotFoundError('Không tìm thấy tài khoản bị báo cáo', 'TARGET_NOT_FOUND');
      }
    } else {
      const targetRoom = await roomRepository.findById(input.targetId);
      if (!targetRoom) {
        throw new NotFoundError('Không tìm thấy phòng bị báo cáo', 'TARGET_NOT_FOUND');
      }
    }

    const duplicate = await reportRepository.findPendingDuplicate(
      reporterId,
      input.targetType,
      input.targetId,
    );
    if (duplicate) {
      throw new ConflictError(
        'Bạn đã gửi báo cáo cho đối tượng này và báo cáo đang chờ duyệt',
        'ALREADY_REPORTED',
      );
    }

    return reportRepository.create({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
    });
  }
}

export const reportService = new ReportService();
