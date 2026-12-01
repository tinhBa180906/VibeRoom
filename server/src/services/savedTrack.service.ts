import { SavedTrack } from '@prisma/client';
import { savedTrackRepository } from '../repositories/savedTrack.repository';
import { ConflictError, NotFoundError } from '../utils/errors';
import { CreateSavedTrackInput } from '../validators/savedTrack.validator';
import { trackMetadataService } from './trackMetadata.service';

export class SavedTrackService {
  async listSavedTracks(userId: string): Promise<SavedTrack[]> {
    return savedTrackRepository.listByUser(userId);
  }

  async saveTrack(userId: string, input: CreateSavedTrackInput): Promise<SavedTrack> {
    const existing = await savedTrackRepository.findByUserAndUrl(userId, input.trackUrl);
    if (existing) {
      throw new ConflictError('Bài hát này đã có trong danh sách đã lưu của bạn', 'ALREADY_SAVED');
    }

    let thumbnailUrl = input.thumbnailUrl ?? null;
    if (!thumbnailUrl && process.env.NODE_ENV !== 'test') {
      const meta = await trackMetadataService.resolveTrackMetadata(input.trackUrl);
      thumbnailUrl = meta?.thumbnailUrl ?? null;
    }

    return savedTrackRepository.create({
      userId,
      sourceType: input.sourceType,
      trackUrl: input.trackUrl,
      trackTitle: input.trackTitle,
      thumbnailUrl,
    });
  }

  async deleteSavedTrack(userId: string, savedTrackId: string): Promise<void> {
    const deleted = await savedTrackRepository.deleteByIdAndUser(savedTrackId, userId);
    if (!deleted) {
      throw new NotFoundError(
        'Không tìm thấy bài hát hoặc bạn không có quyền xóa',
        'SAVED_TRACK_NOT_FOUND',
      );
    }
  }
}

export const savedTrackService = new SavedTrackService();
