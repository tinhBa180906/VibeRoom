import { api } from './api';

export type ReportTargetType = 'USER' | 'ROOM';

export interface CreateReportPayload {
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
}

export const reportService = {
  async createReport(payload: CreateReportPayload): Promise<void> {
    await api.post('/reports', payload);
  },
};
