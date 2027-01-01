export interface RefreshTokenRecord {
  id: number;
  tokenHash: string;
  familyId: string;
  userId: number;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface CreateRefreshTokenDTO {
  tokenHash: string;
  familyId: string;
  userId: number;
  expiresAt: Date;
  ipAddress?: string | null | undefined;
  userAgent?: string | null | undefined;
}

export interface IRefreshTokenRepository {
  create(data: CreateRefreshTokenDTO): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeById(id: number): Promise<void>;
  revokeByTokenHash(tokenHash: string): Promise<void>;
  revokeFamily(familyId: string): Promise<void>;
  revokeAllForUser(userId: number): Promise<void>;
  deleteExpired(): Promise<number>;
}
