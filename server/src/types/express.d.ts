import { AccountStatus, UserRole } from '@prisma/client';

export interface AuthUserContext {
  id: string;
  role: UserRole;
  accountStatus: AccountStatus;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserContext;
      validated?: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}
