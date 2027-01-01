import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { mockDeep } from "vitest-mock-extended";
import { Prisma } from "../../generated/prisma/client.js";

import { TokenService } from "../services/TokenService.js";
import { createAuthMiddlewares } from "./middlewares/authMiddleware.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { captureRawBody } from "./middlewares/rawBodyCapture.js";
import { createAuthRoutes } from "./routes/authRoutes.js";
import { createUserRoutes } from "./routes/userRoutes.js";
import { createStudentRoutes } from "./routes/studentRoutes.js";
import { createInvoiceRoutes } from "./routes/invoiceRoutes.js";
import { createPaymentGatewayRoutes } from "./routes/paymentGatewayRoutes.js";

import { AuthController } from "./controllers/AuthController.js";
import { UserController } from "./controllers/UserController.js";
import { StudentController } from "./controllers/StudentController.js";
import { InvoiceController } from "./controllers/InvoiceController.js";
import type { PakasirController } from "./controllers/PakasirController.js";
import type { PaymentGatewayController } from "./controllers/PaymentGatewayController.js";

import { LoginUseCase } from "../../application/use-cases/LoginUseCase.js";
import { CreateSessionUseCase } from "../../application/use-cases/CreateSessionUseCase.js";
import { RefreshSessionUseCase } from "../../application/use-cases/RefreshSessionUseCase.js";
import { LogoutUseCase } from "../../application/use-cases/LogoutUseCase.js";
import { ChangePasswordUseCase } from "../../application/use-cases/ChangePasswordUseCase.js";
import { AdminResetPasswordUseCase } from "../../application/use-cases/AdminResetPasswordUseCase.js";
import { TemporaryPasswordGenerator } from "../services/TemporaryPasswordGenerator.js";
import { GetMeUseCase } from "../../application/use-cases/GetMeUseCase.js";
import type { GetUsersUseCase } from "../../application/use-cases/GetUsersUseCase.js";
import type { CreateUserUseCase } from "../../application/use-cases/CreateUserUseCase.js";
import type { UpdateUserUseCase } from "../../application/use-cases/UpdateUserUseCase.js";
import type { DeleteUserUseCase } from "../../application/use-cases/DeleteUserUseCase.js";
import { CreateStudentUseCase } from "../../application/use-cases/CreateStudentUseCase.js";
import { GetStudentsUseCase } from "../../application/use-cases/GetStudentsUseCase.js";
import type { UpdateStudentUseCase } from "../../application/use-cases/UpdateStudentUseCase.js";
import type { DeleteStudentUseCase } from "../../application/use-cases/DeleteStudentUseCase.js";
import { ProcessOfflinePaymentUseCase } from "../../application/use-cases/ProcessOfflinePaymentUseCase.js";
import type { GetAllInvoicesUseCase } from "../../application/use-cases/GetAllInvoicesUseCase.js";
import type { UpdateInvoiceStatusUseCase } from "../../application/use-cases/UpdateInvoiceStatusUseCase.js";
import type { DeleteInvoiceUseCase } from "../../application/use-cases/DeleteInvoiceUseCase.js";
import type { GetUnpaidInvoicesUseCase } from "../../application/use-cases/GetUnpaidInvoicesUseCase.js";
import type { GetClassRecapUseCase } from "../../application/use-cases/GetClassRecapUseCase.js";
import type { GetStudentInvoicesUseCase } from "../../application/use-cases/GetStudentInvoicesUseCase.js";

import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository, RefreshTokenRecord } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IPasswordHasher } from "../../application/ports/IPasswordHasher.js";
import type { IAuditLogger } from "../../application/ports/IAuditLogger.js";
import { User } from "../../domain/entities/User.js";
import { Student } from "../../domain/entities/Student.js";
import { Role } from "../../domain/enums/Role.js";
import { InvoiceStatus, InvoiceType, PaymentMethod } from "../../domain/enums/index.js";

describe("HTTP Pipeline Integration Tests (Supertest)", () => {
  const userRepo = mockDeep<IUserRepository>();
  const studentRepo = mockDeep<IStudentRepository>();
  const sppTariffRepo = mockDeep<ISppTariffRepository>();
  const invoiceRepo = mockDeep<IInvoiceRepository>();
  const fulldayTariffRepo = mockDeep<IFulldayTariffRepository>();
  const passwordHasher = mockDeep<IPasswordHasher>();
  const auditLogger = mockDeep<IAuditLogger>();
  const pakasirController = mockDeep<PakasirController>();
  const paymentGatewayController = mockDeep<PaymentGatewayController>();

  const tokenService = new TokenService();
  let app: express.Express;
  let refreshStore: RefreshTokenRecord[];
  let usersById: Record<number, User>;

  function makeCookieFor(user: User): string {
    const token = tokenService.generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
      schoolUnitId: user.schoolUnitId,
      tokenVersion: user.tokenVersion,
      sessionStartedAt: Math.floor(Date.now() / 1000),
    });
    return `token=${token}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env["ONLINE_PAYMENT_ENABLED"];

    refreshStore = [];
    usersById = {
      1: new User(1, "Super Admin", "super@aluswah.id", "081000", "hash", Role.SUPER_ADMIN, null, null, 0, false),
      2: new User(2, "Admin SD", "adminsd@aluswah.id", "081002", "hash", Role.UNIT_ADMIN, 3, null, 0, false),
      3: new User(3, "Wali 1A", "wali1a@aluswah.id", "081003", "hash", Role.WALI_KELAS, 3, "1A", 0, false),
      4: new User(4, "Orang Tua", "ortu@aluswah.id", "081004", "hash", Role.PARENT, null, null, 0, false),
    };

    const refreshTokenRepo: IRefreshTokenRepository = {
      async create(data) {
        const rec: RefreshTokenRecord = {
          id: refreshStore.length + 1,
          tokenHash: data.tokenHash,
          familyId: data.familyId,
          userId: data.userId,
          expiresAt: data.expiresAt,
          revokedAt: null,
          createdAt: new Date(),
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
        };
        refreshStore.push(rec);
        return rec;
      },
      async findByTokenHash(tokenHash) {
        return refreshStore.find((r) => r.tokenHash === tokenHash) ?? null;
      },
      async revokeById(id) {
        const r = refreshStore.find((x) => x.id === id);
        if (r && !r.revokedAt) r.revokedAt = new Date();
      },
      async revokeByTokenHash(tokenHash) {
        const r = refreshStore.find((x) => x.tokenHash === tokenHash);
        if (r && !r.revokedAt) r.revokedAt = new Date();
      },
      async revokeFamily(familyId) {
        for (const r of refreshStore) {
          if (r.familyId === familyId && !r.revokedAt) r.revokedAt = new Date();
        }
      },
      async revokeAllForUser(userId) {
        for (const r of refreshStore) {
          if (r.userId === userId && !r.revokedAt) r.revokedAt = new Date();
        }
      },
      async deleteExpired() {
        return 0;
      },
    };

    userRepo.findById.mockImplementation(async (id) => usersById[id] ?? null);
    userRepo.findByPhoneNumber.mockImplementation(async (phone) => {
      return Object.values(usersById).find((u) => u.phoneNumber === phone) ?? null;
    });
    userRepo.incrementTokenVersion.mockImplementation(async (id) => {
      const existing = usersById[id];
      if (!existing) return 0;
      const nextVer = existing.tokenVersion + 1;
      usersById[id] = new User(
        existing.id,
        existing.name,
        existing.email,
        existing.phoneNumber,
        existing.password,
        existing.role,
        existing.schoolUnitId,
        existing.className,
        nextVer,
        existing.mustChangePassword
      );
      return nextVer;
    });
    userRepo.update.mockImplementation(async (id, data) => {
      const existing = usersById[id]!;
      const updated = new User(
        existing.id,
        data.name ?? existing.name,
        data.email ?? existing.email,
        data.phoneNumber ?? existing.phoneNumber,
        data.passwordHash ?? existing.password,
        data.role ?? existing.role,
        data.schoolUnitId !== undefined ? data.schoolUnitId : existing.schoolUnitId,
        data.className !== undefined ? data.className : existing.className,
        data.incrementTokenVersion ? existing.tokenVersion + 1 : existing.tokenVersion,
        data.mustChangePassword !== undefined ? data.mustChangePassword : existing.mustChangePassword
      );
      usersById[id] = updated;
      return updated;
    });
    passwordHasher.compare.mockResolvedValue(true);
    passwordHasher.hash.mockResolvedValue("hashed_default");

    const auth = createAuthMiddlewares(tokenService, userRepo);
    const createSessionUseCase = new CreateSessionUseCase(tokenService, refreshTokenRepo);
    const changePasswordUseCase = new ChangePasswordUseCase(
      userRepo,
      passwordHasher,
      refreshTokenRepo,
      createSessionUseCase,
      auditLogger
    );
    const adminResetPasswordUseCase = new AdminResetPasswordUseCase(
      userRepo,
      passwordHasher,
      refreshTokenRepo,
      new TemporaryPasswordGenerator(),
      auditLogger
    );
    const authController = new AuthController(
      new LoginUseCase(userRepo, passwordHasher, auditLogger),
      new GetMeUseCase(userRepo),
      createSessionUseCase,
      new RefreshSessionUseCase(userRepo, refreshTokenRepo, tokenService, auditLogger),
      new LogoutUseCase(userRepo, refreshTokenRepo, tokenService, auditLogger),
      changePasswordUseCase
    );
    const userController = new UserController(
      mockDeep<GetUsersUseCase>(),
      mockDeep<CreateUserUseCase>(),
      mockDeep<UpdateUserUseCase>(),
      mockDeep<DeleteUserUseCase>(),
      auditLogger,
      adminResetPasswordUseCase
    );
    const studentController = new StudentController(
      new CreateStudentUseCase(studentRepo, userRepo, sppTariffRepo, passwordHasher),
      new GetStudentsUseCase(studentRepo),
      mockDeep<UpdateStudentUseCase>(),
      mockDeep<DeleteStudentUseCase>(),
      undefined,
      auditLogger
    );
    const invoiceController = new InvoiceController(
      new ProcessOfflinePaymentUseCase(
        invoiceRepo,
        studentRepo,
        sppTariffRepo,
        undefined,
        fulldayTariffRepo
      ),
      mockDeep<GetAllInvoicesUseCase>(),
      mockDeep<UpdateInvoiceStatusUseCase>(),
      mockDeep<DeleteInvoiceUseCase>(),
      mockDeep<GetUnpaidInvoicesUseCase>(),
      mockDeep<GetClassRecapUseCase>(),
      mockDeep<GetStudentInvoicesUseCase>(),
      auditLogger
    );

    app = express();
    app.use(express.json({ verify: captureRawBody }));
    app.use(cookieParser());
    app.use("/api/auth", createAuthRoutes(authController, auth));
    app.use("/api/users", createUserRoutes(userController, auth));
    app.use("/api/students", createStudentRoutes(studentController, auth));
    app.use("/api/invoices", createInvoiceRoutes(invoiceController, pakasirController, auth));
    app.use("/api/payments", createPaymentGatewayRoutes(paymentGatewayController));
    app.use(errorHandler);
  });

  it("handles full Auth lifecycle: login -> cookies -> /me -> /refresh rotation & reuse detection -> logout", async () => {
    // 1. Validation error on empty payload
    const badRes = await request(app).post("/api/auth/login").send({});
    expect(badRes.status).toBe(400);

    // 2. Valid login sets BOTH HttpOnly access & refresh cookies
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: "081003", password: "secret" });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data).toMatchObject({
      role: "WALI_KELAS",
      phoneNumber: "081003",
      className: "1A",
      mustChangePassword: false,
    });
    const setCookies = (loginRes.headers["set-cookie"] ?? []) as unknown as string[];
    const accessCookie = setCookies.find((c) => c.startsWith("token="));
    const refreshCookie = setCookies.find((c) => c.startsWith("refresh_token="));
    expect(accessCookie).toContain("HttpOnly");
    expect(refreshCookie).toContain("HttpOnly");
    expect(refreshCookie).toContain("Path=/api/auth");

    // 3. /me works with cookie and fails without cookie
    const unauthMe = await request(app).get("/api/auth/me");
    expect(unauthMe.status).toBe(401);

    const meRes = await request(app).get("/api/auth/me").set("Cookie", accessCookie!);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.className).toBe("1A");

    // 4. /refresh rotates tokens cleanly
    const refreshRes = await request(app).post("/api/auth/refresh").set("Cookie", refreshCookie!);
    expect(refreshRes.status).toBe(200);
    const rotatedCookies = (refreshRes.headers["set-cookie"] ?? []) as unknown as string[];
    const rotatedAccess = rotatedCookies.find((c) => c.startsWith("token="))!;
    const rotatedRefresh = rotatedCookies.find((c) => c.startsWith("refresh_token="))!;
    expect(rotatedAccess).not.toBe(accessCookie);
    expect(rotatedRefresh).not.toBe(refreshCookie);

    const meAfterRefresh = await request(app).get("/api/auth/me").set("Cookie", rotatedAccess);
    expect(meAfterRefresh.status).toBe(200);

    // 5. Logout revokes session persistently via tokenVersion bump
    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", [rotatedAccess, rotatedRefresh]);
    expect(logoutRes.status).toBe(200);

    const replayMe = await request(app).get("/api/auth/me").set("Cookie", rotatedAccess);
    expect(replayMe.status).toBe(401);

    // 6. Replaying revoked refresh token triggers reuse detection (401)
    const replayRefresh = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", rotatedRefresh);
    expect(replayRefresh.status).toBe(401);
  });

  it("enforces RBAC, Zod validation, unit isolation, and audit logging on /api/students", async () => {
    // PARENT blocked by roleMiddleware
    const parentRes = await request(app)
      .post("/api/students")
      .set("Cookie", makeCookieFor(usersById[4]!))
      .send({ studentNumber: "SD-100" });
    expect(parentRes.status).toBe(403);

    // UNIT_ADMIN (unit 3) blocked when trying to create student in unit 1
    const crossUnitRes = await request(app)
      .post("/api/students")
      .set("Cookie", makeCookieFor(usersById[2]!))
      .send({
        studentNumber: "KB-001",
        name: "Budi",
        className: "KB A",
        schoolUnitId: 1,
        enrollmentYear: 2026,
        parentName: "Pak Budi",
        parentPhoneNumber: "08999999",
      });
    expect(crossUnitRes.status).toBe(403);

    // UNIT_ADMIN (unit 3) invalid Zod payload -> 400
    const invalidRes = await request(app)
      .post("/api/students")
      .set("Cookie", makeCookieFor(usersById[2]!))
      .send({ studentNumber: "1", schoolUnitId: 3 });
    expect(invalidRes.status).toBe(400);

    // UNIT_ADMIN (unit 3) valid create -> 201 + audit logged
    studentRepo.findByStudentNumber.mockResolvedValue(null);
    sppTariffRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 3,
      enrollmentYear: 2026,
      amount: 200000,
    });
    studentRepo.create.mockResolvedValue(
      new Student(99, "SD-2026-099", "Siti", "1A", 3, 50, 2026, 0)
    );

    const createRes = await request(app)
      .post("/api/students")
      .set("Cookie", makeCookieFor(usersById[2]!))
      .send({
        studentNumber: "SD-2026-099",
        name: "Siti",
        className: "1A",
        schoolUnitId: 3,
        enrollmentYear: 2026,
        parentName: "Ibu Siti",
        parentPhoneNumber: "08555555",
      });
    expect(createRes.status).toBe(201);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 2,
        action: "CREATE_STUDENT",
      })
    );

    // WALI_KELAS read-only GET /api/students -> 200
    studentRepo.findAll.mockResolvedValue([]);
    const waliGetRes = await request(app)
      .get("/api/students")
      .set("Cookie", makeCookieFor(usersById[3]!));
    expect(waliGetRes.status).toBe(200);
  });

  it("processes FULLDAY offline payment with tf_manual alias over HTTP and logs audit entry", async () => {
    const raStudent = new Student(12, "RA-001", "Hana", "RA A1", 2, 4, 2026, 0, 0, 0, "BARU", true);
    studentRepo.findByStudentNumber.mockResolvedValue(raStudent);
    invoiceRepo.findByUniqueComposite.mockResolvedValue(null);
    sppTariffRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 2,
      enrollmentYear: 2026,
      amount: 185000,
    });
    fulldayTariffRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 2,
      enrollmentYear: 2026,
      monthlyFee: 120000,
    } as any);
    invoiceRepo.createOfflinePayment.mockResolvedValue({
      invoice: {
        id: 500,
        studentId: 12,
        invoiceType: InvoiceType.FULLDAY,
        month: 8,
        year: 2026,
        amount: 120000,
        status: InvoiceStatus.PAID,
      } as any,
      transaction: { id: 900, amount: 120000 } as any,
    });

    const res = await request(app)
      .post("/api/invoices/pay-offline")
      .set("Cookie", makeCookieFor(usersById[1]!))
      .send({
        studentNumber: "RA-001",
        month: 8,
        year: 2026,
        invoiceType: "FULLDAY",
        paymentAmount: 120000,
        paymentMethod: "tf_manual",
      });

    expect(res.status).toBe(200);
    expect(res.body.data.paymentMethod).toBe(PaymentMethod.TRANSFER);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1, action: "PAY_OFFLINE" })
    );
  });

  it("blocks DOKU payment gateway endpoints with 503 when ONLINE_PAYMENT_ENABLED is not true", async () => {
    const createRes = await request(app)
      .post("/api/payments/online/create")
      .send({ studentNumber: "SD-001", paymentMethod: "QRIS", items: [] });
    expect(createRes.status).toBe(503);

    const webhookRes = await request(app).post("/api/payments/webhook/doku").send({});
    expect(webhookRes.status).toBe(503);
  });

  it("maps Prisma P2002 unique constraint error to HTTP 409 via errorHandler", async () => {
    studentRepo.findByStudentNumber.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "6.19.3",
      })
    );

    const res = await request(app)
      .post("/api/students")
      .set("Cookie", makeCookieFor(usersById[1]!))
      .send({
        studentNumber: "SD-2026-DUP",
        name: "Duplikat",
        className: "1A",
        schoolUnitId: 3,
        enrollmentYear: 2026,
        parentName: "Ortu",
        parentPhoneNumber: "08777777",
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it("handles Admin Reset Password (RBAC + mustChangePassword + tokenVersion revocation) and Self-Service Change Password", async () => {
    const preResetWaliCookie = makeCookieFor(usersById[3]!);

    // 1. UNIT_ADMIN cannot reset passwords
    const forbiddenRes = await request(app)
      .post("/api/users/3/reset-password")
      .set("Cookie", makeCookieFor(usersById[2]!))
      .send({});
    expect(forbiddenRes.status).toBe(403);

    // 2. SUPER_ADMIN resets WALI_KELAS password
    const resetRes = await request(app)
      .post("/api/users/3/reset-password")
      .set("Cookie", makeCookieFor(usersById[1]!))
      .send({});
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.mustChangePassword).toBe(true);
    expect(resetRes.body.data.temporaryPassword).toHaveLength(10);

    // 3. Old WALI_KELAS session cookie is immediately invalidated via tokenVersion
    const staleRes = await request(app).get("/api/auth/me").set("Cookie", preResetWaliCookie);
    expect(staleRes.status).toBe(401);

    // 4. WALI_KELAS logs in with temporary password -> receives mustChangePassword: true
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: "081003", password: resetRes.body.data.temporaryPassword });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.mustChangePassword).toBe(true);
    const loginCookies = (loginRes.headers["set-cookie"] ?? []) as unknown as string[];
    const tempAccessCookie = loginCookies.find((c) => c.startsWith("token="))!;

    // 5. WALI_KELAS changes password -> mustChangePassword becomes false & fresh session issued
    const changeRes = await request(app)
      .post("/api/auth/change-password")
      .set("Cookie", tempAccessCookie)
      .send({
        currentPassword: resetRes.body.data.temporaryPassword,
        newPassword: "NewSecurePassword9",
      });
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.data.mustChangePassword).toBe(false);

    const newCookies = (changeRes.headers["set-cookie"] ?? []) as unknown as string[];
    const freshAccessCookie = newCookies.find((c) => c.startsWith("token="))!;

    // Old pre-change cookie rejected, new cookie accepted
    expect((await request(app).get("/api/auth/me").set("Cookie", tempAccessCookie)).status).toBe(401);
    const meFresh = await request(app).get("/api/auth/me").set("Cookie", freshAccessCookie);
    expect(meFresh.status).toBe(200);
    expect(meFresh.body.data.mustChangePassword).toBe(false);
  });
});
