import { Request, Response } from 'express';
import { presetRepository } from '../repositories/preset.repository';
import { ListPresetsQuery } from '../validators/friend.validator';

export class PresetController {
  async list(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? {}) as ListPresetsQuery;
    const genre = query.genre && query.genre !== 'Tất cả' ? query.genre : undefined;
    const presets = await presetRepository.listActive(genre);

    res.status(200).json({
      success: true,
      data: { presets },
    });
  }
}

export const presetController = new PresetController();
