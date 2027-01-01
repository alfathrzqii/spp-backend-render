import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOptions } from "../infrastructure/http/middlewares/corsConfig.js";
import { csrfProtection } from "../infrastructure/http/middlewares/csrfProtection.js";
import cookieParser from "cookie-parser";
import { requestContextMiddleware } from "../infrastructure/http/middlewares/requestContext.js";
import httpLogger from "../infrastructure/http/middlewares/httpLogger.js";
import { mountApiRoutes } from "./mountRoutes.js";
import { createHealthRoutes } from "../infrastructure/http/routes/healthRoutes.js";
import { createDocsRoutes } from "../infrastructure/http/routes/docsRoutes.js";

import { errorHandler } from "../infrastructure/http/middlewares/errorHandler.js";
import { captureRawBody } from "../infrastructure/http/middlewares/rawBodyCapture.js";
import { createPaymentGatewayRoutes } from "../infrastructure/http/routes/paymentGatewayRoutes.js";
import { container } from "./container.js";

const app = express();

app.set("trust proxy", 1);

app.use(requestContextMiddleware);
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
const healthRoutes = createHealthRoutes(container.healthCheckController);
app.use("/health", healthRoutes);
app.use("/api/health", healthRoutes);
app.use("/api/docs", createDocsRoutes(container.authMiddlewares));
mountApiRoutes(app);

// Global Error Handler
app.use(errorHandler);

export default app;

