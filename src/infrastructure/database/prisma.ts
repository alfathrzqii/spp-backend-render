import "dotenv/config";
import type { PoolConfig } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";

function buildPgPoolConfig(connectionString?: string): PoolConfig {
  const config: PoolConfig = {};
  if (connectionString) {
    config.connectionString = connectionString;
  }

  const sslRejectUnauthorizedEnv = process.env["DATABASE_SSL_REJECT_UNAUTHORIZED"]?.trim().toLowerCase();
  if (sslRejectUnauthorizedEnv === "false") {
    config.ssl = { rejectUnauthorized: false };
    return config;
  }

  if (connectionString) {
    try {
      const parsed = new URL(connectionString);
      const isSupabaseHost =
        parsed.hostname.endsWith(".supabase.com") ||
        parsed.hostname.endsWith(".supabase.co");
      const hasSslMode = parsed.searchParams.has("sslmode");

      if (isSupabaseHost && !hasSslMode) {
        config.ssl = { rejectUnauthorized: true };
      }
    } catch {
      // Ignore malformed URL here; pg will report the exact error on connect
    }
  }

  return config;
}

const adapter = new PrismaPg(buildPgPoolConfig(process.env["DATABASE_URL"]));
const prisma = new PrismaClient({ adapter });

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export default prisma;
