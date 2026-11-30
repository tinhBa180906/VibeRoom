import { Request, Response } from 'express';
import { roomService } from '../services/room.service';
import { UnauthorizedError } from '../utils/errors';
import {
  CreateRoomInput,
  GetRoomQuery,
  ListRoomsQuery,
  RoomCodeParams,
  UpdateRoomInput,
} from '../validators/room.validator';

export class RoomController {
  async listPublicRooms(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? { page: 1, limit: 20 }) as ListRoomsQuery;
    const result = await roomService.listPublicRooms(query);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  async quickMatch(_req: Request, res: Response): Promise<void> {
    const room = await roomService.quickMatchRoom();

    res.status(200).json({
      success: true,
      data: { room },
    });
  }

  async createRoom(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để tạo phòng', 'AUTH_TOKEN_MISSING');
    }
    const body = req.body as CreateRoomInput;
    const room = await roomService.createRoom(req.user.id, body);

    res.status(201).json({
      success: true,
      message: 'Tạo phòng nghe nhạc thành công',
      data: { room },
    });
  }

  async getRoomByCode(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để vào phòng', 'AUTH_TOKEN_MISSING');
    }
    const params = req.validated?.params as RoomCodeParams;
    const query = (req.validated?.query ?? {}) as GetRoomQuery;
    const room = await roomService.getRoomByCode(params.roomCode, req.user.id, query.inviteCode);

    res.status(200).json({
      success: true,
      data: { room },
    });
  }

  async updateRoom(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để cập nhật phòng', 'AUTH_TOKEN_MISSING');
    }
    const params = req.validated?.params as RoomCodeParams;
    const body = req.body as UpdateRoomInput;
    const room = await roomService.updateRoom(params.roomCode, req.user.id, body);

    res.status(200).json({
      success: true,
      message: 'Cập nhật thông tin phòng thành công',
      data: { room },
    });
  }
}

export const roomController = new RoomController();
