import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { mockDeep } from "vitest-mock-extended";
import { buildOpenApiDocument } from "./openApiSpec.js";
import { createDocsRoutes } from "../routes/docsRoutes.js";
import { createAuthMiddlewares } from "../middlewares/authMiddleware.js";
import { errorHandler } from "../middlewares/errorHandler.js";
import { TokenService } from "../../services/TokenService.js";
import type { IUserRepository } from "../../../domain/repositories/IUserRepository.js";
import { User } from "../../../domain/entities/User.js";
import { Role } from "../../../domain/enums/Role.js";

function collectSchemaRefs(node: unknown, refs: Set<string>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaRefs(item, refs);
    return;
  }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === "$ref" && typeof v === "string") {
      refs.add(v);
    } else {
      collectSchemaRefs(v, refs);
    }
  }
}

describe("OpenAPI 3.1 Specification & /api/docs Route Guards", () => {
  const originalNodeEnv = process.env["NODE_ENV"];
  const originalEnableDocs = process.env["ENABLE_API_DOCS"];
  const userRepo = mockDeep<IUserRepository>();
  const tokenService = new TokenService();

  const superAdmin = new User(1, "Super Admin", "super@aluswah.id", "081000", "h", Role.SUPER_ADMIN, null, null, 0, false);
  const unitAdmin = new User(2, "Admin SD", "sd@aluswah.id", "081002", "h", Role.UNIT_ADMIN, 3, null, 0, false);

  let app: express.Express;

  function cookieFor(user: User): string {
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
    delete process.env["ENABLE_API_DOCS"];
    process.env["NODE_ENV"] = "test";

    userRepo.findById.mockImplementation(async (id) => {
      if (id === 1) return superAdmin;
      if (id === 2) return unitAdmin;
      return null;
    });

    app = express();
    app.use(cookieParser());
    app.use("/api/docs", createDocsRoutes(createAuthMiddlewares(tokenService, userRepo)));
    app.use(errorHandler);
  });

  afterEach(() => {
    process.env["NODE_ENV"] = originalNodeEnv;
    if (originalEnableDocs === undefined) {
      delete process.env["ENABLE_API_DOCS"];
    } else {
      process.env["ENABLE_API_DOCS"] = originalEnableDocs;
    }
  });

  it("generates a valid OpenAPI 3.1 document with all mounted route groups and zero broken $refs", () => {
    const doc = buildOpenApiDocument() as Record<string, any>;

    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info.title).toContain("SIKUAT");

    const paths = Object.keys(doc.paths);
    const expectedPrefixes = [
      "/health",
      "/api/auth/login",
      "/api/auth/refresh",
      "/api/auth/change-password",
      "/api/users",
      "/api/users/{id}/reset-password",
      "/api/students",
      "/api/parent/children",
      "/api/invoices",
      "/api/payments/online/create",
      "/api/transactions",
      "/api/categories",
      "/api/activity-logs",
      "/api/spp-tariffs",
      "/api/extra-equipment-tariffs",
      "/api/re-registration-tariffs",
      "/api/sd-extracurriculars",
      "/api/fullday-tariffs",
    ];
    for (const prefix of expectedPrefixes) {
      expect(paths).toContain(prefix);
    }

    // Verify Zod-converted schemas contain real fields
    const schemas = doc.components.schemas as Record<string, any>;
    expect(schemas.LoginRequest.properties).toHaveProperty("identifier");
    expect(schemas.ChangePasswordRequest.properties).toHaveProperty("newPassword");
    expect(schemas.CreateStudentRequest.properties).toHaveProperty("studentNumber");
    expect(schemas.OfflinePaymentRequest.properties).toHaveProperty("invoiceType");

    // Verify every $ref points to an existing schema
    const refs = new Set<string>();
    collectSchemaRefs(doc.paths, refs);
    for (const ref of refs) {
      const schemaName = ref.replace("#/components/schemas/", "");
      expect(schemas).toHaveProperty(schemaName);
    }
  });

  it("serves OpenAPI JSON and Swagger UI in non-production and honors ENABLE_API_DOCS=false", async () => {
    const jsonRes = await request(app).get("/api/docs/openapi.json");
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.openapi).toBe("3.1.0");

    const uiRes = await request(app).get("/api/docs/");
    expect(uiRes.status).toBe(200);
    expect(uiRes.text).toContain("SIKUAT API Docs");

    process.env["ENABLE_API_DOCS"] = "false";
    const disabledRes = await request(app).get("/api/docs/openapi.json");
    expect(disabledRes.status).toBe(404);
  });

  it("restricts /api/docs in production to authenticated SUPER_ADMIN only", async () => {
    process.env["NODE_ENV"] = "production";

    const anonRes = await request(app).get("/api/docs/openapi.json");
    expect(anonRes.status).toBe(401);

    const unitAdminRes = await request(app)
      .get("/api/docs/openapi.json")
      .set("Cookie", cookieFor(unitAdmin));
    expect(unitAdminRes.status).toBe(403);

    const superAdminRes = await request(app)
      .get("/api/docs/openapi.json")
      .set("Cookie", cookieFor(superAdmin));
    expect(superAdminRes.status).toBe(200);
    expect(superAdminRes.body.openapi).toBe("3.1.0");
  });
});
