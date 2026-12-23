import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOptions } from "../infrastructure/http/middlewares/corsConfig.js";
import { csrfProtection } from "../infrastructure/http/middlewares/csrfProtection.js";
import cookieParser from "cookie-parser";
import httpLogger from "../infrastructure/http/middlewares/httpLogger.js";
import authRoutes from "../infrastructure/http/routes/authRoutes.js";
import sppTariffRoutes from "../infrastructure/http/routes/sppTariffRoutes.js";
import categoryRoutes from "../infrastructure/http/routes/categoryRoutes.js";
import studentRoutes from "../infrastructure/http/routes/studentRoutes.js";
import transactionRoutes from "../infrastructure/http/routes/transactionRoutes.js";
import invoiceRoutes from "../infrastructure/http/routes/invoiceRoutes.js";
import userRoutes from "../infrastructure/http/routes/userRoutes.js";
import parentRoutes from "../infrastructure/http/routes/parentRoutes.js";
import activityLogRoutes from "../infrastructure/http/routes/activityLogRoutes.js";
import extraEquipmentTariffRoutes from "../infrastructure/http/routes/extraEquipmentTariffRoutes.js";
import reRegistrationTariffRoutes from "../infrastructure/http/routes/reRegistrationTariffRoutes.js";
import sdExtracurricularRoutes from "../infrastructure/http/routes/sdExtracurricularRoutes.js";
import fulldayTariffRoutes from "../infrastructure/http/routes/fulldayTariffRoutes.js";
import healthRoutes from "../infrastructure/http/routes/healthRoutes.js";

import { errorHandler } from "../infrastructure/http/middlewares/errorHandler.js";
import { captureRawBody } from "../infrastructure/http/middlewares/rawBodyCapture.js";
import { createPaymentGatewayRoutes } from "../infrastructure/http/routes/paymentGatewayRoutes.js";
import { container } from "./container.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(httpLogger);
app.use(express.json({ verify: captureRawBody }));
app.use(express.urlencoded({ extended: true }));
app.use(cors(corsOptions));
app.use(cookieParser());
app.use(csrfProtection);

// Online Payment Gateway Routes (DOKU - fail-closed until ONLINE_PAYMENT_ENABLED=true)
app.use("/api/payments", createPaymentGatewayRoutes(container.paymentGatewayController));

// Routes
app.use("/health", healthRoutes);
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/spp-tariffs", sppTariffRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/users", userRoutes);
app.use("/api/parent", parentRoutes);
app.use("/api/activity-logs", activityLogRoutes);
app.use("/api/extra-equipment-tariffs", extraEquipmentTariffRoutes);
app.use("/api/re-registration-tariffs", reRegistrationTariffRoutes);
app.use("/api/sd-extracurriculars", sdExtracurricularRoutes);
app.use("/api/fullday-tariffs", fulldayTariffRoutes);

// Global Error Handler
app.use(errorHandler);

export default app;

