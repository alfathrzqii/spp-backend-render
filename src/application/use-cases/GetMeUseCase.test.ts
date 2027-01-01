import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { GetMeUseCase } from "./GetMeUseCase.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";

describe("GetMeUseCase", () => {
  let getMeUseCase: GetMeUseCase;
  const mockUserRepository = mockDeep<IUserRepository>();

  beforeEach(() => {
    getMeUseCase = new GetMeUseCase(mockUserRepository);
    vi.clearAllMocks();
  });

  it("should return profile including phoneNumber and className for WALI_KELAS", async () => {
    const wali = new User(
      7,
      "Ustadzah Aisyah",
      "aisyah@aluswah.sch.id",
      "081234567890",
      "hashed",
      Role.WALI_KELAS,
      3,
      "1A"
    );
    mockUserRepository.findById.mockResolvedValue(wali);

    const profile = await getMeUseCase.execute(7);

    expect(profile).toEqual({
      id: 7,
      name: "Ustadzah Aisyah",
      email: "aisyah@aluswah.sch.id",
      phoneNumber: "081234567890",
      role: Role.WALI_KELAS,
      schoolUnitId: 3,
      className: "1A",
      mustChangePassword: false,
    });
  });

  it("should throw UnauthorizedError when userId is missing", async () => {
    await expect(getMeUseCase.execute(undefined)).rejects.toThrow(
      "Autentikasi gagal: Sesi tidak valid atau telah berakhir"
    );
  });

  it("should throw UnauthorizedError when user is not found", async () => {
    mockUserRepository.findById.mockResolvedValue(null);

    await expect(getMeUseCase.execute(999)).rejects.toThrow(
      "Autentikasi gagal: Sesi tidak valid atau telah berakhir"
    );
  });
});
