import { z } from 'zod';

function sanitizePlainText(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').trim();
}

const roomTitleSchema = z
  .string()
  .transform(sanitizePlainText)
  .pipe(
    z
      .string()
      .min(3, 'Tên phòng phải có từ 3 đến 50 ký tự')
      .max(50, 'Tên phòng phải có từ 3 đến 50 ký tự'),
  );

export const createRoomSchema = z
  .object({
    title: roomTitleSchema,
    genreTag: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1, 'Thể loại nhạc là bắt buộc').max(30, 'Thể loại tối đa 30 ký tự')),
    themeId: z
      .string()
      .trim()
      .min(1, 'Chủ đề hình nền là bắt buộc')
      .max(30, 'Mã chủ đề tối đa 30 ký tự')
      .default('midnight-rain'),
    isPrivate: z.boolean().default(false),
    presetTrackId: z.string().uuid('Mã bài nhạc mẫu không hợp lệ').optional(),
  })
  .strict();

export const updateRoomSchema = z
  .object({
    title: roomTitleSchema.optional(),
    genreTag: z
      .string()
      .transform(sanitizePlainText)
      .pipe(z.string().min(1).max(30))
      .optional(),
    themeId: z.string().trim().min(1).max(30).optional(),
    isPrivate: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.genreTag !== undefined ||
      data.themeId !== undefined ||
      data.isPrivate !== undefined,
    { message: 'Cần cung cấp ít nhất một trường để cập nhật' },
  );

export const listRoomsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  genre: z.string().trim().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const roomCodeParamsSchema = z.object({
  roomCode: z
    .string()
    .trim()
    .min(1, 'Mã phòng là bắt buộc')
    .max(12, 'Mã phòng không hợp lệ'),
});

export const getRoomQuerySchema = z.object({
  inviteCode: z.string().trim().max(16).optional(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type ListRoomsQuery = z.infer<typeof listRoomsQuerySchema>;
export type RoomCodeParams = z.infer<typeof roomCodeParamsSchema>;
export type GetRoomQuery = z.infer<typeof getRoomQuerySchema>;
