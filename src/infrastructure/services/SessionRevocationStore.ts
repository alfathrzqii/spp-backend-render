import { createHash } from "node:crypto";

const DEFAULT_TOKEN_TTL_MS = 16 * 60 * 1000; // 16 menit (> masa aktif JWT 15 menit)
const USER_REVOCATION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam (batas maksimal sesi absolut)
const MAX_REVOKED_ENTRIES = 10_000;

const revokedTokenHashes = new Map<string, number>();
const revokedUserBeforeSec = new Map<number, { revokedAtSec: number; expiresAtMs: number }>();

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function pruneExpiredEntries(nowMs: number): void {
  for (const [hash, expiresAt] of revokedTokenHashes.entries()) {
    if (nowMs >= expiresAt) {
      revokedTokenHashes.delete(hash);
    }
  }
  for (const [userId, entry] of revokedUserBeforeSec.entries()) {
    if (nowMs >= entry.expiresAtMs) {
      revokedUserBeforeSec.delete(userId);
    }
  }
}

const cleanupInterval = setInterval(() => {
  pruneExpiredEntries(Date.now());
}, 5 * 60 * 1000);

if (cleanupInterval.unref) {
  cleanupInterval.unref();
}

export function revokeToken(token: string | undefined | null, expSec?: number): void {
  if (!token || typeof token !== "string") {
    return;
  }

  const nowMs = Date.now();
  if (revokedTokenHashes.size >= MAX_REVOKED_ENTRIES) {
    pruneExpiredEntries(nowMs);
    if (revokedTokenHashes.size >= MAX_REVOKED_ENTRIES) {
      const oldest = revokedTokenHashes.keys().next().value;
      if (oldest !== undefined) {
        revokedTokenHashes.delete(oldest);
      }
    }
  }

  const expiresAtMs =
    expSec && expSec * 1000 > nowMs ? expSec * 1000 + 60_000 : nowMs + DEFAULT_TOKEN_TTL_MS;
  revokedTokenHashes.set(hashToken(token), expiresAtMs);
}

export function isTokenRevoked(token: string): boolean {
  const hash = hashToken(token);
  const expiresAtMs = revokedTokenHashes.get(hash);
  if (expiresAtMs === undefined) {
    return false;
  }
  if (Date.now() >= expiresAtMs) {
    revokedTokenHashes.delete(hash);
    return false;
  }
  return true;
}

export function revokeUserSessions(userId: number): void {
  const nowMs = Date.now();
  revokedUserBeforeSec.set(userId, {
    revokedAtSec: Math.floor(nowMs / 1000),
    expiresAtMs: nowMs + USER_REVOCATION_TTL_MS,
  });
}

export function isUserSessionRevoked(userId: number, issuedAtSec?: number): boolean {
  const entry = revokedUserBeforeSec.get(userId);
  if (!entry) {
    return false;
  }
  if (Date.now() >= entry.expiresAtMs) {
    revokedUserBeforeSec.delete(userId);
    return false;
  }
  // Tolak token yang diterbitkan sebelum atau pada detik revokasi
  if (issuedAtSec === undefined) {
    return true;
  }
  return issuedAtSec <= entry.revokedAtSec;
}
