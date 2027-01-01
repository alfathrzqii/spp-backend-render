import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { CreateUserUseCase } from "./CreateUserUseCase.js";
import { UpdateUserUseCase } from "./UpdateUserUseCase.js";
import { DeleteUserUseCase } from "./DeleteUserUseCase.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

describe("User Management Use Cases", () => {
  const userRepo = mockDeep<IUserRepository>();
  const passwordHasher = mockDeep<IPasswordHasher>();

  beforeEach(() => {
    vi.clearAllMocks();
    passwordHasher.hash.mockResolvedValue("hashed_pwd");
  });

  describe("CreateUserUseCase", () => {
    it("hashes password and clears className for non-WALI_KELAS roles", async () => {
      userRepo.findByPhoneNumber.mockResolvedValue(null);
      const created = new User(1, "Admin SD", null as any, "08111", "hashed_pwd", Role.UNIT_ADMIN, 3, null);
      userRepo.create.mockResolvedValue(created);

      const useCase = new CreateUserUseCase(userRepo, passwordHasher);
      await useCase.execute({
        name: "Admin SD",
        phoneNumber: "08111",
        password: "secret",
        role: Role.UNIT_ADMIN,
        schoolUnitId: 3,
        className: "1A",
      });

      expect(passwordHasher.hash).toHaveBeenCalledWith("secret");
      expect(userRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          passwordHash: "hashed_pwd",
          schoolUnitId: 3,
          className: null,
        })
      );
    });

    it("rejects duplicate phone number", async () => {
      userRepo.findByPhoneNumber.mockResolvedValue(
        new User(2, "Existing", "e@t.id", "08111", "h", Role.PARENT, null, null)
      );

      const useCase = new CreateUserUseCase(userRepo, passwordHasher);
      await expect(
        useCase.execute({
          name: "New User",
          phoneNumber: "08111",
          password: "secret",
          role: Role.UNIT_ADMIN,
        })
      ).rejects.toThrow(BadRequestError);
    });
  });

  describe("UpdateUserUseCase", () => {
    it("rejects phone number collision with another user and clears className when role changes", async () => {
      const existing = new User(5, "Wali 1A", "w@t.id", "0812", "oldhash", Role.WALI_KELAS, 3, "1A");
      userRepo.findById.mockResolvedValue(existing);
      userRepo.findByPhoneNumber.mockResolvedValue(
        new User(9, "Other", "o@t.id", "0899", "h", Role.PARENT, null, null)
      );

      const useCase = new UpdateUserUseCase(userRepo, passwordHasher);
      await expect(useCase.execute(5, { phoneNumber: "0899" })).rejects.toThrow(BadRequestError);

      userRepo.update.mockResolvedValue(
        new User(5, "Admin SD", "w@t.id", "0812", "hashed_pwd", Role.UNIT_ADMIN, 3, null)
      );
      await useCase.execute(5, { role: Role.UNIT_ADMIN, password: "newpassword" });

      expect(userRepo.update).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          role: Role.UNIT_ADMIN,
          className: null,
          passwordHash: "hashed_pwd",
        })
      );
    });

    it("throws NotFoundError when user does not exist", async () => {
      userRepo.findById.mockResolvedValue(null);
      const useCase = new UpdateUserUseCase(userRepo, passwordHasher);

      await expect(useCase.execute(999, { name: "Ghost" })).rejects.toThrow(NotFoundError);
    });
  });

  describe("DeleteUserUseCase", () => {
    it("prevents self-deletion", async () => {
      const useCase = new DeleteUserUseCase(userRepo);
      await expect(useCase.execute(7, 7)).rejects.toThrow(BadRequestError);
    });

    it("prevents deleting a PARENT who still has linked students", async () => {
      userRepo.findById.mockResolvedValue(
        new User(8, "Ortu", "o@t.id", "0812", "h", Role.PARENT, null, null)
      );
      userRepo.countStudentsByParentId.mockResolvedValue(2);

      const useCase = new DeleteUserUseCase(userRepo);
      await expect(useCase.execute(8, 1)).rejects.toThrow(BadRequestError);
      expect(userRepo.delete).not.toHaveBeenCalled();
    });

    it("deletes unlinked user successfully", async () => {
      const target = new User(8, "Staf", "s@t.id", "0812", "h", Role.UNIT_ADMIN, 3, null);
      userRepo.findById.mockResolvedValue(target);

      const useCase = new DeleteUserUseCase(userRepo);
      const deleted = await useCase.execute(8, 1);

      expect(deleted.id).toBe(8);
      expect(userRepo.delete).toHaveBeenCalledWith(8);
    });
  });
});
