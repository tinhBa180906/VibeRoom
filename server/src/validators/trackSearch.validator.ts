import { z } from 'zod';

export const trackSearchQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(2, 'Từ khóa tìm kiếm phải có ít nhất 2 ký tự')
      .max(120, 'Từ khóa tìm kiếm tối đa 120 ký tự'),
    source: z.enum(['all', 'youtube', 'soundcloud']).default('all'),
    limit: z.coerce.number().int().min(1).max(12).default(8),
  })
  .strict();

export type TrackSearchQuery = z.infer<typeof trackSearchQuerySchema>;
