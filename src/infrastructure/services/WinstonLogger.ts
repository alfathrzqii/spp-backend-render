import winston from "winston";
import DailyRotateFile from "winston-daily-rotate-file";
import type { ILogger } from "../../domain/services/ILogger.js";
import { getRequestId } from "./RequestContext.js";

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|token|secret|authorization|cookie|api[-_]?key|signature/i;

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = "[REDACTED]";
      } else {
        output[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return output;
  }

  return value;
}

const attachRequestContextFormat = winston.format((info) => {
  const requestId = getRequestId();
  if (requestId && !info["requestId"]) {
    info["requestId"] = requestId;
  }

  for (const key of Object.keys(info)) {
    if (key === "level" || key === "message" || key === "timestamp" || key === "stack") {
      continue;
    }
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      info[key] = "[REDACTED]";
    } else if (typeof info[key] === "object" && info[key] !== null) {
      info[key] = redactSensitiveData(info[key]);
    }
  }

  return info;
});

class WinstonLogger implements ILogger {
  private logger: winston.Logger;

  constructor() {
    const nodeEnv = process.env["NODE_ENV"];
    const isDevelopment = nodeEnv === "development";
    const isTest = nodeEnv === "test" || process.env["VITEST"] === "true";

    const logFormat = winston.format.combine(
      attachRequestContextFormat(),
      winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss:ms" }),
      winston.format.errors({ stack: true }),
      winston.format.json()
    );

    const consoleFormat = winston.format.combine(
      attachRequestContextFormat(),
      winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss:ms" }),
      winston.format.colorize({ all: true }),
      winston.format.printf((info) => {
        const reqTag = info["requestId"] ? ` [req:${String(info["requestId"]).slice(0, 8)}]` : "";
        return `${info["timestamp"]}${reqTag} ${info.level}: ${info.message}${info["stack"] ? `\n${info["stack"]}` : ""}`;
      })
    );

    const transports: winston.transport[] = [];

    if (isDevelopment) {
      transports.push(
        new winston.transports.Console({
          format: consoleFormat,
        })
      );
    } else {
      // Structured JSON logs to stdout for PM2 / Docker / cloud log collectors
      transports.push(
        new winston.transports.Console({
          format: logFormat,
        })
      );

      // Daily rotated & compressed file logs in production (skipped during automated tests)
      if (!isTest) {
        transports.push(
          new DailyRotateFile({
            dirname: "logs",
            filename: "error-%DATE%.log",
            datePattern: "YYYY-MM-DD",
            level: "error",
            zippedArchive: true,
            maxSize: "20m",
            maxFiles: "30d",
            format: logFormat,
          }),
          new DailyRotateFile({
            dirname: "logs",
            filename: "combined-%DATE%.log",
            datePattern: "YYYY-MM-DD",
            zippedArchive: true,
            maxSize: "20m",
            maxFiles: "14d",
            format: logFormat,
          })
        );
      }
    }

    const configuredLevel = process.env["LOG_LEVEL"]?.trim();
    this.logger = winston.createLogger({
      level: configuredLevel || (isDevelopment ? "debug" : "info"),
      transports,
    });
  }

  info(message: string, meta?: unknown): void {
    this.logger.info(message, meta);
  }

  warn(message: string, meta?: unknown): void {
    this.logger.warn(message, meta);
  }

  error(message: string, trace?: string, meta?: unknown): void {
    const extraMeta =
      typeof meta === "object" && meta !== null
        ? (meta as Record<string, unknown>)
        : meta !== undefined
        ? { meta }
        : {};
    this.logger.error(message, { stack: trace, ...extraMeta });
  }

  debug(message: string, meta?: unknown): void {
    this.logger.debug(message, meta);
  }
}

export const logger = new WinstonLogger();
