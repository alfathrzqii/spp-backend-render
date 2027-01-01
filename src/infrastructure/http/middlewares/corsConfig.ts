import type { CorsOptions } from "cors";
import { logger } from "../../services/WinstonLogger.js";

const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:4173",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
];

export function getAllowedOrigins(): string[] {
  const envOrigins = process.env["CLIENT_ORIGIN"]
    ? process.env["CLIENT_ORIGIN"]
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : [];

  if (process.env["NODE_ENV"] === "production") {
    return [...new Set(envOrigins)];
  }

  return [...new Set([...DEFAULT_DEV_ORIGINS, ...envOrigins])];
}

export function getCorsOptions(): CorsOptions {
  const allowedOrigins = getAllowedOrigins();

  return {
    origin: (origin, callback) => {
      // Izinkan request tanpa origin (seperti webhook Pakasir server-to-server, cURL, Postman, atau mobile native)
      if (!origin) {
        return callback(null, true);
      }

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // Origin tidak terdaftar: jangan lampirkan Access-Control-Allow-Origin, catat log peringatan
      logger.warn(`[CORS] Request dari origin yang tidak diizinkan: ${origin}`);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "X-Request-Id",
      "Accept",
      "Origin",
    ],
    exposedHeaders: ["X-Request-Id"],
  };
}

export const corsOptions = getCorsOptions();
