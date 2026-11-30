import { z } from 'zod';

function sanitizePlainText(input: string): string {
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .trim();
}

export const uuidIdParamsSchema = z.object({
  id: z.string().uuid('ID không hợp lệ'),
});

export const createReportSchema = z
  .object({
    targetType: z.enum(['USER', 'ROOM']),
    targetId: z.string().uuid('ID đối tượng báo cáo không hợp lệ'),
    reason: z
      .string()
      .transform(sanitizePlainText)
      .pipe(
        z
          .string()
          .min(10, 'Lý do báo cáo phải có từ 10 đến 500 ký tự')
          .max(500, 'Lý do báo cáo phải có từ 10 đến 500 ký tự'),
      ),
  })
  .strict();

export const listReportsQuerySchema = z.object({
  status: z.enum(['PENDING', 'RESOLVED', 'DISMISSED']).optional(),
});

export const resolveReportSchema = z
  .object({
    status: z.enum(['RESOLVED', 'DISMISSED']),
    action: z.enum(['NONE', 'BAN_USER', 'CLOSE_ROOM']).default('NONE'),
  })
  .strict();

export const listAdminUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'BANNED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const updateUserStatusSchema = z
  .object({
    accountStatus: z.enum(['ACTIVE', 'BANNED']),
  })
  .strict();

export const createPresetSchema = z
  .object({
    title: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1, 'Tên bài hát là bắt buộc').max(150, 'Tên bài hát tối đa 150 ký tự')),
    genreTag: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1, 'Thể loại là bắt buộc').max(30, 'Thể loại tối đa 30 ký tự')),
    sourceType: z.enum(['YOUTUBE', 'SOUNDCLOUD']),
    trackUrl: z.string().trim().url('Đường dẫn bài hát không hợp lệ').max(2048),
    thumbnailUrl: z.string().trim().url('URL ảnh thu nhỏ không hợp lệ').max(2048).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updatePresetSchema = z
  .object({
    title: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1).max(150))
      .optional(),
    genreTag: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1).max(30))
      .optional(),
    sourceType: z.enum(['YOUTUBE', 'SOUNDCLOUD']).optional(),
    trackUrl: z.string().trim().url().max(2048).optional(),
    thumbnailUrl: z.string().trim().url().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.genreTag !== undefined ||
      data.sourceType !== undefined ||
      data.trackUrl !== undefined ||
      data.thumbnailUrl !== undefined ||
      data.isActive !== undefined,
    { message: 'Cần ít nhất một trường để cập nhật' },
  );

export type UuidIdParams = z.infer<typeof uuidIdParamsSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type ListReportsQuery = z.infer<typeof listReportsQuerySchema>;
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;
export type ListAdminUsersQuery = z.infer<typeof listAdminUsersQuerySchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type CreatePresetInput = z.infer<typeof createPresetSchema>;
export type UpdatePresetInput = z.infer<typeof updatePresetSchema>;
