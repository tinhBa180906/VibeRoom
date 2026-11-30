import { Request, Response } from 'express';
import { reportService } from '../services/report.service';
import { UnauthorizedError } from '../utils/errors';
import { CreateReportInput } from '../validators/admin.validator';

export class ReportController {
  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const body = req.body as CreateReportInput;
    const report = await reportService.createReport(req.user.id, body);

    res.status(201).json({
      success: true,
      message: 'Đã gửi báo cáo vi phạm tới quản trị viên',
      data: { report },
    });
  }
}

export const reportController = new ReportController();
