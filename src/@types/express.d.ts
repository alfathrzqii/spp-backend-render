import type { Role } from "../domain/enums/Role.js";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      rawBody?: string;
      user?: {
        id: number;
        email: string;
        role: Role;
        schoolUnitId: number | null;
        className?: string | null | undefined;
      };
    }
  }
}

export {};
