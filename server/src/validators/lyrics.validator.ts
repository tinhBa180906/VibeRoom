import { z } from 'zod';

export const getLyricsQuerySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Tên bài hát là bắt buộc')
    .max(200, 'Tên bài hát tối đa 200 ký tự'),
  durationSec: z.coerce.number().min(0).max(36000).optional(),
  query: z.string().trim().max(200).optional(),
});

export type GetLyricsQuery = z.infer<typeof getLyricsQuerySchema>;
