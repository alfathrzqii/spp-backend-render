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
  app.use("/api/auth", createAuthRoutes(container.authController));
  app.use("/api/spp-tariffs", createSppTariffRoutes(container.sppTariffController));
  app.use("/api/categories", createCategoryRoutes(container.categoryController));
  app.use("/api/students", createStudentRoutes(container.studentController));
  app.use("/api/transactions", createTransactionRoutes(container.transactionController));
  app.use(
    "/api/invoices",
    createInvoiceRoutes(container.invoiceController, container.pakasirController)
  );
  app.use("/api/users", createUserRoutes(container.userController));
  app.use("/api/parent", createParentRoutes(container.parentController));
  app.use("/api/activity-logs", createActivityLogRoutes(container.activityLogController));
  app.use(
    "/api/extra-equipment-tariffs",
    createExtraEquipmentTariffRoutes(container.extraEquipmentTariffController)
  );
  app.use(
    "/api/re-registration-tariffs",
    createReRegistrationTariffRoutes(container.reRegistrationTariffController)
  );
  app.use(
    "/api/sd-extracurriculars",
    createSdExtracurricularRoutes(container.sdExtracurricularController)
  );
  app.use("/api/fullday-tariffs", createFulldayTariffRoutes(container.fulldayTariffController));
}
