import { describe, it, expect } from "vitest";
import { resolveReadUnitScope, resolveWriteUnitScope } from "./UnitScopeHelper.js";
import { ForbiddenError } from "../errors/AppError.js";

describe("UnitScopeHelper", () => {
  describe("resolveReadUnitScope", () => {
    it("enforces actor schoolUnitId for UNIT_ADMIN even when requestedUnitId is omitted", () => {
      expect(resolveReadUnitScope({ role: "UNIT_ADMIN", schoolUnitId: 2 }, undefined)).toBe(2);
    });

    it("throws ForbiddenError when UNIT_ADMIN has null schoolUnitId (fail-closed)", () => {
      expect(() =>
        resolveReadUnitScope({ role: "UNIT_ADMIN", schoolUnitId: null }, undefined)
      ).toThrow(ForbiddenError);
    });

    it("throws ForbiddenError when rejectCrossUnitQuery is true and UNIT_ADMIN queries another unit", () => {
      expect(() =>
        resolveReadUnitScope({ role: "UNIT_ADMIN", schoolUnitId: 2 }, 3, {
          rejectCrossUnitQuery: true,
        })
      ).toThrow(ForbiddenError);
    });

    it("allows SUPER_ADMIN to query any unit or all units", () => {
      expect(resolveReadUnitScope({ role: "SUPER_ADMIN", schoolUnitId: null }, 3)).toBe(3);
      expect(resolveReadUnitScope({ role: "SUPER_ADMIN", schoolUnitId: null }, undefined)).toBeUndefined();
    });
  });

  describe("resolveWriteUnitScope", () => {
    it("enforces actor schoolUnitId when requireMatch is false", () => {
      expect(resolveWriteUnitScope({ role: "UNIT_ADMIN", schoolUnitId: 3 }, 1)).toBe(3);
    });

    it("rejects cross-unit writes when requireMatch is true", () => {
      expect(() =>
        resolveWriteUnitScope({ role: "UNIT_ADMIN", schoolUnitId: 3 }, 1, {
          requireMatch: true,
        })
      ).toThrow(ForbiddenError);
    });

    it("rejects UNIT_ADMIN with unconfigured schoolUnitId", () => {
      expect(() =>
        resolveWriteUnitScope({ role: "UNIT_ADMIN", schoolUnitId: null }, 1)
      ).toThrow(ForbiddenError);
    });

    it("preserves targetUnitId for SUPER_ADMIN", () => {
      expect(resolveWriteUnitScope({ role: "SUPER_ADMIN", schoolUnitId: null }, 2)).toBe(2);
      expect(resolveWriteUnitScope({ role: "SUPER_ADMIN", schoolUnitId: null }, null)).toBeNull();
    });
  });
});
