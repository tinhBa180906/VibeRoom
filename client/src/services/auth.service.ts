import { api } from './api';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  accountStatus: 'ACTIVE' | 'BANNED';
  favoriteGenres: string[];
  statusNote: string | null;
  statusExpiresAt: string | null;
  createdAt: string;
}

export interface AuthPayload {
  user: AuthUser;
  token: string;
}

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
}

export interface LoginRequest {
  login: string;
  password: string;
}

export const authService = {
  async register(payload: RegisterRequest): Promise<AuthPayload> {
    const res = await api.post<{ success: true; data: AuthPayload }>('/auth/register', payload);
    return res.data.data;
  },

  async login(payload: LoginRequest): Promise<AuthPayload> {
    const res = await api.post<{ success: true; data: AuthPayload }>('/auth/login', payload);
    return res.data.data;
  },

  async googleLogin(idToken: string): Promise<AuthPayload> {
    const res = await api.post<{ success: true; data: AuthPayload }>('/auth/google', { idToken });
    return res.data.data;
  },

  async getMe(): Promise<AuthUser> {
    const res = await api.get<{ success: true; data: { user: AuthUser } }>('/auth/me');
    return res.data.data.user;
  },

  async updateStatusNote(statusNote: string | null): Promise<AuthUser> {
    const res = await api.patch<{ success: true; data: { user: AuthUser } }>('/auth/me/status', {
      statusNote,
    });
    return res.data.data.user;
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout');
  },
};
