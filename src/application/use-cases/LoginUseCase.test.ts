import { describe, it, expect, vi, beforeEach } from "vitest";
import { LoginUseCase } from "./LoginUseCase.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";
import { mockDeep } from "vitest-mock-extended";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";

describe("LoginUseCase", () => {
  let loginUseCase: LoginUseCase;
  const mockUserRepository = mockDeep<IUserRepository>();
  const mockPasswordHasher = mockDeep<IPasswordHasher>();
  const mockAuditLogger = mockDeep<IAuditLogger>();

  beforeEach(() => {
    loginUseCase = new LoginUseCase(
      mockUserRepository,
      mockPasswordHasher,
      mockAuditLogger
    );
    vi.clearAllMocks();
  });

  it("should login successfully with email and record LOGIN_SUCCESS audit log", async () => {
    const email = "test@example.com";
    const password = "password123";
    const hashedPassword = "hashedPassword";
    const user = new User(1, "Test User", email, "08123456789", hashedPassword, Role.SUPER_ADMIN, null);

    mockUserRepository.findByEmail.mockResolvedValue(user);
    mockPasswordHasher.compare.mockResolvedValue(true);

    const result = await loginUseCase.execute(email, password, { ipAddress: "127.0.0.1" });

    expect(result).toBe(user);
    expect(mockUserRepository.findByEmail).toHaveBeenCalledWith(email);
    expect(mockPasswordHasher.compare).toHaveBeenCalledWith(password, hashedPassword);
    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        action: "LOGIN_SUCCESS",
        ipAddress: "127.0.0.1",
      })
    );
  });

  it("should login successfully with phone number", async () => {
    const phoneNumber = "08123456789";
    const password = "password123";
    const hashedPassword = "hashedPassword";
    const user = new User(1, "Test User", "test@example.com", phoneNumber, hashedPassword, Role.UNIT_ADMIN, 3);

    mockUserRepository.findByPhoneNumber.mockResolvedValue(user);
    mockPasswordHasher.compare.mockResolvedValue(true);

    const result = await loginUseCase.execute(phoneNumber, password);

    expect(result).toBe(user);
    expect(mockUserRepository.findByPhoneNumber).toHaveBeenCalledWith(phoneNumber);
  });

  it("should run constant-time dummy hash compare and throw if user not found", async () => {
    mockUserRepository.findByEmail.mockResolvedValue(null);
    mockPasswordHasher.compare.mockResolvedValue(false);

    await expect(loginUseCase.execute("wrong@example.com", "password")).rejects.toThrow(
      "Email/Nomor HP atau password salah"
    );
    expect(mockPasswordHasher.compare).toHaveBeenCalledOnce();
    expect(mockAuditLogger.log).not.toHaveBeenCalled();
  });

  it("should record LOGIN_FAILED audit log and throw if password incorrect", async () => {
    const user = new User(1, "Test User", "test@example.com", "08123456789", "hashed", Role.UNIT_ADMIN, 3);
    mockUserRepository.findByEmail.mockResolvedValue(user);
    mockPasswordHasher.compare.mockResolvedValue(false);

    await expect(
      loginUseCase.execute("test@example.com", "wrongpassword", { ipAddress: "10.0.0.2" })
    ).rejects.toThrow("Email/Nomor HP atau password salah");
    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        action: "LOGIN_FAILED",
        ipAddress: "10.0.0.2",
      })
    );
  });
});
