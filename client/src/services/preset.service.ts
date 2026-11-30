import { api } from './api';

export interface PresetTrackDto {
  id: string;
  title: string;
  genreTag: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD';
  trackUrl: string;
  thumbnailUrl: string | null;
  isActive: boolean;
}

export const presetService = {
  async listPresets(genre?: string): Promise<PresetTrackDto[]> {
    const res = await api.get<{ success: true; data: { presets: PresetTrackDto[] } }>('/presets', {
      params: genre && genre !== 'Tất cả' ? { genre } : undefined,
    });
    return res.data.data.presets;
  },
};
