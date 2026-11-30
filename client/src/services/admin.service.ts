import { api } from './api';
import { AuthUser } from './auth.service';
import { PresetTrackDto } from './preset.service';

export interface AdminStats {
  totalUsers: number;
  activeRooms: number;
  pendingReports: number;
  activePresets: number;
}

export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';

export interface AdminReportDto {
  id: string;
  reporterId: string;
  resolvedBy: string | null;
  targetType: 'USER' | 'ROOM';
  targetId: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reporter: {
    id: string;
    username: string;
    avatarUrl: string | null;
  };
  resolver: {
    id: string;
    username: string;
    avatarUrl: string | null;
  } | null;
}

export interface AdminUsersResponse {
  users: AuthUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreatePresetPayload {
  title: string;
  genreTag: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD';
  trackUrl: string;
  thumbnailUrl?: string | null;
  isActive?: boolean;
}

export const adminService = {
  async getStats(): Promise<AdminStats> {
    const res = await api.get<{ success: true; data: AdminStats }>('/admin/stats');
    return res.data.data;
  },

  async listReports(status?: ReportStatus): Promise<AdminReportDto[]> {
    const res = await api.get<{ success: true; data: { reports: AdminReportDto[] } }>(
      '/admin/reports',
      { params: status ? { status } : undefined },
    );
    return res.data.data.reports;
  },

  async resolveReport(
    id: string,
    payload: { status: 'RESOLVED' | 'DISMISSED'; action?: 'NONE' | 'BAN_USER' | 'CLOSE_ROOM' },
  ): Promise<void> {
    await api.patch(`/admin/reports/${encodeURIComponent(id)}`, {
      status: payload.status,
      action: payload.action ?? 'NONE',
    });
  },

  async listUsers(params: {
    search?: string;
    status?: 'ACTIVE' | 'BANNED';
    page?: number;
    limit?: number;
  }): Promise<AdminUsersResponse> {
    const res = await api.get<{ success: true; data: AdminUsersResponse }>('/admin/users', {
      params: {
        ...(params.search ? { search: params.search } : {}),
        ...(params.status ? { status: params.status } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    });
    return res.data.data;
  },

  async updateUserStatus(id: string, accountStatus: 'ACTIVE' | 'BANNED'): Promise<void> {
    await api.patch(`/admin/users/${encodeURIComponent(id)}/status`, { accountStatus });
  },

  async closeRoom(id: string): Promise<void> {
    await api.patch(`/admin/rooms/${encodeURIComponent(id)}/close`);
  },

  async listAllPresets(): Promise<PresetTrackDto[]> {
    const res = await api.get<{ success: true; data: { presets: PresetTrackDto[] } }>(
      '/admin/presets',
    );
    return res.data.data.presets;
  },

  async createPreset(payload: CreatePresetPayload): Promise<PresetTrackDto> {
    const res = await api.post<{ success: true; data: { preset: PresetTrackDto } }>(
      '/admin/presets',
      payload,
    );
    return res.data.data.preset;
  },

  async updatePreset(
    id: string,
    payload: Partial<CreatePresetPayload>,
  ): Promise<PresetTrackDto> {
    const res = await api.patch<{ success: true; data: { preset: PresetTrackDto } }>(
      `/admin/presets/${encodeURIComponent(id)}`,
      payload,
    );
    return res.data.data.preset;
  },

  async deletePreset(id: string): Promise<void> {
    await api.delete(`/admin/presets/${encodeURIComponent(id)}`);
  },
};
