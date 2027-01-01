import { createHash, randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import type { ITokenService, TokenPayload } from "../../application/ports/ITokenService.js";
import { logger } from "./WinstonLogger.js";

export type { TokenPayload };

const JWT_ALGORITHM = "HS256" as const;

export class TokenService implements ITokenService {
  private readonly secret: string;

  constructor() {
    const isTestEnv =
      process.env["NODE_ENV"] === "test" || process.env["VITEST"] === "true";
    const configuredSecret = process.env["JWT_SECRET"]?.trim();

    if (!configuredSecret || configuredSecret === "default_secret") {
      if (isTestEnv) {
        this.secret = "test-only-ephemeral-jwt-secret-key-do-not-use-in-prod";
      } else {
        throw new Error(
          "FATAL: Environment variable JWT_SECRET wajib dikonfigurasi dan tidak boleh menggunakan nilai default."
        );
      }
    } else {
      if (!isTestEnv && configuredSecret.length < 32) {
        logger.warn(
          "Peringatan Keamanan: JWT_SECRET kurang dari 32 karakter. Gunakan secret acak minimal 32 karakter di produksi."
        );
      }
      this.secret = configuredSecret;
    }
  }

  generateToken(payload: TokenPayload): string {
    return jwt.sign(payload, this.secret, {
      algorithm: JWT_ALGORITHM,
      expiresIn: "15m",
      jwtid: randomUUID(),
    });
  }

  verifyToken(token: string): TokenPayload {
    return jwt.verify(token, this.secret, {
      algorithms: [JWT_ALGORITHM],
    }) as TokenPayload;
  }

  generateOpaqueToken(): { rawToken: string; tokenHash: string } {
    const rawToken = randomBytes(48).toString("base64url");
    return {
      rawToken,
      tokenHash: this.hashOpaqueToken(rawToken),
    };
  }

  hashOpaqueToken(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex");
  }

  generateFamilyId(): string {
    return randomUUID();
  }
}
