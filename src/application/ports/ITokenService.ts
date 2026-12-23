import type { Role } from "../../domain/enums/Role.js";

export interface TokenPayload {
  id: number;
  email: string;
  role: Role;
  schoolUnitId: number | null;
  sessionStartedAt?: number | undefined;
  iat?: number | undefined;
  exp?: number | undefined;
}

export interface ITokenService {
  generateToken(payload: TokenPayload): string;
  verifyToken(token: string): TokenPayload;
}
