import { z } from 'zod';

export const searchUsersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập từ khóa tìm kiếm')
    .max(30, 'Từ khóa tối đa 30 ký tự'),
});

export const friendRequestSchema = z
  .object({
    addresseeId: z.string().uuid('ID người dùng không hợp lệ'),
  })
  .strict();

export const friendshipIdParamsSchema = z.object({
  id: z.string().uuid('ID quan hệ bạn bè không hợp lệ'),
});

export const listPresetsQuerySchema = z.object({
  genre: z.string().trim().max(30).optional(),
});

export type SearchUsersQuery = z.infer<typeof searchUsersQuerySchema>;
export type FriendRequestInput = z.infer<typeof friendRequestSchema>;
export type FriendshipIdParams = z.infer<typeof friendshipIdParamsSchema>;
export type ListPresetsQuery = z.infer<typeof listPresetsQuerySchema>;
