import { z } from 'zod';

export const getLyricsQuerySchema = z
  .object({
    title: z.string().trim().max(200, 'Tên bài hát tối đa 200 ký tự').optional(),
    q: z.string().trim().max(200).optional(),
    artist: z.string().trim().max(150).optional(),
    durationSec: z.coerce.number().min(0).max(36000).optional(),
    duration: z.coerce.number().min(0).max(36000).optional(),
    query: z.string().trim().max(200).optional(),
  })
  .refine((data) => Boolean((data.title && data.title.length > 0) || (data.q && data.q.length > 0)), {
    message: 'Tên bài hát là bắt buộc',
    path: ['title'],
  });

export type GetLyricsQuery = z.infer<typeof getLyricsQuerySchema>;
