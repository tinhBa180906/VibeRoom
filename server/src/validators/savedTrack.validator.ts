import { z } from 'zod';

function sanitizePlainText(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').trim();
}

export const createSavedTrackSchema = z
  .object({
    sourceType: z.enum(['YOUTUBE', 'SOUNDCLOUD']),
    trackUrl: z.string().trim().url('Đường dẫn bài hát không hợp lệ').max(2048),
    trackTitle: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1, 'Tên bài hát là bắt buộc').max(200, 'Tên bài hát tối đa 200 ký tự')),
    thumbnailUrl: z.string().trim().url('URL ảnh đại diện không hợp lệ').max(2048).nullable().optional(),
  })
  .strict();

export const savedTrackIdParamsSchema = z.object({
  id: z.string().uuid('ID bài hát không hợp lệ'),
});

export type CreateSavedTrackInput = z.infer<typeof createSavedTrackSchema>;
export type SavedTrackIdParams = z.infer<typeof savedTrackIdParamsSchema>;
