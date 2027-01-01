import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOptions } from "../infrastructure/http/middlewares/corsConfig.js";
import { csrfProtection } from "../infrastructure/http/middlewares/csrfProtection.js";
import cookieParser from "cookie-parser";
import httpLogger from "../infrastructure/http/middlewares/httpLogger.js";
import { mountApiRoutes } from "./mountRoutes.js";
import healthRoutes from "../infrastructure/http/routes/healthRoutes.js";

import { errorHandler } from "../infrastructure/http/middlewares/errorHandler.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(httpLogger);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors(corsOptions));
app.use(cookieParser());
app.use(csrfProtection);

// Routes
app.use("/health", healthRoutes);
app.use("/api/health", healthRoutes);
mountApiRoutes(app);

// Global Error Handler
app.use(errorHandler);

export default app;

