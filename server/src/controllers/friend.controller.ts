import { Request, Response } from 'express';
import { friendService } from '../services/friend.service';
import { UnauthorizedError } from '../utils/errors';
import {
  FriendRequestInput,
  FriendshipIdParams,
  SearchUsersQuery,
} from '../validators/friend.validator';

export class FriendController {
  async searchUsers(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const query = req.validated?.query as SearchUsersQuery;
    const users = await friendService.searchUsers(req.user.id, query.q);
    res.status(200).json({
      success: true,
      data: { users },
    });
  }

  async listFriends(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const overview = await friendService.getFriendsOverview(req.user.id);
    res.status(200).json({
      success: true,
      data: overview,
    });
  }

  async sendRequest(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const body = req.body as FriendRequestInput;
    const friendship = await friendService.sendRequest(req.user.id, body.addresseeId);
    res.status(201).json({
      success: true,
      message: 'Đã gửi lời mời kết bạn',
      data: { friendship },
    });
  }

  async acceptRequest(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const params = req.validated?.params as FriendshipIdParams;
    const friendship = await friendService.acceptRequest(params.id, req.user.id);
    res.status(200).json({
      success: true,
      message: 'Đã chấp nhận lời mời kết bạn',
      data: { friendship },
    });
  }

  async removeFriendship(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập', 'AUTH_TOKEN_MISSING');
    }
    const params = req.validated?.params as FriendshipIdParams;
    await friendService.removeFriendship(params.id, req.user.id);
    res.status(200).json({
      success: true,
      message: 'Đã cập nhật danh sách bạn bè',
    });
  }
}

export const friendController = new FriendController();
