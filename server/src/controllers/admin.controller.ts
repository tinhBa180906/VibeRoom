import { Request, Response } from 'express';
import { adminService } from '../services/admin.service';
import { UnauthorizedError } from '../utils/errors';
import {
  CreatePresetInput,
  ListAdminUsersQuery,
  ListReportsQuery,
  ResolveReportInput,
  UpdatePresetInput,
  UpdateUserStatusInput,
  UuidIdParams,
} from '../validators/admin.validator';

export class AdminController {
  async getStats(_req: Request, res: Response): Promise<void> {
    const stats = await adminService.getStats();
    res.status(200).json({ success: true, data: stats });
  }

  async listReports(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? {}) as ListReportsQuery;
    const reports = await adminService.listReports(query.status);
    res.status(200).json({ success: true, data: { reports } });
  }

  async resolveReport(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    const params = req.validated?.params as UuidIdParams;
    const body = req.body as ResolveReportInput;
    const report = await adminService.resolveReport(params.id, req.user.id, body);
    res.status(200).json({
      success: true,
      message: 'Đã xử lý báo cáo vi phạm',
      data: { report },
    });
  }

  async listUsers(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? { page: 1, limit: 20 }) as ListAdminUsersQuery;
    const result = await adminService.listUsers(query);
    res.status(200).json({ success: true, data: result });
  }

  async updateUserStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    const params = req.validated?.params as UuidIdParams;
    const body = req.body as UpdateUserStatusInput;
    const user = await adminService.updateUserStatus(params.id, req.user.id, body.accountStatus);
    res.status(200).json({
      success: true,
      message:
        body.accountStatus === 'BANNED'
          ? 'Đã khóa tài khoản người dùng'
          : 'Đã mở khóa tài khoản người dùng',
      data: { user },
    });
  }

  async closeRoom(req: Request, res: Response): Promise<void> {
    const params = req.validated?.params as UuidIdParams;
    await adminService.closeRoom(params.id);
    res.status(200).json({
      success: true,
      message: 'Đã đóng phòng nghe nhạc',
    });
  }

  async listPresets(_req: Request, res: Response): Promise<void> {
    const presets = await adminService.listAllPresets();
    res.status(200).json({ success: true, data: { presets } });
  }

  async createPreset(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    const body = req.body as CreatePresetInput;
    const preset = await adminService.createPreset(req.user.id, body);
    res.status(201).json({
      success: true,
      message: 'Đã thêm bài nhạc mẫu mới',
      data: { preset },
    });
  }

  async updatePreset(req: Request, res: Response): Promise<void> {
    const params = req.validated?.params as UuidIdParams;
    const body = req.body as UpdatePresetInput;
    const preset = await adminService.updatePreset(params.id, body);
    res.status(200).json({
      success: true,
      message: 'Đã cập nhật bài nhạc mẫu',
      data: { preset },
    });
  }

  async deletePreset(req: Request, res: Response): Promise<void> {
    const params = req.validated?.params as UuidIdParams;
    await adminService.deletePreset(params.id);
    res.status(200).json({
      success: true,
      message: 'Đã xóa bài nhạc mẫu',
    });
  }
}

export const adminController = new AdminController();
