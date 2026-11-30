import { api } from './api';

export interface SavedTrackDto {
  id: string;
  userId: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD';
  trackUrl: string;
  trackTitle: string;
  thumbnailUrl: string | null;
  savedAt: string;
}

export interface CreateSavedTrackPayload {
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD';
  trackUrl: string;
  trackTitle: string;
  thumbnailUrl?: string | null;
}

export const savedTrackService = {
  async list(): Promise<SavedTrackDto[]> {
    const res = await api.get<{ success: true; data: { tracks: SavedTrackDto[] } }>('/saved-tracks');
    return res.data.data.tracks;
  },

  async saveTrack(payload: CreateSavedTrackPayload): Promise<SavedTrackDto> {
    const res = await api.post<{ success: true; data: { track: SavedTrackDto } }>(
      '/saved-tracks',
      payload,
    );
    return res.data.data.track;
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/saved-tracks/${encodeURIComponent(id)}`);
  },
};
