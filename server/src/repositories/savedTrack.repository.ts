import { SavedTrack, TrackSourceType } from '@prisma/client';
import { prisma } from '../config/prisma';

export class SavedTrackRepository {
  async listByUser(userId: string): Promise<SavedTrack[]> {
    return prisma.savedTrack.findMany({
      where: { userId },
      orderBy: { savedAt: 'desc' },
    });
  }

  async findByUserAndUrl(userId: string, trackUrl: string): Promise<SavedTrack | null> {
    return prisma.savedTrack.findUnique({
      where: { userId_trackUrl: { userId, trackUrl } },
    });
  }

  async create(data: {
    userId: string;
    sourceType: TrackSourceType;
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
  }): Promise<SavedTrack> {
    return prisma.savedTrack.create({
      data: {
        userId: data.userId,
        sourceType: data.sourceType,
        trackUrl: data.trackUrl,
        trackTitle: data.trackTitle,
        thumbnailUrl: data.thumbnailUrl ?? null,
      },
    });
  }

  async deleteByIdAndUser(id: string, userId: string): Promise<boolean> {
    const result = await prisma.savedTrack.deleteMany({
      where: { id, userId },
    });
    return result.count > 0;
  }
}

export const savedTrackRepository = new SavedTrackRepository();
