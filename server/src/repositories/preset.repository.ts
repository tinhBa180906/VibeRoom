import { PresetTrack } from '@prisma/client';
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
}

export const presetRepository = new PresetRepository();
