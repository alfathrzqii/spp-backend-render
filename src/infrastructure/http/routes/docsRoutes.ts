import { Router, type Request, type Response, type NextFunction } from "express";
import swaggerUi from "swagger-ui-express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { buildOpenApiDocument } from "../openapi/openApiSpec.js";

function docsAccessGuard(
  authMiddleware: AuthMiddlewares["authMiddleware"],
  superAdminGuard: ReturnType<typeof roleMiddleware>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env["ENABLE_API_DOCS"] === "false") {
      res.status(404).json({
        success: false,
        message: "Dokumentasi API dinonaktifkan pada lingkungan ini",
      });
      return;
    }

    // Di produksi, dokumentasi API hanya boleh diakses oleh SUPER_ADMIN yang sudah login
    if (process.env["NODE_ENV"] === "production") {
      authMiddleware(req, res, (authErr?: unknown) => {
        if (authErr) {
          next(authErr);
          return;
        }
        superAdminGuard(req, res, next);
      });
      return;
    }

    next();
  };
}

export function createDocsRoutes({ authMiddleware }: AuthMiddlewares): Router {
  const router = Router();
  const openApiDocument = buildOpenApiDocument();
  const superAdminGuard = roleMiddleware(["SUPER_ADMIN"]);

  router.use(docsAccessGuard(authMiddleware, superAdminGuard));

  // Izinkan inline script/style Swagger UI khusus di rute /api/docs saja
  router.use((_req, res, next) => {
    res.removeHeader("Content-Security-Policy");
    next();
  });

  router.get("/openapi.json", (_req, res) => {
    res.status(200).json(openApiDocument);
  });

  router.use(
    "/",
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: "SIKUAT API Docs (OpenAPI 3.1)",
      swaggerOptions: {
        persistAuthorization: true,
        withCredentials: true,
      },
    })
  );

  return router;
}
