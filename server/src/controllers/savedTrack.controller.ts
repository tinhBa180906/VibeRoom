import { Request, Response } from 'express';
import { savedTrackService } from '../services/savedTrack.service';
import { UnauthorizedError } from '../utils/errors';
import { CreateSavedTrackInput, SavedTrackIdParams } from '../validators/savedTrack.validator';

export class SavedTrackController {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const tracks = await savedTrackService.listSavedTracks(req.user.id);
    res.status(200).json({
      success: true,
      data: { tracks },
    });
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const body = req.body as CreateSavedTrackInput;
    const track = await savedTrackService.saveTrack(req.user.id, body);
    res.status(201).json({
      success: true,
      message: 'Đã lưu bài hát vào thư viện cá nhân',
      data: { track },
    });
  }

  async remove(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const params = req.validated?.params as SavedTrackIdParams;
    await savedTrackService.deleteSavedTrack(req.user.id, params.id);
    res.status(200).json({
      success: true,
      message: 'Đã xóa bài hát khỏi danh sách đã lưu',
    });
  }
}

export const savedTrackController = new SavedTrackController();
