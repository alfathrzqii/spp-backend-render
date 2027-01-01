import { ForbiddenError } from "../errors/AppError.js";

export interface ScopedActor {
  id?: number | undefined;
  role: string;
  schoolUnitId: number | null;
}

/**
 * Resolves effective schoolUnitId for read queries:
 * - UNIT_ADMIN: requires configured schoolUnitId; optionally rejects explicit cross-unit query.
 * - Other roles: preserves requestedUnitId as-is.
 */
export function resolveReadUnitScope(
  actor: ScopedActor | undefined,
  requestedUnitId?: number | undefined,
  options?: { rejectCrossUnitQuery?: boolean }
): number | undefined {
  if (actor?.role !== "UNIT_ADMIN") {
    return requestedUnitId;
  }

  if (!actor.schoolUnitId) {
    throw new ForbiddenError("Akses ditolak: Unit sekolah akun belum dikonfigurasi");
  }

  if (
    options?.rejectCrossUnitQuery &&
    requestedUnitId !== undefined &&
    requestedUnitId !== actor.schoolUnitId
  ) {
    throw new ForbiddenError(
      "Akses ditolak: Anda tidak memiliki otoritas untuk mengelola unit sekolah ini"
    );
  }

  return actor.schoolUnitId;
}

/**
 * Resolves target schoolUnitId for write mutations:
 * - UNIT_ADMIN with requireMatch=true: rejects if targetUnitId differs from actor.schoolUnitId.
 * - UNIT_ADMIN with requireMatch=false: enforces actor.schoolUnitId.
 * - Other roles: returns targetUnitId as-is.
 */
export function resolveWriteUnitScope(
  actor: ScopedActor | undefined,
  targetUnitId: number | null | undefined,
  options?: { requireMatch?: boolean; mismatchMessage?: string }
): number | null | undefined {
  if (actor?.role !== "UNIT_ADMIN") {
    return targetUnitId;
  }

  if (!actor.schoolUnitId) {
    throw new ForbiddenError("Akses ditolak: Unit sekolah akun belum dikonfigurasi");
  }

  if (options?.requireMatch && targetUnitId !== actor.schoolUnitId) {
    throw new ForbiddenError(
      options.mismatchMessage ||
        "Akses ditolak: Anda tidak memiliki otoritas untuk mengelola unit sekolah ini"
    );
  }

  return actor.schoolUnitId;
}
