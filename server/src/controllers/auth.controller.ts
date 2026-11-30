import { Request, Response } from 'express';
import { env } from '../config/env';
import { authService } from '../services/auth.service';
import { UnauthorizedError } from '../utils/errors';
import {
  GoogleAuthInput,
  LoginInput,
  RegisterInput,
  UpdateStatusNoteInput,
} from '../validators/auth.validator';

const AUTH_COOKIE_NAME = 'viberoom_token';

function getBaseCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    secure: isProd,
    path: '/',
  };
}

function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getBaseCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export class AuthController {
  async register(req: Request, res: Response): Promise<void> {
    const body = req.body as RegisterInput;
    const result = await authService.register(body);
    setAuthCookie(res, result.token);

    res.status(201).json({
      success: true,
      message: 'Đăng ký tài khoản thành công',
      data: result,
    });
  }

  async login(req: Request, res: Response): Promise<void> {
    const body = req.body as LoginInput;
    const result = await authService.login(body);
    setAuthCookie(res, result.token);

    res.status(200).json({
      success: true,
      message: 'Đăng nhập thành công',
      data: result,
    });
  }

  async googleLogin(req: Request, res: Response): Promise<void> {
    const body = req.body as GoogleAuthInput;
    const result = await authService.loginWithGoogle(body.idToken);
    setAuthCookie(res, result.token);

    res.status(200).json({
      success: true,
      message: 'Đăng nhập Google thành công',
      data: result,
    });
  }

  async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để tiếp tục', 'AUTH_TOKEN_MISSING');
    }
    const user = await authService.getMe(req.user.id);

    res.status(200).json({
      success: true,
      data: { user },
    });
  }

  async updateStatusNote(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError('Yêu cầu đăng nhập để tiếp tục', 'AUTH_TOKEN_MISSING');
    }
    const body = req.body as UpdateStatusNoteInput;
    const user = await authService.updateStatusNote(req.user.id, body.statusNote);

    res.status(200).json({
      success: true,
      message: 'Cập nhật trạng thái thành công',
      data: { user },
    });
  }

  async logout(_req: Request, res: Response): Promise<void> {
    res.clearCookie(AUTH_COOKIE_NAME, getBaseCookieOptions());

    res.status(200).json({
      success: true,
      message: 'Đăng xuất thành công',
    });
  }
}

export const authController = new AuthController();
