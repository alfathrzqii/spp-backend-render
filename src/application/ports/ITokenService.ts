import type { Role } from "../../domain/enums/Role.js";

export interface TokenPayload {
  id: number;
  email: string;
  role: Role;
  schoolUnitId: number | null;
  tokenVersion?: number | undefined;
  sessionStartedAt?: number | undefined;
  jti?: string | undefined;
  iat?: number | undefined;
  exp?: number | undefined;
}

export interface ITokenService {
  generateToken(payload: TokenPayload): string;
  verifyToken(token: string): TokenPayload;
  generateOpaqueToken(): { rawToken: string; tokenHash: string };
  hashOpaqueToken(rawToken: string): string;
  generateFamilyId(): string;
}
