import { PresetTrack, TrackSourceType } from '@prisma/client';
import { prisma } from '../config/prisma';

export class PresetRepository {
  async listActive(genreTag?: string): Promise<PresetTrack[]> {
    return prisma.presetTrack.findMany({
      where: {
        isActive: true,
        ...(genreTag ? { genreTag } : {}),
      },
      orderBy: [{ genreTag: 'asc' }, { title: 'asc' }],
    });
  }

  async listAll(): Promise<PresetTrack[]> {
    return prisma.presetTrack.findMany({
      orderBy: [{ isActive: 'desc' }, { genreTag: 'asc' }, { title: 'asc' }],
    });
  }

  async findById(id: string): Promise<PresetTrack | null> {
    return prisma.presetTrack.findUnique({ where: { id } });
  }

  async create(data: {
    createdBy: string;
    title: string;
    genreTag: string;
    sourceType: TrackSourceType;
    trackUrl: string;
    thumbnailUrl?: string | null;
    isActive: boolean;
  }): Promise<PresetTrack> {
    return prisma.presetTrack.create({
      data: {
        createdBy: data.createdBy,
        title: data.title,
        genreTag: data.genreTag,
        sourceType: data.sourceType,
        trackUrl: data.trackUrl,
        thumbnailUrl: data.thumbnailUrl ?? null,
        isActive: data.isActive,
      },
    });
  }

  async updateById(
    id: string,
    data: {
      title?: string;
      genreTag?: string;
      sourceType?: TrackSourceType;
      trackUrl?: string;
      thumbnailUrl?: string | null;
      isActive?: boolean;
    },
  ): Promise<PresetTrack> {
    return prisma.presetTrack.update({
      where: { id },
      data,
    });
  }

  async deleteById(id: string): Promise<boolean> {
    const res = await prisma.presetTrack.deleteMany({ where: { id } });
    return res.count > 0;
  }
}

export const presetRepository = new PresetRepository();
