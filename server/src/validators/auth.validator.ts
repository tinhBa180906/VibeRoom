import { z } from 'zod';

export const registerSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Email không đúng định dạng')
      .max(120, 'Email tối đa 120 ký tự')
      .toLowerCase(),
    username: z
      .string()
      .trim()
      .min(3, 'Tên người dùng phải có ít nhất 3 ký tự')
      .max(30, 'Tên người dùng tối đa 30 ký tự')
      .regex(/^[a-zA-Z0-9_]+$/, 'Tên người dùng chỉ được chứa chữ cái, số và dấu gạch dưới'),
    password: z
      .string()
      .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
      .max(100, 'Mật khẩu tối đa 100 ký tự')
      .regex(/[a-z]/, 'Mật khẩu phải chứa ít nhất một chữ thường')
      .regex(/[A-Z]/, 'Mật khẩu phải chứa ít nhất một chữ hoa')
      .regex(/[0-9]/, 'Mật khẩu phải chứa ít nhất một chữ số'),
  })
  .strict();

export const loginSchema = z
  .object({
    login: z.string().trim().min(1, 'Vui lòng nhập email hoặc tên người dùng'),
    password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
  })
  .strict();

export const googleAuthSchema = z
  .object({
    idToken: z.string().trim().min(1, 'idToken Google là bắt buộc'),
  })
  .strict();

export const updateStatusNoteSchema = z
  .object({
    statusNote: z
      .string()
      .trim()
      .max(60, 'Ghi chú trạng thái tối đa 60 ký tự')
      .nullable()
      .optional(),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
export type UpdateStatusNoteInput = z.infer<typeof updateStatusNoteSchema>;
