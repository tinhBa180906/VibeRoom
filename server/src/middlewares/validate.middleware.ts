import { NextFunction, Request, Response } from 'express';
import { ZodType } from 'zod';
import { BadRequestError } from '../utils/errors';

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.validated = req.validated ?? {};

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(
          'Dữ liệu đầu vào không hợp lệ',
          'VALIDATION_ERROR',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
          })),
        );
      }
      req.body = parsed.data;
      req.validated.body = parsed.data;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        throw new BadRequestError(
          'Tham số truy vấn không hợp lệ',
          'VALIDATION_ERROR',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'query',
            message: issue.message,
          })),
        );
      }
      req.validated.query = parsed.data;
    }

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        throw new BadRequestError(
          'Tham số đường dẫn không hợp lệ',
          'VALIDATION_ERROR',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'params',
            message: issue.message,
          })),
        );
      }
      req.validated.params = parsed.data;
    }

    next();
  };
}
