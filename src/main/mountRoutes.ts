import type { Express } from "express";
import { container } from "./container.js";
import { createAuthRoutes } from "../infrastructure/http/routes/authRoutes.js";
import { createSppTariffRoutes } from "../infrastructure/http/routes/sppTariffRoutes.js";
import { createCategoryRoutes } from "../infrastructure/http/routes/categoryRoutes.js";
import { createStudentRoutes } from "../infrastructure/http/routes/studentRoutes.js";
import { createTransactionRoutes } from "../infrastructure/http/routes/transactionRoutes.js";
import { createInvoiceRoutes } from "../infrastructure/http/routes/invoiceRoutes.js";
import { createUserRoutes } from "../infrastructure/http/routes/userRoutes.js";
import { createParentRoutes } from "../infrastructure/http/routes/parentRoutes.js";
import { createActivityLogRoutes } from "../infrastructure/http/routes/activityLogRoutes.js";
import { createExtraEquipmentTariffRoutes } from "../infrastructure/http/routes/extraEquipmentTariffRoutes.js";
import { createReRegistrationTariffRoutes } from "../infrastructure/http/routes/reRegistrationTariffRoutes.js";
import { createSdExtracurricularRoutes } from "../infrastructure/http/routes/sdExtracurricularRoutes.js";
import { createFulldayTariffRoutes } from "../infrastructure/http/routes/fulldayTariffRoutes.js";

export function mountApiRoutes(app: Express): void {
  const auth = container.authMiddlewares;

  app.use("/api/auth", createAuthRoutes(container.authController, auth));
  app.use("/api/spp-tariffs", createSppTariffRoutes(container.sppTariffController, auth));
  app.use("/api/categories", createCategoryRoutes(container.categoryController, auth));
  app.use("/api/students", createStudentRoutes(container.studentController, auth));
  app.use("/api/transactions", createTransactionRoutes(container.transactionController, auth));
  app.use(
    "/api/invoices",
    createInvoiceRoutes(container.invoiceController, container.pakasirController, auth)
  );
  app.use("/api/users", createUserRoutes(container.userController, auth));
  app.use("/api/parent", createParentRoutes(container.parentController, auth));
  app.use("/api/activity-logs", createActivityLogRoutes(container.activityLogController, auth));
  app.use(
    "/api/extra-equipment-tariffs",
    createExtraEquipmentTariffRoutes(container.extraEquipmentTariffController, auth)
  );
  app.use(
    "/api/re-registration-tariffs",
    createReRegistrationTariffRoutes(container.reRegistrationTariffController, auth)
  );
  app.use(
    "/api/sd-extracurriculars",
    createSdExtracurricularRoutes(container.sdExtracurricularController, auth)
  );
  app.use(
    "/api/fullday-tariffs",
    createFulldayTariffRoutes(container.fulldayTariffController, auth)
  );
}
