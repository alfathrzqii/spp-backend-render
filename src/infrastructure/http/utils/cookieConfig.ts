import type { CookieOptions, Request } from "express";

export const ACCESS_TOKEN_COOKIE_NAME = "token";
export const REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
export const ACCESS_TOKEN_MAX_AGE_MS = 15 * 60 * 1000; // 15 menit
export const REFRESH_TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 jam (batas sesi sekolah)

function getBaseCookieOptions(req?: Request): Pick<CookieOptions, "httpOnly" | "secure" | "sameSite"> {
  const isProduction =
    process.env["NODE_ENV"] === "production" ||
    req?.headers["x-forwarded-proto"] === "https";

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  };
}

export function getAuthCookieOptions(req?: Request): CookieOptions {
  return {
    ...getBaseCookieOptions(req),
    path: "/",
    maxAge: ACCESS_TOKEN_MAX_AGE_MS,
  };
}

export function getClearAuthCookieOptions(req?: Request): CookieOptions {
  const { maxAge: _, ...clearOptions } = getAuthCookieOptions(req);
  return clearOptions;
}

export function getRefreshCookieOptions(req?: Request, expiresAt?: Date): CookieOptions {
  const remainingMs = expiresAt
    ? Math.max(0, expiresAt.getTime() - Date.now())
    : REFRESH_TOKEN_MAX_AGE_MS;

  return {
    ...getBaseCookieOptions(req),
    path: "/api/auth",
    maxAge: Math.min(remainingMs, REFRESH_TOKEN_MAX_AGE_MS),
  };
}

export function getClearRefreshCookieOptions(req?: Request): CookieOptions {
  const { maxAge: _, ...clearOptions } = getRefreshCookieOptions(req);
  return clearOptions;
}
